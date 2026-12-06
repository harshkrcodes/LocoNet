package com.loconet.backend.service;

import com.loconet.backend.dto.RandomChatDTO;
import com.loconet.backend.dto.RandomMatchEvent;
import com.loconet.backend.event.UserBlockedEvent;
import com.loconet.backend.security.StompPrincipalResolver;
import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.event.EventListener;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.socket.messaging.SessionDisconnectEvent;

import java.security.Principal;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/**
 * Omegle-style matchmaking over STOMP.
 *
 *   /app/random.join  -> enter the queue (or get paired instantly)
 *   /app/random.next  -> leave the current partner, re-enter the queue
 *   /app/random.leave -> leave the queue / current partner
 *   /app/random.chat  -> ephemeral text relay to the current partner (never stored)
 *
 * Strict WebRTC roles: every pair has exactly one INITIATOR (the user who was already waiting - creates and
 * sends the OFFER) and one RECEIVER (waits for the OFFER, replies with the ANSWER). WebRTCController enforces
 * it, so a second OFFER from the receiver can never cause signalling glare.
 *
 * Blocks are honoured in both directions: sets are loaded at join and updated live by UserBlockedEvent.
 * State is in-memory => single backend instance. Move to Redis if you ever scale out.
 */
@Service
@Slf4j
public class RandomMatchService {

    private static final String QUEUE_RANDOM = "/queue/random";
    private static final String QUEUE_RANDOM_CHAT = "/queue/random-chat";
    private static final int MAX_CHAT_LENGTH = 500;
    private static final long MIN_ACTION_GAP_MS = 700;
    /** After "Next", don't instantly re-pair the same two people. */
    private static final long REPAIR_COOLDOWN_MS = 15_000;

    private record Recent(UUID partner, long at) {}

    private final ConcurrentLinkedQueue<UUID> waitingQueue = new ConcurrentLinkedQueue<>();
    private final Map<UUID, UUID> partners = new ConcurrentHashMap<>();      // active pairs (both directions)
    private final Set<UUID> initiators = ConcurrentHashMap.newKeySet();      // the INITIATOR of each active pair
    private final Map<UUID, Recent> lastPartner = new ConcurrentHashMap<>();
    private final Map<UUID, String> names = new ConcurrentHashMap<>();
    private final Map<UUID, Set<UUID>> blockedByUser = new ConcurrentHashMap<>(); // both directions
    private final Map<UUID, Long> lastAction = new ConcurrentHashMap<>();
    private final Object lock = new Object();

    private final ScheduledExecutorService retryExecutor = Executors.newSingleThreadScheduledExecutor(r -> {
        Thread t = new Thread(r, "random-match-retry");
        t.setDaemon(true);
        return t;
    });

    private final SimpMessagingTemplate messagingTemplate;
    private final UserService userService;
    private final ConnectionService connectionService;
    private final ProfanityFilterService profanityFilter;

    public RandomMatchService(SimpMessagingTemplate messagingTemplate,
                              UserService userService,
                              ConnectionService connectionService,
                              ProfanityFilterService profanityFilter) {
        this.messagingTemplate = messagingTemplate;
        this.userService = userService;
        this.connectionService = connectionService;
        this.profanityFilter = profanityFilter;
    }

    @PreDestroy
    void shutdown() {
        retryExecutor.shutdownNow();
    }

    // ------------------------------------------------------------------
    // Queries used by WebRTCController
    // ------------------------------------------------------------------

    public boolean arePaired(UUID a, UUID b) {
        return b != null && b.equals(partners.get(a));
    }

    public boolean isInitiator(UUID userId) {
        return initiators.contains(userId);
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
        profanityFilter.assertClean(text);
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
            // unauthenticated / malformed principal - nothing to clean up
        }
    }

    /** A block ends any active pair between the two users and keeps them apart from now on. */
    @EventListener
    public void onUserBlocked(UserBlockedEvent event) {
        UUID blocker = event.blockerId();
        UUID blocked = event.blockedId();
        blockedByUser.computeIfPresent(blocker, (k, set) -> { set.add(blocked); return set; });
        blockedByUser.computeIfPresent(blocked, (k, set) -> { set.add(blocker); return set; });
        if (arePaired(blocker, blocked)) {
            endPair(blocker);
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
                initiators.add(partner); // the one who was already waiting sends the OFFER
                initiators.remove(me);
            } else {
                waitingQueue.add(me);
            }
        }

        if (partner == null) {
            send(me, RandomMatchEvent.waiting());
            scheduleRetryIfCoolingDown(me);
            return;
        }

        String matchId = UUID.randomUUID().toString();
        send(partner, RandomMatchEvent.matched(me, names.getOrDefault(me, "Stranger"), true, matchId));
        send(me, RandomMatchEvent.matched(partner, names.getOrDefault(partner, "Stranger"), false, matchId));
        log.info("Random match {}: initiator={} receiver={}", matchId, partner, me);
    }

    /** Caller must hold {@code lock}. Removes and returns the first compatible waiting user. */
    private UUID pollPartner(UUID me) {
        Set<UUID> myBlocked = blockedByUser.getOrDefault(me, Set.of());
        long now = System.currentTimeMillis();

        for (UUID candidate : waitingQueue) {
            if (candidate.equals(me)) continue;
            if (partners.containsKey(candidate)) { // stale entry
                waitingQueue.remove(candidate);
                continue;
            }
            if (myBlocked.contains(candidate)
                    || blockedByUser.getOrDefault(candidate, Set.of()).contains(me)) continue;
            if (recentlyPaired(me, candidate, now) || recentlyPaired(candidate, me, now)) continue;

            waitingQueue.remove(candidate);
            return candidate;
        }
        return null;
    }

    private boolean recentlyPaired(UUID user, UUID other, long now) {
        Recent r = lastPartner.get(user);
        return r != null && r.partner().equals(other) && now - r.at() < REPAIR_COOLDOWN_MS;
    }

    /** If the only people waiting are ones we just left, try again once the cooldown has passed. */
    private void scheduleRetryIfCoolingDown(UUID me) {
        Recent r = lastPartner.get(me);
        if (r == null || System.currentTimeMillis() - r.at() >= REPAIR_COOLDOWN_MS) return;
        retryExecutor.schedule(() -> {
            try {
                if (waitingQueue.contains(me) && !partners.containsKey(me)) doJoin(me);
            } catch (Exception e) {
                log.debug("Random match retry failed for {}", me, e);
            }
        }, REPAIR_COOLDOWN_MS + 500, TimeUnit.MILLISECONDS);
    }

    private void endPair(UUID me) {
        UUID partner;
        synchronized (lock) {
            partner = partners.remove(me);
            initiators.remove(me);
            if (partner != null) {
                partners.remove(partner, me);
                initiators.remove(partner);
                long now = System.currentTimeMillis();
                lastPartner.put(me, new Recent(partner, now));
                lastPartner.put(partner, new Recent(me, now));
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

    /** Everyone who blocked this user or was blocked by them, as a thread-safe set. */
    private Set<UUID> loadBlocked(UUID id) {
        Set<UUID> set = ConcurrentHashMap.newKeySet();
        try {
            set.addAll(connectionService.getBlockedEitherWayIds(id));
        } catch (Exception e) {
            log.warn("Could not load blocks for {}: {}", id, e.getClass().getSimpleName());
        }
        return set;
    }

    private void send(UUID userId, RandomMatchEvent event) {
        messagingTemplate.convertAndSendToUser(userId.toString(), QUEUE_RANDOM, event);
    }
}
