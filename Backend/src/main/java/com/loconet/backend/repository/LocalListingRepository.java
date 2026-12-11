package com.loconet.backend.repository;

import com.loconet.backend.entity.LocalListing;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.UUID;

public interface LocalListingRepository extends JpaRepository<LocalListing, UUID> {

    @Query(value = """
            SELECT l.* FROM local_listings l
            WHERE ST_DWithin(
                l.location,
                ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography,
                :radiusMeters
            )
            ORDER BY l.created_at DESC
            """, nativeQuery = true)
    List<LocalListing> findNearby(
            @Param("lat") double lat,
            @Param("lon") double lon,
            @Param("radiusMeters") double radiusMeters
    );
}