package com.loconet.backend.dto;

import lombok.Builder;
import lombok.Data;

@Data
@Builder
public class CallPermissionDTO {
    private boolean canAudioCall;
    private boolean canVideoCall;
}