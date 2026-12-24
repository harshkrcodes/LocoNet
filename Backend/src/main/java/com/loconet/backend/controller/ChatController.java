package com.loconet.backend.controller;

import com.loconet.backend.dto.ChatMessageDTO;
import com.loconet.backend.dto.SocietyMessageDTO;
import com.loconet.backend.exception.NotSocietyMemberException;
import com.loconet.backend.security.StompPrincipalResolver;
import com.loconet.backend.service.ChatService;
import com.loconet.backend.service.ConnectionService;
import com.loconet.backend.service.ProfanityFilterService;
import org.springframework.http.ResponseEntity;
import org.springframework.messaging.handler.annotation.MessageExceptionHandler;
import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.messaging.simp.annotation.SendToUser;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.security.Principal;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
public class ChatController {

    private static final String QUEUE_READ_RECEIPTS = "/queue/read-receipts";
    private static final String QUEUE_MESSAGES = "/queue/messages";
    private static final String QUEUE_DELETIONS = "/queue/message-deletions";

    private final ChatService chatService;
    private final SimpMessagingTemplate messagingTemplate;
    private final ConnectionService connectionService;
    private final ProfanityFilterService profanityFilter;

    public ChatController(ChatService chatService,
                          SimpMessagingTemplate messagingTemplate,
                          ConnectionService connectionService,
                          ProfanityFilterService profanityFilter) {
        this.chatService = chatService;
        this.messagingTemplate = messagingTemplate;
        this.connectionService = connectionService;
        this.profanityFilter = profanityFilter;
    }

    // ---- 1-on-1 ----

    /**
     * SEND /app/chat  ChatMessageDTO { receiverId, content }.
     * Rejected (error text on /user/queue/errors, nothing saved) when the text is empty or abusive,
     * or when either user has blocked the other.
     */
    @MessageMapping("/chat")
    public void handleChatMessage(ChatMessageDTO incoming, Principal principal) {
        UUID senderId = StompPrincipalResolver.resolveUserId(principal);

        if (incoming == null || incoming.getReceiverId() == null) {
            throw new IllegalArgumentException("Receiver is required.");
        }
        UUID receiverId = incoming.getReceiverId();
        if (senderId.equals(receiverId)) {
            throw new IllegalArgumentException("You can't message yourself.");
        }
        String content = incoming.getContent() == null ? "" : incoming.getContent().trim();
        if (content.isEmpty()) {
            throw new IllegalArgumentException("Message cannot be empty.");
        }

        profanityFilter.assertClean(content);
        connectionService.assertNotBlocked(senderId, receiverId);

        ChatMessageDTO verified = ChatMessageDTO.builder()
                .senderId(senderId)
                .receiverId(receiverId)
                .content(content)
                .build();

        ChatMessageDTO saved = chatService.saveMessage(verified);

        messagingTemplate.convertAndSendToUser(
                saved.getReceiverId().toString(),
                QUEUE_MESSAGES,
                saved
        );
    }

    @GetMapping("/api/chat/history")
    public ResponseEntity<List<ChatMessageDTO>> getChatHistory(
            @AuthenticationPrincipal UUID currentUserId,
            @RequestParam UUID otherUserId
    ) {
        int updated = chatService.markMessagesAsRead(currentUserId, otherUserId);
        if (updated > 0) {
            messagingTemplate.convertAndSendToUser(
                    otherUserId.toString(),
                    QUEUE_READ_RECEIPTS,
                    Map.of("readerId", currentUserId)
            );
        }
        return ResponseEntity.ok(chatService.getChatHistory(currentUserId, otherUserId));
    }

    /**
     * DELETE own message (removed for both people). 204 deleted - 403 not yours - 404 unknown.
     * Both participants get { messageId, senderId, receiverId } on /user/queue/message-deletions.
     */
    @DeleteMapping("/api/chat/messages/{messageId}")
    public ResponseEntity<Void> deleteMessage(
            @AuthenticationPrincipal UUID currentUserId,
            @PathVariable UUID messageId
    ) {
        ChatMessageDTO deleted = chatService.deleteOwnMessage(currentUserId, messageId);
        Map<String, Object> event = Map.of(
                "messageId", messageId,
                "senderId", deleted.getSenderId(),
                "receiverId", deleted.getReceiverId());
        messagingTemplate.convertAndSendToUser(deleted.getReceiverId().toString(), QUEUE_DELETIONS, event);
        messagingTemplate.convertAndSendToUser(deleted.getSenderId().toString(), QUEUE_DELETIONS, event);
        return ResponseEntity.noContent().build();
    }

    /** "Delete chat": clears the conversation for the caller only; the other person keeps theirs. */
    @DeleteMapping("/api/chat/conversations/{otherUserId}")
    public ResponseEntity<Void> deleteConversation(
            @AuthenticationPrincipal UUID currentUserId,
            @PathVariable UUID otherUserId
    ) {
        chatService.hideConversation(currentUserId, otherUserId);
        return ResponseEntity.noContent().build();
    }

    // ---- Society / group chat ----

    /**
     * senderId still comes from the Principal, and ChatService verifies that sender is a
     * verified member of the target societyId before saving - see handleSocietyChatException().
     */
    @MessageMapping("/society.chat")
    public void handleSocietyChatMessage(SocietyMessageDTO incoming, Principal principal) {
        UUID senderId = StompPrincipalResolver.resolveUserId(principal);

        profanityFilter.assertClean(incoming.getContent());

        SocietyMessageDTO verified = SocietyMessageDTO.builder()
                .societyId(incoming.getSocietyId())
                .senderId(senderId)
                .content(incoming.getContent())
                .build();

        SocietyMessageDTO saved = chatService.saveSocietyMessage(verified);

        messagingTemplate.convertAndSend(
                "/topic/society/" + saved.getSocietyId(),
                saved
        );
    }

    /**
     * Routes a rejected STOMP SEND (not a member, blocked, abusive text...) back to the sender's own
     * /user/queue/errors - nothing is broadcast to the other participants.
     */
    @MessageExceptionHandler({NotSocietyMemberException.class, IllegalArgumentException.class})
    @SendToUser("/queue/errors")
    public String handleSocietyChatException(RuntimeException ex) {
        return ex.getMessage();
    }

    /** Requester must themselves be a verified member of societyId to read its history. */
    @GetMapping("/api/society-chat/history")
    public ResponseEntity<List<SocietyMessageDTO>> getSocietyHistory(
            @AuthenticationPrincipal UUID currentUserId,
            @RequestParam UUID societyId
    ) {
        return ResponseEntity.ok(chatService.getSocietyHistory(currentUserId, societyId));
    }
}
