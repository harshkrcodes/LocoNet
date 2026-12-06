package com.loconet.backend.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.UUID;

/** One Smart Match card. Identical shape whether the score came from the LLM or the deterministic fallback. */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AiMatchResponse {
    private UUID userId;
    private String fullName;
    private String intent;
    private String userTier;
    private Double distanceInMeters;
    /** 30-100 - anything below 30 is never returned. */
    private Integer matchPercentage;
    /** One short sentence. */
    private String matchReason;
}
