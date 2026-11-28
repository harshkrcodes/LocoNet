package com.loconet.backend.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.UUID;

@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class CallLogRequest {

    @NotNull
    private UUID receiverId;

    @NotBlank
    @Pattern(regexp = "(?i)AUDIO|VIDEO", message = "callType must be AUDIO or VIDEO")
    private String callType;
}
