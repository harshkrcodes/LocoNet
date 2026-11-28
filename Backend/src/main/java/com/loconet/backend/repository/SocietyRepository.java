package com.loconet.backend.repository;

import com.loconet.backend.entity.Society;
import org.locationtech.jts.geom.Point;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface SocietyRepository extends JpaRepository<Society, UUID> {

    @Query(value = "SELECT * FROM societies s " +
            "WHERE s.boundary IS NOT NULL AND ST_Covers(s.boundary, :point) " +
            "LIMIT 1", nativeQuery = true)
    Optional<Society> findSocietyContainingPoint(@Param("point") Point point);

    Optional<Society> findTopByOrderByCreatedAtAsc();

    @Query(value = "SELECT * FROM societies s " +
            "WHERE ST_DWithin(s.center_point, :point, :radiusMeters) " +
            "ORDER BY ST_Distance(s.center_point, :point) ASC " +
            "LIMIT 50", nativeQuery = true)
    List<Society> findNearby(@Param("point") Point point,
                             @Param("radiusMeters") double radiusMeters);
}
