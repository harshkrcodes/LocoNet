package com.loconet.backend.dto;

import com.loconet.backend.entity.UserIntent;
import jakarta.validation.constraints.Size;
import lombok.Data;
import java.util.List;

@Data
public class ProfileUpdateRequest {
    private String organization;
    private UserIntent intent;
    private List<String> interests;

    /** Short public bio (max 300 chars). null = leave unchanged, "" = clear it. */
    @Size(max = 300, message = "Bio must be at most 300 characters")
    private String bio;
}
