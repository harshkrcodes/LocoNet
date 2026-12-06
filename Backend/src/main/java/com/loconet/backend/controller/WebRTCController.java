package com.loconet.backend.controller;

import com.loconet.backend.dto.WebRTCSignalDTO;
import com.loconet.backend.event.UserBlockedEvent;
import com.loconet.backend.security.StompPrincipalResolver;
import com.loconet.backend.service.ConnectionService;
import com.loconet.backend.service.RandomMatchService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.event.EventListener;
import org.springframework.messaging.handler.annotation.MessageExceptionHandler;
import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.messaging.simp.annotation.SendToUser;
import org.springframework.stereotype.Controller;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.security.Principal;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/**
 * WebRTC signalling relay.
 *   SEND      /app/webrtc.signal (alias /app/signal.send)  WebRTCSignalDTO { type, receiverId, sdp?, candidate?, data? }
 *   SUBSCRIBE /user/queue/webrtc
 *
 * Server-side rules:
 *  - the sender is always the authenticated user (senderId is stamped here);
 *  - OFFER / ANSWER between users where either blocked the other is refused (the caller just sees CALL_REJECT);
 *  - between random-match partners only the designated INITIATOR may send an OFFER (no glare), and the OFFER is
 *    stamped {"callType":..,"random":true} so the receiver auto-answers without depending on event ordering.
 *    For everyone else the "random" flag is stripped, so clients cannot forge it.
 */
@Controller
@Slf4j
public class WebRTCController {

    private static final String QUEUE_WEBRTC = "/queue/webrtc";

    private final SimpMessagingTemplate messagingTemplate;
    private final ConnectionService connectionService;
    private final RandomMatchService randomMatchService;
    private final ObjectMapper objectMapper;

    public WebRTCController(SimpMessagingTemplate messagingTemplate,
                            ConnectionService connectionService,
                            RandomMatchService randomMatchService,
                            ObjectMapper objectMapper) {
        this.messagingTemplate = messagingTemplate;
        this.connectionService = connectionService;
        this.randomMatchService = randomMatchService;
        this.objectMapper = objectMapper;
    }

    @MessageMapping({"/webrtc.signal", "/signal.send"})
    public void relaySignal(WebRTCSignalDTO incoming, Principal principal) {
        UUID senderId = StompPrincipalResolver.resolveUserId(principal);

        if (incoming == null || incoming.getType() == null || incoming.getReceiverId() == null) {
            throw new IllegalArgumentException("Signal type and receiverId are required.");
        }
        UUID receiverId = incoming.getReceiverId();
        if (senderId.equals(receiverId)) {
            throw new IllegalArgumentException("You cannot signal yourself.");
        }

        String type = String.valueOf(incoming.getType()).toUpperCase(Locale.ROOT);
        String data = incoming.getData();

        if (("OFFER".equals(type) || "ANSWER".equals(type))
                && connectionService.isBlockedEitherWay(senderId, receiverId)) {
            log.info("WebRTC {} refused (block): {} -> {}", type, senderId, receiverId);
            reply(senderId, "OFFER".equals(type) ? "CALL_REJECT" : "CALL_END", receiverId);
            return;
        }

        if ("OFFER".equals(type)) {
            boolean randomPair = randomMatchService.arePaired(senderId, receiverId);
            if (randomPair && !randomMatchService.isInitiator(senderId)) {
                log.warn("WebRTC OFFER dropped: {} is the RECEIVER of its random pair with {}", senderId, receiverId);
                return;
            }
            data = offerData(incoming.getData(), randomPair);
        }

        WebRTCSignalDTO verified = WebRTCSignalDTO.builder()
                .type(incoming.getType())
                .senderId(senderId)
                .receiverId(receiverId)
                .sdp(incoming.getSdp())
                .candidate(incoming.getCandidate())
                .data(data)
                .build();

        log.info("WebRTC {} : {} -> {}", type, senderId, receiverId);
        messagingTemplate.convertAndSendToUser(receiverId.toString(), QUEUE_WEBRTC, verified);
    }

    /** Blocking someone ends whatever call is running between the two. */
    @EventListener
    public void onUserBlocked(UserBlockedEvent event) {
        reply(event.blockerId(), "CALL_END", event.blockedId());
        reply(event.blockedId(), "CALL_END", event.blockerId());
    }

    /** Delivers a server-generated signal to {@code target} as if it came from {@code from}. */
    private void reply(UUID target, String type, UUID from) {
        Map<String, Object> signal = new LinkedHashMap<>();
        signal.put("type", type);
        signal.put("senderId", from);
        signal.put("receiverId", target);
        messagingTemplate.convertAndSendToUser(target.toString(), QUEUE_WEBRTC, signal);
    }

    /** Rebuilds OFFER.data from scratch: only callType survives from the client, "random" is set by the server. */
    private String offerData(String clientData, boolean random) {
        String callType = "AUDIO";
        try {
            if (clientData != null && !clientData.isBlank()) {
                JsonNode node = objectMapper.readTree(clientData);
                String requested = node.path("callType").asString("AUDIO").toUpperCase(Locale.ROOT);
                if ("VIDEO".equals(requested)) callType = "VIDEO";
            }
        } catch (Exception ignored) {
            // legacy / malformed payload -> default to AUDIO
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("callType", callType);
        if (random) out.put("random", true);
        return objectMapper.writeValueAsString(out);
    }

    @MessageExceptionHandler(IllegalArgumentException.class)
    @SendToUser("/queue/errors")
    public String handleSignalError(IllegalArgumentException ex) {
        return ex.getMessage();
    }
}
