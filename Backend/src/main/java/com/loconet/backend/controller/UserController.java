package com.loconet.backend.controller;

import com.loconet.backend.dto.CallLogRequest;
import com.loconet.backend.dto.ProfileUpdateRequest;
import com.loconet.backend.dto.UserDTO;
import com.loconet.backend.dto.UserRegistrationRequest;
import com.loconet.backend.dto.UserSummaryDTO;
import com.loconet.backend.dto.CallPermissionDTO;
import com.loconet.backend.service.UserService;
import com.loconet.backend.repository.ChatMessageRepository;
import com.loconet.backend.repository.CallHistoryRepository;

import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.net.URI;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/users")
public class UserController {

    private final UserService userService;
    private final ChatMessageRepository chatRepository;
    private final CallHistoryRepository callHistoryRepository;

    @Autowired
    public UserController(UserService userService,
                          ChatMessageRepository chatRepository,
                          CallHistoryRepository callHistoryRepository) {
        this.userService = userService;
        this.chatRepository = chatRepository;
        this.callHistoryRepository = callHistoryRepository;
    }

    @PostMapping("/register")
    public ResponseEntity<UserDTO> register(@Valid @RequestBody UserRegistrationRequest request) {
        UserDTO created = userService.registerUser(request);
        return ResponseEntity
                .created(URI.create("/api/users/" + created.getId()))
                .body(created);
    }

    @GetMapping("/{id}")
    public ResponseEntity<UserDTO> getById(@PathVariable UUID id) {
        return ResponseEntity.ok(userService.getUserById(id));
    }

    @GetMapping("/me")
    public ResponseEntity<UserDTO> getCurrentUser(Authentication authentication) {
        UUID userId = UUID.fromString(authentication.getPrincipal().toString());
        return ResponseEntity.ok(userService.getUserById(userId));
    }

    @PutMapping("/profile")
    public ResponseEntity<UserDTO> updateProfile(
            @RequestBody ProfileUpdateRequest request,
            Authentication authentication) {
        UUID userId = UUID.fromString(authentication.getPrincipal().toString());
        UserDTO updatedUser = userService.updateProfile(userId, request);
        return ResponseEntity.ok(updatedUser);
    }

    @PostMapping("/block/{targetId}")
    public ResponseEntity<String> blockUser(
            @PathVariable UUID targetId,
            Authentication authentication) {
        UUID userId = UUID.fromString(authentication.getPrincipal().toString());
        userService.blockUser(userId, targetId);
        return ResponseEntity.ok("User blocked successfully");
    }

    @DeleteMapping("/unblock/{targetId}")
    public ResponseEntity<String> unblockUser(
            @PathVariable UUID targetId,
            Authentication authentication) {
        UUID userId = UUID.fromString(authentication.getPrincipal().toString());
        userService.unblockUser(userId, targetId);
        return ResponseEntity.ok("User unblocked successfully");
    }

    @GetMapping("/blocked-list")
    public ResponseEntity<List<UserSummaryDTO>> getBlockedList(Authentication authentication) {
        UUID userId = UUID.fromString(authentication.getPrincipal().toString());
        return ResponseEntity.ok(userService.getBlockedUsers(userId));
    }

    @PostMapping("/calls/log")
    public ResponseEntity<CallPermissionDTO> logCall(
            @Valid @RequestBody CallLogRequest request,
            Authentication authentication) {
        UUID userId = UUID.fromString(authentication.getPrincipal().toString());
        userService.logCall(userId, request);
        return ResponseEntity
                .status(201)
                .body(buildPermissions(userId, request.getReceiverId()));
    }

    @GetMapping("/permissions/{targetId}")
    public ResponseEntity<CallPermissionDTO> getCallPermissions(
            @PathVariable UUID targetId,
            Authentication authentication) {
        UUID currentUserId = UUID.fromString(authentication.getPrincipal().toString());
        return ResponseEntity.ok(buildPermissions(currentUserId, targetId));
    }

    private CallPermissionDTO buildPermissions(UUID currentUserId, UUID targetId) {
        // Rule 1: Audio is enabled IF they have chat history
        boolean canAudioCall = chatRepository.hasChatHistory(currentUserId, targetId);

        // Rule 2: Video is enabled IF they have audio call history
        boolean canVideoCall = callHistoryRepository.hasAudioCallHistory(currentUserId, targetId);

        return CallPermissionDTO.builder()
                .canAudioCall(canAudioCall)
                .canVideoCall(canVideoCall)
                .build();
    }
}
