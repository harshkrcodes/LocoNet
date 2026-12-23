package com.loconet.backend.controller;

import com.loconet.backend.service.S3MediaService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/media")
@RequiredArgsConstructor
public class MediaController {

    private final S3MediaService s3MediaService;

    @PostMapping("/presign-upload")
    public Map<String, String> presignUpload(
            @RequestParam(defaultValue = "listings") String folder,
            @RequestParam String contentType,
            Authentication authentication) {
        UUID userId = UUID.fromString(authentication.getPrincipal().toString());
        return s3MediaService.createUploadUrl(userId, folder, contentType);
    }

    @GetMapping("/presign-view")
    public Map<String, String> presignView(@RequestParam String key) {
        return Map.of("viewUrl", s3MediaService.createViewUrl(key));
    }
}