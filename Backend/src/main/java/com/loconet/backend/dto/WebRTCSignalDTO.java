package com.loconet.backend.dto;

import jakarta.validation.constraints.NotNull;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.UUID;

@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class WebRTCSignalDTO {

    @NotNull
    private SignalType type;

    // Ignored on input; overwritten from the authenticated STOMP principal.
    private UUID senderId;

    @NotNull
    private UUID receiverId;

    private String sdp;       // OFFER / ANSWER
    private String candidate; // ICE (JSON string)
    private String data;      // legacy generic payload (old SignalingMessage.data)
}
