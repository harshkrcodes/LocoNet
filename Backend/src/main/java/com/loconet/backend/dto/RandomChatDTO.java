package com.loconet.backend.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.UUID;

/**
 * Ephemeral chat line for random matches (never persisted).
 * Inbound  (/app/random.chat):        { content }
 * Outbound (/user/queue/random-chat): { content, senderId, sentAt }
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class RandomChatDTO {
    private String content;
    private UUID senderId;
    private Long sentAt;
}
