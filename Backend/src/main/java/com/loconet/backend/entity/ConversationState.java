package com.loconet.backend.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;
import java.util.UUID;

/**
 * Per-user "delete chat" marker. Messages stay in the table for the other participant; this user just
 * stops seeing anything older than {@code clearedAt}, and the conversation is hidden from their inbox
 * until a new message arrives.
 */
@Entity
@Table(name = "conversation_states", uniqueConstraints = {
        @UniqueConstraint(columnNames = {"user_id", "other_user_id"})
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ConversationState {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "other_user_id", nullable = false)
    private UUID otherUserId;

    @Column(name = "cleared_at", nullable = false)
    private LocalDateTime clearedAt;

    @Column(name = "hidden", nullable = false)
    private boolean hidden;
}
