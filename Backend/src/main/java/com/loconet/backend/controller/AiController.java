package com.loconet.backend.controller;

import com.loconet.backend.dto.AiMatchResponse;
import com.loconet.backend.service.AiService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/ai")
public class AiController {

    private static final double DEFAULT_RADIUS_METERS = 10000.0;
    private static final double MIN_RADIUS_METERS = 100.0;
    private static final double MAX_RADIUS_METERS = 50000.0;

    private final AiService aiService;

    public AiController(AiService aiService) {
        this.aiService = aiService;
    }

    /**
     * GET /api/ai/matches?lat=&lon=&radiusMeters=
     * Top 3 nearby users with the most similar mindset to the caller (bio + interests + organization).
     * Returns [] when the caller's profile is empty or nobody suitable is nearby.
     */
    @GetMapping("/matches")
    public ResponseEntity<?> smartMatches(
            @AuthenticationPrincipal UUID userId,
            @RequestParam double lat,
            @RequestParam double lon,
            @RequestParam(required = false) Double radiusMeters) {

        if (lat < -90 || lat > 90 || lon < -180 || lon > 180) {
            return ResponseEntity.badRequest().body(Map.of("message", "Invalid coordinates."));
        }
        double radius = radiusMeters == null ? DEFAULT_RADIUS_METERS : radiusMeters;
        radius = Math.max(MIN_RADIUS_METERS, Math.min(MAX_RADIUS_METERS, radius));

        List<AiMatchResponse> matches = aiService.findSmartMatches(userId, lat, lon, radius);
        return ResponseEntity.ok(matches);
    }
}
