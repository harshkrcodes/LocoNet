package com.loconet.backend.controller;

import com.loconet.backend.dto.SocietyMessageDTO;
import com.loconet.backend.dto.SocietyRoomDTO;
import com.loconet.backend.dto.SocietyRoomRequest;
import com.loconet.backend.exception.NotSocietyMemberException;
import com.loconet.backend.security.StompPrincipalResolver;
import com.loconet.backend.service.AiService;
import com.loconet.backend.service.SocietyRoomService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.messaging.handler.annotation.MessageExceptionHandler;
import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.messaging.simp.annotation.SendToUser;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.net.URI;
import java.security.Principal;
import java.util.List;
import java.util.UUID;

@RestController
public class SocietyController {

    private final SocietyRoomService societyRoomService;
    private final SimpMessagingTemplate messagingTemplate;
    private final AiService aiService;

    public SocietyController(SocietyRoomService societyRoomService,
                             SimpMessagingTemplate messagingTemplate,
                             AiService aiService) {
        this.societyRoomService = societyRoomService;
        this.messagingTemplate = messagingTemplate;
        this.aiService = aiService;
    }

    @PostMapping("/api/societies/rooms")
    public ResponseEntity<SocietyRoomDTO> createRoom(
            @AuthenticationPrincipal UUID currentUserId,
            @Valid @RequestBody SocietyRoomRequest request) {
        SocietyRoomDTO created = societyRoomService.createRoom(currentUserId, request);
        return ResponseEntity.created(URI.create("/api/societies/rooms/" + created.getId())).body(created);
    }

    @GetMapping("/api/societies/rooms/nearby")
    public ResponseEntity<List<SocietyRoomDTO>> nearby(
            @AuthenticationPrincipal UUID currentUserId,
            @RequestParam double latitude,
            @RequestParam double longitude,
            @RequestParam(required = false) Double radiusMeters) {
        return ResponseEntity.ok(societyRoomService.findNearby(currentUserId, latitude, longitude, radiusMeters));
    }

    @PostMapping("/api/societies/rooms/{societyId}/join")
    public ResponseEntity<SocietyRoomDTO> join(
            @AuthenticationPrincipal UUID currentUserId,
            @PathVariable UUID societyId,
            @Valid @RequestBody SocietyRoomRequest request) {
        return ResponseEntity.ok(societyRoomService.joinRoom(
                currentUserId, societyId, request.getLatitude(), request.getLongitude()));
    }

    @DeleteMapping("/api/societies/rooms/{societyId}/leave")
    public ResponseEntity<String> leave(
            @AuthenticationPrincipal UUID currentUserId,
            @PathVariable UUID societyId) {
        societyRoomService.leaveRoom(currentUserId, societyId);
        return ResponseEntity.ok("Left room successfully");
    }

    @GetMapping("/api/societies/rooms/{societyId}/messages")
    public ResponseEntity<List<SocietyMessageDTO>> messages(
            @AuthenticationPrincipal UUID currentUserId,
            @PathVariable UUID societyId) {
        return ResponseEntity.ok(societyRoomService.getMessages(currentUserId, societyId));
    }

    /**
     * SEND /app/society.room.send  ->  broadcast /topic/society/{societyId}
     * Abusive text is rejected BEFORE saving; the sender gets the reason on /user/queue/errors.
     */
    @MessageMapping("/society.room.send")
    public void sendRoomMessage(SocietyMessageDTO incoming, Principal principal) {
        UUID senderId = StompPrincipalResolver.resolveUserId(principal);

        if (aiService.isToxic(incoming.getContent())) {
            throw new IllegalArgumentException(AiService.TOXIC_MESSAGE);
        }

        SocietyMessageDTO saved = societyRoomService.sendMessage(
                senderId, incoming.getSocietyId(), incoming.getContent());
        messagingTemplate.convertAndSend("/topic/society/" + saved.getSocietyId(), saved);
    }

    @MessageExceptionHandler({NotSocietyMemberException.class, IllegalArgumentException.class})
    @SendToUser("/queue/errors")
    public String handleRoomError(RuntimeException ex) {
        return ex.getMessage();
    }
}
