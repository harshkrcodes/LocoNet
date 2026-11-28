package com.loconet.backend.service;

import com.loconet.backend.dto.NearbyUserResponse;
import com.loconet.backend.entity.UserIntent;
import com.loconet.backend.dto.NearbyUserProjection;
import com.loconet.backend.repository.UserRepository;
import com.loconet.backend.repository.BlockRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
public class LocationService {

    private final UserRepository userRepository;
    private final BlockRepository blockRepository;

    // 🔥 FIX: Inject BlockRepository here to get the block list before searching the map
    public LocationService(UserRepository userRepository, BlockRepository blockRepository) {
        this.userRepository = userRepository;
        this.blockRepository = blockRepository;
    }

    @Transactional
    public void updateUserLocation(UUID userId, double latitude, double longitude) {
        userRepository.updateUserLocation(userId, latitude, longitude);
    }

    @Transactional(readOnly = true)
    public List<NearbyUserResponse> findNearbyUsers(UUID currentUserId,
                                                    double latitude,
                                                    double longitude,
                                                    double radiusMeters) {

        // 1. Fetch IDs of users blocked by you OR who blocked you
        List<UUID> blockedIds = blockRepository.getExcludedUserIds(currentUserId);

        // If list is empty, pass null to avoid PostGIS query syntax errors with empty IN clauses
        if (blockedIds != null && blockedIds.isEmpty()) {
            blockedIds = null;
        }

        // 2. Pass blockedIds list to PostGIS so they are filtered at the database level!
        List<NearbyUserProjection> rows =
                userRepository.findNearbyUsers(latitude, longitude, radiusMeters, currentUserId, blockedIds);

        return rows.stream()
                .map(this::toResponse)
                .collect(Collectors.toList());
    }

    private NearbyUserResponse toResponse(NearbyUserProjection row) {
        return NearbyUserResponse.builder()
                .id(row.getId())
                .fullName(row.getFullName())
                .intent(row.getIntent() != null ? UserIntent.valueOf(row.getIntent()) : null)
                .userTier(row.getUserTier())
                .latitude(row.getLatitude())
                .longitude(row.getLongitude())
                .distanceInMeters(row.getDistanceInMeters())
                .build();
    }
}