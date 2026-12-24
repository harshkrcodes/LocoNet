// File: Backend/src/main/java/com/loconet/backend/service/ChatService.java
// UPDATED — added UserSocietyRepository dependency and requireVerifiedMember(),
// called from both saveSocietyMessage() and getSocietyHistory() so a user
// can only post to or read a society's chat if they're a verified member
// of it. 1-on-1 saveMessage()/getChatHistory() are unchanged.
package com.loconet.backend.service;

import com.loconet.backend.dto.ChatMessageDTO;
import com.loconet.backend.dto.SocietyMessageDTO;
import com.loconet.backend.entity.ChatMessage;
import com.loconet.backend.entity.ConversationState;
import com.loconet.backend.entity.MessageStatus;
import com.loconet.backend.entity.SocietyMessage;
import com.loconet.backend.exception.NotSocietyMemberException;
import com.loconet.backend.exception.ResourceNotFoundException;
import com.loconet.backend.repository.ChatMessageRepository;
import com.loconet.backend.repository.ConversationStateRepository;
import com.loconet.backend.repository.SocietyMessageRepository;
import com.loconet.backend.repository.UserSocietyRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
public class ChatService {

    // No status besides "PENDING" is ever written anywhere in this
    // codebase yet (Phase 3's onboarding flow sets it, nothing moves it
    // forward) — this check is correct as requested, but will reject
    // every user until a verification endpoint exists to set this value.
    private static final String VERIFIED_STATUS = "VERIFIED";

    private final ChatMessageRepository chatMessageRepository;
    private final SocietyMessageRepository societyMessageRepository;
    private final UserSocietyRepository userSocietyRepository;
    private final ConversationStateRepository conversationStateRepository;

    public ChatService(ChatMessageRepository chatMessageRepository,
                        SocietyMessageRepository societyMessageRepository,
                        UserSocietyRepository userSocietyRepository,
                        ConversationStateRepository conversationStateRepository) {
        this.chatMessageRepository = chatMessageRepository;
        this.societyMessageRepository = societyMessageRepository;
        this.userSocietyRepository = userSocietyRepository;
        this.conversationStateRepository = conversationStateRepository;
    }

    // ---- 1-on-1 (unchanged) ----

    @Transactional
    public ChatMessageDTO saveMessage(ChatMessageDTO incoming) {
        ChatMessage message = ChatMessage.builder()
                .senderId(incoming.getSenderId())
                .receiverId(incoming.getReceiverId())
                .content(incoming.getContent())
                .timestamp(LocalDateTime.now())
                .status(MessageStatus.SENT)
                .build();

        ChatMessage saved = chatMessageRepository.save(message);
        // a new message revives a conversation either side had deleted
        conversationStateRepository.unhideBetween(incoming.getSenderId(), incoming.getReceiverId());
        return toDto(saved);
    }

    @Transactional(readOnly = true)
    public List<ChatMessageDTO> getChatHistory(UUID userAId, UUID userBId) {
        LocalDateTime clearedAt = conversationStateRepository.findByUserIdAndOtherUserId(userAId, userBId)
                .map(ConversationState::getClearedAt)
                .orElse(null);
        return chatMessageRepository.findChatHistory(userAId, userBId)
                .stream()
                .filter(m -> clearedAt == null || (m.getTimestamp() != null && m.getTimestamp().isAfter(clearedAt)))
                .map(this::toDto)
                .collect(Collectors.toList());
    }

    @Transactional
    public int markMessagesAsRead(UUID readerId, UUID senderId) {
        return chatMessageRepository.markMessagesAsRead(senderId, readerId);
    }

    /**
     * Deletes one of the caller's own messages (for both participants).
     * @return the deleted message's identifiers so the controller can broadcast the removal.
     */
    @Transactional
    public ChatMessageDTO deleteOwnMessage(UUID currentUserId, UUID messageId) {
        ChatMessage message = chatMessageRepository.findById(messageId)
                .orElseThrow(() -> new ResourceNotFoundException("Message not found."));
        if (!currentUserId.equals(message.getSenderId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You can only delete your own messages.");
        }
        ChatMessageDTO dto = toDto(message);
        chatMessageRepository.delete(message);
        return dto;
    }

    /** "Delete chat": clears history and hides the conversation for {@code me} only. */
    @Transactional
    public void hideConversation(UUID me, UUID other) {
        if (me.equals(other)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid conversation.");
        }
        ConversationState state = conversationStateRepository.findByUserIdAndOtherUserId(me, other)
                .orElseGet(() -> ConversationState.builder().userId(me).otherUserId(other).build());
        state.setClearedAt(LocalDateTime.now());
        state.setHidden(true);
        conversationStateRepository.save(state);
    }

    /** Lower-cased ids of the people whose conversation {@code me} has deleted and not revived. */
    @Transactional(readOnly = true)
    public Set<String> getHiddenPartnerIds(UUID me) {
        return conversationStateRepository.findByUserIdAndHiddenTrue(me).stream()
                .map(s -> s.getOtherUserId().toString().toLowerCase())
                .collect(Collectors.toSet());
    }

    private ChatMessageDTO toDto(ChatMessage message) {
        return ChatMessageDTO.builder()
                .id(message.getId())
                .senderId(message.getSenderId())
                .receiverId(message.getReceiverId())
                .content(message.getContent())
                .timestamp(message.getTimestamp())
                .status(message.getStatus())
                .build();
    }

    // ---- Society / group chat ----

    @Transactional
    public SocietyMessageDTO saveSocietyMessage(SocietyMessageDTO incoming) {
        requireVerifiedMember(incoming.getSenderId(), incoming.getSocietyId());

        SocietyMessage message = SocietyMessage.builder()
                .societyId(incoming.getSocietyId())
                .senderId(incoming.getSenderId())
                .content(incoming.getContent())
                .timestamp(LocalDateTime.now())
                .build();

        SocietyMessage saved = societyMessageRepository.save(message);
        return toDto(saved);
    }

    @Transactional(readOnly = true)
    public List<SocietyMessageDTO> getSocietyHistory(UUID requesterId, UUID societyId) {
        requireVerifiedMember(requesterId, societyId);

        return societyMessageRepository.findBySocietyIdOrderByTimestampAsc(societyId)
                .stream()
                .map(this::toDto)
                .collect(Collectors.toList());
    }

    /**
     * Shared by both the read and write paths, per the requirement that
     * membership gates both. Throws rather than returning a boolean so
     * callers can't accidentally forget to check the result.
     */
    private void requireVerifiedMember(UUID userId, UUID societyId) {
        boolean isVerifiedMember = userSocietyRepository
                .existsByUser_IdAndSociety_IdAndVerificationStatus(userId, societyId, VERIFIED_STATUS);

        if (!isVerifiedMember) {
            throw new NotSocietyMemberException(
                    "User " + userId + " is not a verified member of society " + societyId);
        }
    }

    private SocietyMessageDTO toDto(SocietyMessage message) {
        return SocietyMessageDTO.builder()
                .id(message.getId())
                .societyId(message.getSocietyId())
                .senderId(message.getSenderId())
                .content(message.getContent())
                .timestamp(message.getTimestamp())
                .build();
    }
}
