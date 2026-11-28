package com.loconet.backend.controller;

import com.loconet.backend.dto.WebRTCSignalDTO;
import com.loconet.backend.security.StompPrincipalResolver;
import lombok.extern.slf4j.Slf4j;
import org.springframework.messaging.handler.annotation.MessageExceptionHandler;
import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.messaging.simp.annotation.SendToUser;
import org.springframework.stereotype.Controller;

import java.security.Principal;
import java.util.UUID;

@Controller
@Slf4j
public class WebRTCController {

    private final SimpMessagingTemplate messagingTemplate;

    public WebRTCController(SimpMessagingTemplate messagingTemplate) {
        this.messagingTemplate = messagingTemplate;
    }

    /**
     * SEND to /app/webrtc.signal (alias: /app/signal.send)
     * Relayed to /user/{receiverId}/queue/webrtc
     */
    @MessageMapping({"/webrtc.signal", "/signal.send"})
    public void relaySignal(WebRTCSignalDTO incoming, Principal principal) {
        UUID senderId = StompPrincipalResolver.resolveUserId(principal);

        if (incoming == null || incoming.getType() == null || incoming.getReceiverId() == null) {
            throw new IllegalArgumentException("Signal type and receiverId are required.");
        }
        if (senderId.equals(incoming.getReceiverId())) {
            throw new IllegalArgumentException("You cannot signal yourself.");
        }

        WebRTCSignalDTO verified = WebRTCSignalDTO.builder()
                .type(incoming.getType())
                .senderId(senderId)
                .receiverId(incoming.getReceiverId())
                .sdp(incoming.getSdp())
                .candidate(incoming.getCandidate())
                .data(incoming.getData())
                .build();

        log.info("WebRTC {} : {} -> {}", verified.getType(), senderId, verified.getReceiverId());

        messagingTemplate.convertAndSendToUser(
                verified.getReceiverId().toString(),
                "/queue/webrtc",
                verified
        );
    }

    @MessageExceptionHandler(IllegalArgumentException.class)
    @SendToUser("/queue/errors")
    public String handleSignalError(IllegalArgumentException ex) {
        return ex.getMessage();
    }
}
