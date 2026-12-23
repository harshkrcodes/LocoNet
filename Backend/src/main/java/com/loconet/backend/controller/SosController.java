package com.loconet.backend.controller;

import com.loconet.backend.dto.SosAlertDTO;
import com.loconet.backend.dto.SosTriggerRequest;
import com.loconet.backend.service.SosService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

@RestController
@RequestMapping("/api/sos")
@RequiredArgsConstructor
public class SosController {

    private final SosService sosService;

    @PostMapping("/trigger")
    public ResponseEntity<SosAlertDTO> trigger(
            @Valid @RequestBody SosTriggerRequest request,
            Authentication authentication) {
        UUID userId = UUID.fromString(authentication.getPrincipal().toString());
        return ResponseEntity.status(HttpStatus.CREATED).body(sosService.triggerSos(userId, request));
    }

    @PostMapping("/{id}/resolve")
    public ResponseEntity<SosAlertDTO> resolve(
            @PathVariable UUID id,
            Authentication authentication) {
        UUID userId = UUID.fromString(authentication.getPrincipal().toString());
        return ResponseEntity.ok(sosService.resolveSos(id, userId));
    }
}