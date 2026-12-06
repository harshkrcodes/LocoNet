package com.loconet.backend.controller;

import com.loconet.backend.dto.ShoutRequest;
import com.loconet.backend.dto.ShoutResponse;
import com.loconet.backend.service.ProfanityFilterService;
import com.loconet.backend.service.ShoutDeletionService;
import com.loconet.backend.service.ShoutService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.security.Principal;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/shouts")
@RequiredArgsConstructor
public class ShoutController {

    /** Shouts disappear from the feed this long after they were posted. */
    private static final Duration SHOUT_TTL = Duration.ofHours(24);

    private final ShoutService shoutService;
    private final ShoutDeletionService shoutDeletionService;
    private final ProfanityFilterService profanityFilter;

    /**
     * Endpoint to broadcast a new shout to nearby users.
     * Abusive content is rejected with 400 before anything is saved.
     */
    @PostMapping
    public ResponseEntity<?> createShout(@RequestBody ShoutRequest request, Principal principal) {
        if (profanityFilter.containsProfanity(request.getContent())) {
            return ResponseEntity.badRequest().body(Map.of(
                    "error", "PROFANITY_DETECTED",
                    "message", ProfanityFilterService.MESSAGE_BLOCKED));
        }
        ShoutResponse created = shoutService.createShout(principal.getName(), request);
        return ResponseEntity.ok(withEpoch(created));
    }

    /**
     * Endpoint to fetch the local feed based on the user's current geographic coordinates.
     * Only shouts from the last 24 hours are returned.
     */
    @GetMapping("/nearby")
    public ResponseEntity<List<ShoutResponse>> getNearbyShouts(
            @RequestParam double latitude,
            @RequestParam double longitude) {
        LocalDateTime cutoff = LocalDateTime.now().minus(SHOUT_TTL);
        List<ShoutResponse> live = shoutService.getNearbyShouts(latitude, longitude).stream()
                .filter(s -> s.getCreatedAt() != null && s.getCreatedAt().isAfter(cutoff))
                .map(this::withEpoch)
                .toList();
        return ResponseEntity.ok(live);
    }

    /**
     * DELETE /api/shouts/{shoutId} — author only.
     * 204 deleted · 404 no such shout · 403 it belongs to someone else.
     */
    @DeleteMapping("/{shoutId}")
    public ResponseEntity<?> deleteShout(
            @AuthenticationPrincipal UUID currentUserId,
            @PathVariable UUID shoutId) {
        return switch (shoutDeletionService.deleteOwnShout(shoutId, currentUserId)) {
            case DELETED -> ResponseEntity.noContent().build();
            case NOT_FOUND -> ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("message", "Shout not found."));
            case FORBIDDEN -> ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("message", "You can only delete your own shouts."));
        };
    }

    /** Adds the absolute timestamp (createdAt itself has no zone). */
    private ShoutResponse withEpoch(ShoutResponse shout) {
        if (shout != null && shout.getCreatedAt() != null) {
            shout.setCreatedAtEpochMillis(
                    shout.getCreatedAt().atZone(ZoneId.systemDefault()).toInstant().toEpochMilli());
        }
        return shout;
    }
}
