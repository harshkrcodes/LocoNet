package com.loconet.backend.controller;

import com.loconet.backend.dto.CallLogRequest;
import com.loconet.backend.dto.ProfileUpdateRequest;
import com.loconet.backend.dto.UserDTO;
import com.loconet.backend.dto.UserRegistrationRequest;
import com.loconet.backend.dto.UserSummaryDTO;
import com.loconet.backend.dto.CallPermissionDTO;
import com.loconet.backend.service.ProfanityFilterService;
import com.loconet.backend.service.UserBioService;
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
    private final UserBioService userBioService;
    private final ChatMessageRepository chatRepository;
    private final CallHistoryRepository callHistoryRepository;
    private final ProfanityFilterService profanityFilter;

    @Autowired
    public UserController(UserService userService,
                          UserBioService userBioService,
                          ChatMessageRepository chatRepository,
                          CallHistoryRepository callHistoryRepository,
                          ProfanityFilterService profanityFilter) {
        this.userService = userService;
        this.userBioService = userBioService;
        this.chatRepository = chatRepository;
        this.callHistoryRepository = callHistoryRepository;
        this.profanityFilter = profanityFilter;
    }

    @PostMapping("/register")
    public ResponseEntity<UserDTO> register(@Valid @RequestBody UserRegistrationRequest request) {
        UserDTO created = userService.registerUser(request);
        return ResponseEntity
                .created(URI.create("/api/users/" + created.getId()))
                .body(created);
    }

    /**
     * Profile lookup by id. Email and phone number are private: they are only returned when the caller
     * is looking at their OWN profile, so strangers (e.g. random-match partners) can't read them.
     */
    @GetMapping("/{id}")
    public ResponseEntity<UserDTO> getById(@PathVariable UUID id, Authentication authentication) {
        UUID currentUserId = UUID.fromString(authentication.getPrincipal().toString());
        UserDTO dto = withBio(userService.getUserById(id), id);
        if (dto != null && !id.equals(currentUserId)) {
            dto.setEmail(null);
            dto.setPhoneNumber(null);
        }
        return ResponseEntity.ok(dto);
    }

    @GetMapping("/me")
    public ResponseEntity<UserDTO> getCurrentUser(Authentication authentication) {
        UUID userId = UUID.fromString(authentication.getPrincipal().toString());
        return ResponseEntity.ok(withBio(userService.getUserById(userId), userId));
    }

    @PutMapping("/profile")
    public ResponseEntity<UserDTO> updateProfile(
            @Valid @RequestBody ProfileUpdateRequest request,
            Authentication authentication) {
        UUID userId = UUID.fromString(authentication.getPrincipal().toString());
        // Checked before anything is saved so a rejected bio can't leave a half-applied update.
        profanityFilter.assertClean(request.getBio(), "Bio");
        UserDTO updatedUser = userService.updateProfile(userId, request);

        // bio: null = unchanged, "" = clear, otherwise sanitized + stored (max 300 chars)
        if (request.getBio() != null) {
            userBioService.updateBio(userId, request.getBio());
        }
        return ResponseEntity.ok(withBio(updatedUser, userId));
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

    /** Fills in bio on whatever UserDTO UserService produced. */
    private UserDTO withBio(UserDTO dto, UUID userId) {
        if (dto != null) {
            dto.setBio(userBioService.getBio(userId));
        }
        return dto;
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
