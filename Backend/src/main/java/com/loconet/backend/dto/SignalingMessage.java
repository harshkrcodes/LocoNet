package com.loconet.backend.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import java.util.UUID;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SignalingMessage {
    private UUID senderId;
    private UUID receiverId;
    private String type; // Expected values: "OFFER", "ANSWER", "ICE"
    private String data; // The actual SDP payload or ICE candidate JSON string
}