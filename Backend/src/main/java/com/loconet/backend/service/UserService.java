package com.loconet.backend.service;

import com.loconet.backend.dto.CallLogRequest;
import com.loconet.backend.dto.ProfileUpdateRequest;
import com.loconet.backend.dto.UserDTO;
import com.loconet.backend.dto.UserRegistrationRequest;
import com.loconet.backend.dto.UserSummaryDTO;
import com.loconet.backend.exception.DuplicateResourceException;
import com.loconet.backend.exception.ResourceNotFoundException;
import com.loconet.backend.entity.CallHistory;
import com.loconet.backend.entity.User;
import com.loconet.backend.entity.Block;
import com.loconet.backend.repository.CallHistoryRepository;
import com.loconet.backend.repository.UserRepository;
import com.loconet.backend.repository.BlockRepository;
import com.loconet.backend.event.UserBlockedEvent;

import lombok.extern.slf4j.Slf4j;
import org.locationtech.jts.geom.Coordinate;
import org.locationtech.jts.geom.GeometryFactory;
import org.locationtech.jts.geom.Point;
import org.locationtech.jts.geom.PrecisionModel;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

@Service
@Slf4j
public class UserService {

    private static final int SRID_WGS84 = 4326;
    private static final GeometryFactory GEOMETRY_FACTORY =
            new GeometryFactory(new PrecisionModel(), SRID_WGS84);

    private final UserRepository userRepository;
    private final BlockRepository blockRepository;
    private final CallHistoryRepository callHistoryRepository;
    private final PasswordEncoder passwordEncoder;
    private final ProfanityFilterService profanityFilter;
    private final ApplicationEventPublisher eventPublisher;

    @Autowired
    public UserService(UserRepository userRepository,
                       BlockRepository blockRepository,
                       CallHistoryRepository callHistoryRepository,
                       PasswordEncoder passwordEncoder,
                       ProfanityFilterService profanityFilter,
                       ApplicationEventPublisher eventPublisher) {
        this.userRepository = userRepository;
        this.blockRepository = blockRepository;
        this.callHistoryRepository = callHistoryRepository;
        this.passwordEncoder = passwordEncoder;
        this.profanityFilter = profanityFilter;
        this.eventPublisher = eventPublisher;
    }

    @Transactional
    public UserDTO registerUser(UserRegistrationRequest request) {
        if (!profanityFilter.isValidUsername(request.getFullName())) {
            throw new IllegalArgumentException("Full name contains inappropriate language or invalid length.");
        }
        profanityFilter.assertClean(request.getFullName(), "Full name");
        profanityFilter.assertEmailClean(request.getEmail());
        profanityFilter.assertClean(request.getOrganization(), "Organization");
        if (request.getInterests() != null) {
            for (String interest : request.getInterests()) {
                profanityFilter.assertClean(interest, "Interests");
            }
        }

        if (userRepository.existsByEmail(request.getEmail())) {
            throw new DuplicateResourceException("An account with email " + request.getEmail() + " already exists");
        }

        User user = User.builder()
                .fullName(request.getFullName())
                .email(request.getEmail())
                .passwordHash(passwordEncoder.encode(request.getPassword()))
                .phoneNumber(request.getPhoneNumber())
                .hometown(request.getHometown())
                .state(request.getState())
                .organization(request.getOrganization())
                .intent(request.getIntent())
                .interests(request.getInterests())
                .homeLocation(toPoint(request.getLatitude(), request.getLongitude()))
                .build();

        User savedUser = userRepository.save(user);
        log.info("Naya user ban gaya successfully: {}", savedUser.getEmail());

        return toDto(savedUser);
    }

