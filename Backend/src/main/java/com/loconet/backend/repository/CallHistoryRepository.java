package com.loconet.backend.repository;

import com.loconet.backend.entity.CallHistory;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.UUID;

@Repository
public interface CallHistoryRepository extends JpaRepository<CallHistory, UUID> {

    // Check if ANY audio call exists between user1 and user2 (either direction)
    @Query("SELECT COUNT(c) > 0 FROM CallHistory c WHERE c.callType = 'AUDIO' AND " +
            "((c.caller.id = :user1 AND c.receiver.id = :user2) OR " +
            "(c.caller.id = :user2 AND c.receiver.id = :user1))")
    boolean hasAudioCallHistory(@Param("user1") UUID user1, @Param("user2") UUID user2);
}
