package com.loconet.backend.repository;

import com.loconet.backend.dto.NearbyUserProjection;
import com.loconet.backend.entity.User;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface UserRepository extends JpaRepository<User, UUID> {

    Optional<User> findByPhoneNumber(String phoneNumber);

    Optional<User> findByEmail(String email);

    boolean existsByEmail(String email);

    boolean existsByPhoneNumber(String phoneNumber);

    @Modifying
    @Query(value = "UPDATE users SET home_location = ST_SetSRID(ST_MakePoint(:lon, :lat), 4326), updated_at = CURRENT_TIMESTAMP WHERE id = :userId", nativeQuery = true)
    void updateUserLocation(@Param("userId") UUID userId, @Param("lat") double lat, @Param("lon") double lon);

    @Query(value = """
        SELECT
            u.id AS id,
            u.full_name AS fullName,
            u.bio AS bio,
            u.intent::text AS intent,
            u.user_tier AS userTier,
            ST_Y(u.home_location::geometry) AS latitude,
            ST_X(u.home_location::geometry) AS longitude,
            ST_Distance(
                u.home_location::geography,
                ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography
            ) AS distanceInMeters
        FROM users u
        WHERE u.id <> :excludeUserId
          AND u.home_location IS NOT NULL
          AND u.updated_at >= NOW() - INTERVAL '30 minutes'
          AND (CAST(:blockedIds AS uuid[]) IS NULL OR u.id <> ALL(CAST(:blockedIds AS uuid[])))
          AND ST_DWithin(
                u.home_location::geography,
                ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography,
                :radiusMeters
          )
        ORDER BY distanceInMeters ASC
    """, nativeQuery = true)
    List<NearbyUserProjection> findNearbyUsers(
            @Param("lat") double lat,
            @Param("lon") double lon,
            @Param("radiusMeters") double radiusMeters,
            @Param("excludeUserId") UUID excludeUserId,
            @Param("blockedIds") UUID[] blockedIds
    );

    @Query(value = """
        SELECT
            u.id AS id,
            u.full_name AS fullName,
            u.bio AS bio,
            u.intent::text AS intent,
            u.user_tier AS userTier,
            ST_Y(u.home_location::geometry) AS latitude,
            ST_X(u.home_location::geometry) AS longitude,
            ST_Distance(
                u.home_location::geography,
                ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography
            ) AS distanceInMeters
        FROM users u
        WHERE u.id <> :excludeUserId
          AND u.home_location IS NOT NULL
          AND u.updated_at >= NOW() - INTERVAL '30 minutes'
          AND (CAST(:blockedIds AS uuid[]) IS NULL OR u.id <> ALL(CAST(:blockedIds AS uuid[])))
          AND ST_DWithin(
                u.home_location::geography,
                ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography,
                :radiusMeters
          )
        ORDER BY distanceInMeters ASC
        LIMIT :limit OFFSET :offset
    """, nativeQuery = true)
    List<NearbyUserProjection> findNearbyUsersPaged(
            @Param("lat") double lat,
            @Param("lon") double lon,
            @Param("radiusMeters") double radiusMeters,
            @Param("excludeUserId") UUID excludeUserId,
            @Param("blockedIds") UUID[] blockedIds,
            @Param("limit") int limit,
            @Param("offset") int offset
    );

    @Query(value = """
        SELECT u.id
        FROM users u
        WHERE u.id <> :senderId
          AND COALESCE(u.current_location, u.home_location) IS NOT NULL
          AND COALESCE(u.location_updated_at, u.updated_at) >= NOW() - INTERVAL '24 hours'
          AND ST_DWithin(
                COALESCE(u.current_location, u.home_location)::geography,
                ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography,
                :radiusMeters
          )
    """, nativeQuery = true)
    List<UUID> findActiveUserIdsWithinRadius(
            @Param("lat") double lat,
            @Param("lon") double lon,
            @Param("radiusMeters") double radiusMeters,
            @Param("senderId") UUID senderId
    );
}