package com.loconet.backend.service;

import com.loconet.backend.dto.RandomChatDTO;
import com.loconet.backend.dto.RandomMatchEvent;
import com.loconet.backend.dto.UserSummaryDTO;
import com.loconet.backend.security.StompPrincipalResolver;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.event.EventListener;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.socket.messaging.SessionDisconnectEvent;

import java.security.Principal;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.stream.Collectors;

/**
 * Omegle-style matchmaking over STOMP.
 *
 *   /app/random.join  -> enter the queue (or get paired instantly)
 *   /app/random.next  -> leave the current partner, re-enter the queue
 *   /app/random.leave -> leave the queue / current partner
 *   /app/random.chat  -> ephemeral text relay to the current partner (never stored)
 *
 * Events go to /user/queue/random (see RandomMatchEvent). After a MATCHED event the
 * clients run WebRTC over the existing /app/webrtc.signal pipeline.
 *
 * Thread-safety: the waiting list is a ConcurrentLinkedQueue and every compound
 * "find partner + pair" step runs inside one lock so two simultaneous joins can't
 * both miss each other or pair twice. Nothing slow (DB, messaging) runs under the lock.
 *
 * State is in-memory => single backend instance. Move to Redis if you ever scale out.
 */
@Service
@Slf4j
public class RandomMatchService {

    private static final String QUEUE_RANDOM = "/queue/random";
    private static final String QUEUE_RANDOM_CHAT = "/queue/random-chat";
    private static final int MAX_CHAT_LENGTH = 500;
    private static final long MIN_ACTION_GAP_MS = 700;

    private final ConcurrentLinkedQueue<UUID> waitingQueue = new ConcurrentLinkedQueue<>();
    private final Map<UUID, UUID> partners = new ConcurrentHashMap<>();      // active pairs (both directions)
    private final Map<UUID, UUID> lastPartner = new ConcurrentHashMap<>();   // avoid instant re-pairing after "Next"
    private final Map<UUID, String> names = new ConcurrentHashMap<>();
    private final Map<UUID, Set<UUID>> blockedByUser = new ConcurrentHashMap<>();
    private final Map<UUID, Long> lastAction = new ConcurrentHashMap<>();
    private final Object lock = new Object();

    private final SimpMessagingTemplate messagingTemplate;
    private final UserService userService;
    private final AiService aiService;

    public RandomMatchService(SimpMessagingTemplate messagingTemplate,
                              UserService userService,
                              AiService aiService) {
        this.messagingTemplate = messagingTemplate;
        this.userService = userService;
        this.aiService = aiService;
    }

    // ------------------------------------------------------------------
    // Commands
    // ------------------------------------------------------------------

    public void join(UUID me) {
        if (tooFast(me)) return;
        doJoin(me);
    }

    public void next(UUID me) {
        if (tooFast(me)) return;
        endPair(me);
        doJoin(me);
    }

    public void leave(UUID me) {
        leaveSilently(me);
        send(me, RandomMatchEvent.left());
    }

    /** Relays one chat line to the current partner. Throws IllegalArgumentException -> /user/queue/errors. */
    public void relayChat(UUID me, String content) {
        UUID partner = partners.get(me);
        if (partner == null) {
            throw new IllegalArgumentException("You're not connected to anyone right now.");
        }
        String text = content == null ? "" : content.trim();
        if (text.isEmpty()) return;
        if (text.length() > MAX_CHAT_LENGTH) {
            throw new IllegalArgumentException("Message is too long (max " + MAX_CHAT_LENGTH + " characters).");
        }
        if (aiService.isToxic(text)) {
            throw new IllegalArgumentException(AiService.TOXIC_MESSAGE);
        }
        messagingTemplate.convertAndSendToUser(
                partner.toString(),
                QUEUE_RANDOM_CHAT,
                RandomChatDTO.builder().content(text).senderId(me).sentAt(System.currentTimeMillis()).build());
    }

    @EventListener
    public void onDisconnect(SessionDisconnectEvent event) {
        Principal principal = event.getUser();
        if (principal == null) return;
        try {
            leaveSilently(StompPrincipalResolver.resolveUserId(principal));
        } catch (Exception ignored) {
            // unauthenticated / malformed principal — nothing to clean up
        }
    }

    // ------------------------------------------------------------------
    // Internals
    // ------------------------------------------------------------------

    private void doJoin(UUID me) {
        // Slow lookups happen BEFORE taking the lock.
        names.put(me, resolveName(me));
        blockedByUser.put(me, loadBlocked(me));
        endPair(me); // joining while paired ends the old pair

        UUID partner;
        synchronized (lock) {
            waitingQueue.remove(me); // never queue twice
            partner = pollPartner(me);
            if (partner != null) {
                partners.put(me, partner);
                partners.put(partner, me);
            } else {
                waitingQueue.add(me);
            }
        }

        if (partner == null) {
            send(me, RandomMatchEvent.waiting());
            return;
        }
        // The user who was already waiting sends the WebRTC offer.
        send(partner, RandomMatchEvent.matched(me, names.getOrDefault(me, "Stranger"), true));
        send(me, RandomMatchEvent.matched(partner, names.getOrDefault(partner, "Stranger"), false));
        log.info("Random match: {} <-> {}", me, partner);
    }

    /** Caller must hold {@code lock}. Removes and returns the first compatible waiting user. */
    private UUID pollPartner(UUID me) {
        Set<UUID> myBlocked = blockedByUser.getOrDefault(me, Set.of());
        UUID myLast = lastPartner.get(me);

        for (UUID candidate : waitingQueue) {
            if (candidate.equals(me)) continue;
            if (partners.containsKey(candidate)) { // stale entry
                waitingQueue.remove(candidate);
                continue;
            }
            if (myBlocked.contains(candidate)
                    || blockedByUser.getOrDefault(candidate, Set.of()).contains(me)) continue;
            if (candidate.equals(myLast) || me.equals(lastPartner.get(candidate))) continue;

            waitingQueue.remove(candidate);
            return candidate;
        }
        return null;
    }

    private void endPair(UUID me) {
        UUID partner;
        synchronized (lock) {
            partner = partners.remove(me);
            if (partner != null) {
                partners.remove(partner, me);
                lastPartner.put(me, partner);
                lastPartner.put(partner, me);
            }
        }
        if (partner != null) {
            send(partner, RandomMatchEvent.partnerLeft());
        }
    }

    private void leaveSilently(UUID me) {
        synchronized (lock) {
            waitingQueue.remove(me);
        }
        endPair(me);
        lastPartner.remove(me);
        names.remove(me);
        blockedByUser.remove(me);
        lastAction.remove(me);
    }

    private boolean tooFast(UUID me) {
        long now = System.currentTimeMillis();
        Long previous = lastAction.put(me, now);
        return previous != null && now - previous < MIN_ACTION_GAP_MS;
    }

    private String resolveName(UUID id) {
        try {
            String name = userService.getUserById(id).getFullName();
            return (name == null || name.isBlank()) ? "Stranger" : name;
        } catch (Exception e) {
            return "Stranger";
        }
    }

    private Set<UUID> loadBlocked(UUID id) {
        try {
            List<UserSummaryDTO> blocked = userService.getBlockedUsers(id);
            return blocked == null ? new HashSet<>()
                    : blocked.stream().map(UserSummaryDTO::getId).collect(Collectors.toCollection(HashSet::new));
        } catch (Exception e) {
            return new HashSet<>();
        }
    }

    private void send(UUID userId, RandomMatchEvent event) {
        messagingTemplate.convertAndSendToUser(userId.toString(), QUEUE_RANDOM, event);
    }
}