    @Transactional(readOnly = true)
    public UserDTO getUserById(UUID id) {
        User user = userRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("User not found: " + id));
        return toDto(user);
    }

    @Transactional
    public UserDTO updateProfile(UUID userId, ProfileUpdateRequest request) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found: " + userId));

        profanityFilter.assertClean(request.getOrganization(), "Organization");
        if (request.getInterests() != null) {
            for (String interest : request.getInterests()) {
                profanityFilter.assertClean(interest, "Interests");
            }
        }

        if (request.getOrganization() != null) {
            user.setOrganization(request.getOrganization());
        }

        if (request.getIntent() != null) {
            user.setIntent(request.getIntent());
        }

        if (request.getInterests() != null) {
            user.setInterests(request.getInterests());
        }

        User updatedUser = userRepository.save(user);
        return toDto(updatedUser);
    }

    @Transactional
    public void blockUser(UUID blockerId, UUID targetId) {
        if (blockerId.equals(targetId)) {
            throw new IllegalArgumentException("You cannot block yourself.");
        }

        if (!blockRepository.existsByBlockerIdAndBlockedId(blockerId, targetId)) {
            User blocker = userRepository.findById(blockerId)
                    .orElseThrow(() -> new ResourceNotFoundException("Blocker not found"));
            User target = userRepository.findById(targetId)
                    .orElseThrow(() -> new ResourceNotFoundException("Target user not found"));

            Block block = Block.builder()
                    .blocker(blocker)
                    .blocked(target)
                    .build();

            blockRepository.save(block);
            log.info("User {} blocked User {}", blockerId, targetId);
        }
        // Ends an active random-match pair / call between the two users (listeners run synchronously).
        eventPublisher.publishEvent(new UserBlockedEvent(blockerId, targetId));
    }

    @Transactional
    public void unblockUser(UUID blockerId, UUID targetId) {
        if (blockRepository.existsByBlockerIdAndBlockedId(blockerId, targetId)) {
            blockRepository.unblockUser(blockerId, targetId);
            log.info("User {} UNBLOCKED User {}", blockerId, targetId);
        }
    }

    @Transactional(readOnly = true)
    public List<UserSummaryDTO> getBlockedUsers(UUID blockerId) {
        return blockRepository.findBlockedUsersByBlockerId(blockerId).stream()
                .map(this::toSummaryDto)
                .toList();
    }

    @Transactional
    public void logCall(UUID callerId, CallLogRequest request) {
        UUID receiverId = request.getReceiverId();
        if (callerId.equals(receiverId)) {
            throw new IllegalArgumentException("You cannot log a call with yourself.");
        }

        User caller = userRepository.findById(callerId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found: " + callerId));
        User receiver = userRepository.findById(receiverId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found: " + receiverId));

        CallHistory history = CallHistory.builder()
                .caller(caller)
                .receiver(receiver)
                .callType(request.getCallType().toUpperCase())
                .build();

        callHistoryRepository.save(history);
        log.info("Call logged: {} {} -> {}", history.getCallType(), callerId, receiverId);
    }

    private Point toPoint(Double latitude, Double longitude) {
        if (latitude == null || longitude == null) {
            return null;
        }
        Point point = GEOMETRY_FACTORY.createPoint(new Coordinate(longitude, latitude));
        point.setSRID(SRID_WGS84);
        return point;
    }

    private UserSummaryDTO toSummaryDto(User user) {
        return UserSummaryDTO.builder()
                .id(user.getId())
                .fullName(user.getFullName())
                .userTier(user.getUserTier())
                .intent(user.getIntent())
                .build();
    }

    private UserDTO toDto(User user) {
        Double lat = user.getHomeLocation() != null ? user.getHomeLocation().getY() : null;
        Double lng = user.getHomeLocation() != null ? user.getHomeLocation().getX() : null;

        return UserDTO.builder()
                .id(user.getId())
                .fullName(user.getFullName())
                .email(user.getEmail())
                .phoneNumber(user.getPhoneNumber())
                .hometown(user.getHometown())
                .state(user.getState())
                .organization(user.getOrganization())
                .intent(user.getIntent())
                .interests(user.getInterests())
                .userTier(user.getUserTier())
                .latitude(lat)
                .longitude(lng)
                .createdAt(user.getCreatedAt())
                .build();
    }
}