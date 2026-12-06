// File: Backend/src/main/java/com/loconet/backend/service/ConnectionService.java
// UPDATED for Phase 6 identity-trust pass:
//  - sendRequest(ConnectionRequestDTO) -> sendRequest(UUID senderId, UUID receiverId).
//    senderId is now an explicit argument from the authenticated caller,
//    not a field read off the request body.
//  - respondToRequest(...) gained a currentUserId argument and now
//    verifies the caller is actually the connection's receiver before
//    allowing ACCEPTED/REJECTED — closes a second loophole found during
//    this pass (previously anyone who knew a connectionId could respond
//    to it).
package com.loconet.backend.service;

import com.loconet.backend.dto.ConnectionResponseDTO;
import com.loconet.backend.dto.UserSummaryDTO;
import com.loconet.backend.entity.MatchStatus;
import com.loconet.backend.entity.User;
import com.loconet.backend.entity.UserConnection;
import com.loconet.backend.exception.ConnectionConflictException;
import com.loconet.backend.exception.InvalidConnectionRequestException;
import com.loconet.backend.exception.ResourceNotFoundException;
import com.loconet.backend.exception.UnauthorizedConnectionActionException;
import com.loconet.backend.repository.BlockRepository;
import com.loconet.backend.repository.UserConnectionRepository;
import com.loconet.backend.repository.UserRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
public class ConnectionService {

    private final UserConnectionRepository userConnectionRepository;
    private final UserRepository userRepository;
    private final BlockRepository blockRepository;

    public ConnectionService(UserConnectionRepository userConnectionRepository,
                              UserRepository userRepository,
                              BlockRepository blockRepository) {
        this.userConnectionRepository = userConnectionRepository;
        this.userRepository = userRepository;
        this.blockRepository = blockRepository;
    }

    public static final String BLOCKED_MESSAGE = "You can't interact with this user.";

    /** True when either user has blocked the other. */
    @Transactional(readOnly = true)
    public boolean isBlockedEitherWay(UUID userA, UUID userB) {
        return blockRepository.existsBlockBetween(userA, userB);
    }

    /** Throws IllegalArgumentException (-> /user/queue/errors over STOMP) when a block exists in either direction. */
    @Transactional(readOnly = true)
    public void assertNotBlocked(UUID userA, UUID userB) {
        if (isBlockedEitherWay(userA, userB)) {
            throw new IllegalArgumentException(BLOCKED_MESSAGE);
        }
    }

    /** Every user who blocked {@code userId} or was blocked by them. */
    @Transactional(readOnly = true)
    public Set<UUID> getBlockedEitherWayIds(UUID userId) {
        return new HashSet<>(blockRepository.getExcludedUserIds(userId));
    }

    @Transactional
    public ConnectionResponseDTO sendRequest(UUID senderId, UUID receiverId) {
        if (senderId.equals(receiverId)) {
            throw new InvalidConnectionRequestException("A user cannot send a connection request to themselves");
        }

        if (isBlockedEitherWay(senderId, receiverId)) {
            throw new InvalidConnectionRequestException(BLOCKED_MESSAGE);
        }

        if (userConnectionRepository.existsConnectionBetween(senderId, receiverId)) {
            throw new ConnectionConflictException("A connection already exists between these users");
        }

        User sender = userRepository.findById(senderId)
                .orElseThrow(() -> new ResourceNotFoundException("Sender not found: " + senderId));
        User receiver = userRepository.findById(receiverId)
                .orElseThrow(() -> new ResourceNotFoundException("Receiver not found: " + receiverId));

        UserConnection connection = UserConnection.builder()
                .sender(sender)
                .receiver(receiver)
                .status(MatchStatus.PENDING)
                .build();

        UserConnection saved = userConnectionRepository.save(connection);
        return toDto(saved);
    }

    @Transactional
    public ConnectionResponseDTO respondToRequest(UUID connectionId, MatchStatus decision, UUID currentUserId) {
        if (decision != MatchStatus.ACCEPTED && decision != MatchStatus.REJECTED) {
            throw new InvalidConnectionRequestException("status must be ACCEPTED or REJECTED");
        }

        UserConnection connection = userConnectionRepository.findById(connectionId)
                .orElseThrow(() -> new ResourceNotFoundException("Connection request not found: " + connectionId));

        if (!connection.getReceiver().getId().equals(currentUserId)) {
            throw new UnauthorizedConnectionActionException(
                    "Only the receiver of a connection request can respond to it");
        }

        if (connection.getStatus() != MatchStatus.PENDING) {
            throw new ConnectionConflictException(
                    "This request has already been " + connection.getStatus().name().toLowerCase());
        }

        connection.setStatus(decision);
        UserConnection updated = userConnectionRepository.save(connection);
        return toDto(updated);
    }

    @Transactional(readOnly = true)
    public List<ConnectionResponseDTO> getPendingRequests(UUID userId) {
        return userConnectionRepository.findByReceiverIdAndStatus(userId, MatchStatus.PENDING)
                .stream()
                .map(this::toDto)
                .collect(Collectors.toList());
    }

    private ConnectionResponseDTO toDto(UserConnection connection) {
        return ConnectionResponseDTO.builder()
                .id(connection.getId())
                .sender(toSummary(connection.getSender()))
                .receiver(toSummary(connection.getReceiver()))
                .status(connection.getStatus())
                .createdAt(connection.getCreatedAt())
                .updatedAt(connection.getUpdatedAt())
                .build();
    }

    private UserSummaryDTO toSummary(User user) {
        return UserSummaryDTO.builder()
                .id(user.getId())
                .fullName(user.getFullName())
                .userTier(user.getUserTier())
                .intent(user.getIntent())
                .build();
    }
}
