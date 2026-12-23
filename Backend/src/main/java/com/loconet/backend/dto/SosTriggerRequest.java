package com.loconet.backend.dto;

import jakarta.validation.constraints.*;

public record SosTriggerRequest(
        @NotNull @DecimalMin("-90.0") @DecimalMax("90.0") Double latitude,
        @NotNull @DecimalMin("-180.0") @DecimalMax("180.0") Double longitude,
        @NotBlank @Pattern(regexp = "MEDICAL|PREGNANCY|SAFETY") String category,
        @Size(max = 280) String note,
        @Positive @Max(10000) Double radiusMeters
) {}