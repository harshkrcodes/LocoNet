package com.loconet.backend.repository;

import com.loconet.backend.entity.SosEvent;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

public interface SosEventRepository extends JpaRepository<SosEvent, UUID> {
    Optional<SosEvent> findTopBySenderIdOrderByCreatedAtDesc(UUID senderId);
    boolean existsBySenderIdAndStatusAndCreatedAtAfter(UUID senderId, String status, Instant after);
}