package com.loconet.backend.dto;

import java.time.Instant;
import java.util.UUID;

public record SosAlertDTO(
        UUID id,
        UUID senderId,
        String senderName,
        String category,
        String note,
        double latitude,
        double longitude,
        double radiusMeters,
        String status,
        Instant createdAt
) {}