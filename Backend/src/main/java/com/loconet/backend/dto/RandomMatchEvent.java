package com.loconet.backend.dto;

import com.fasterxml.jackson.annotation.JsonProperty;

import java.util.UUID;

/**
 * Pushed to /user/queue/random.
 *
 *   event = WAITING      -> queued, nobody to pair with yet
 *   event = MATCHED      -> { matchUserId, matchName, isInitiator } — start WebRTC via /app/webrtc.signal
 *   event = PARTNER_LEFT -> your partner pressed Next/Stop or disconnected
 *   event = LEFT         -> confirmation of /app/random.leave
 *
 * The initiator (isInitiator = true) is the one who sends the WebRTC OFFER.
 */
public class RandomMatchEvent {

    private final String event;
    private final UUID matchUserId;
    private final String matchName;

    @JsonProperty("isInitiator")
    private final boolean initiator;

    private RandomMatchEvent(String event, UUID matchUserId, String matchName, boolean initiator) {
        this.event = event;
        this.matchUserId = matchUserId;
        this.matchName = matchName;
        this.initiator = initiator;
    }

    public static RandomMatchEvent waiting() {
        return new RandomMatchEvent("WAITING", null, null, false);
    }

    public static RandomMatchEvent left() {
        return new RandomMatchEvent("LEFT", null, null, false);
    }

    public static RandomMatchEvent partnerLeft() {
        return new RandomMatchEvent("PARTNER_LEFT", null, null, false);
    }

    public static RandomMatchEvent matched(UUID matchUserId, String matchName, boolean initiator) {
        return new RandomMatchEvent("MATCHED", matchUserId, matchName, initiator);
    }

    public String getEvent() { return event; }

    public UUID getMatchUserId() { return matchUserId; }

    public String getMatchName() { return matchName; }

    @JsonProperty("isInitiator")
    public boolean isInitiator() { return initiator; }
}
