package com.loconet.backend.dto;

import com.loconet.backend.entity.UserIntent;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.UUID;

/** One row of GET /api/ai/matches. */
@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class AiMatchResponse {

    private UUID userId;
    private String fullName;
    private UserIntent intent;
    private String userTier;
    private Double distanceInMeters;

    /** 0-100 similarity score. */
    private int matchScore;

    /** One short, friendly line explaining the match. */
    private String reason;

    /** "GEMINI" when scored by the model, "HEURISTIC" for the built-in fallback. */
    private String source;
}
