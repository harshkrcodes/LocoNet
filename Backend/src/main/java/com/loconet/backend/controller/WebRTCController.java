package com.loconet.backend.controller;

import com.loconet.backend.dto.SignalingMessage;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.messaging.handler.annotation.Payload;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Controller;

@Controller
@Slf4j
public class WebRTCController {

    private final SimpMessagingTemplate messagingTemplate;

    @Autowired
    public WebRTCController(SimpMessagingTemplate messagingTemplate) {
        this.messagingTemplate = messagingTemplate;
    }

    @MessageMapping("/webrtc.signal")
    public void handleSignaling(@Payload SignalingMessage message) {
        log.info("Routing WebRTC {} signal from User {} to User {}",
                message.getType(), message.getSenderId(), message.getReceiverId());

        // Receiver ko uske private WebSocket channel par signal bhej do
        // Message wil be sent to: /user/{receiverId}/queue/webrtc
        messagingTemplate.convertAndSendToUser(
                message.getReceiverId().toString(),
                "/queue/webrtc",
                message
        );
    }
}