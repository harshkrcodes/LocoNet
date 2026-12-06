package com.loconet.backend.dto;

import java.util.UUID;

/**
 * Sent to /user/queue/random.
 *   WAITING | MATCHED | PARTNER_LEFT | LEFT
 * MATCHED carries the strict WebRTC role: role = INITIATOR (creates and sends the OFFER) or
 * RECEIVER (waits for the OFFER, sends the ANSWER). {@code isInitiator} mirrors it for older clients.
 * A record keeps the JSON property names exactly as declared ("isInitiator", not "initiator").
 */
public record RandomMatchEvent(
        String event,
        UUID matchUserId,
        String matchName,
        Boolean isInitiator,
        String role,
        String matchId) {

    public static RandomMatchEvent waiting() {
        return new RandomMatchEvent("WAITING", null, null, null, null, null);
    }

    public static RandomMatchEvent matched(UUID matchUserId, String matchName, boolean initiator, String matchId) {
        return new RandomMatchEvent("MATCHED", matchUserId, matchName, initiator,
                initiator ? "INITIATOR" : "RECEIVER", matchId);
    }

    public static RandomMatchEvent partnerLeft() {
        return new RandomMatchEvent("PARTNER_LEFT", null, null, null, null, null);
    }

    public static RandomMatchEvent left() {
        return new RandomMatchEvent("LEFT", null, null, null, null, null);
    }
}
