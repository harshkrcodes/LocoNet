package com.loconet.backend.repository;

import com.loconet.backend.entity.ConversationState;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface ConversationStateRepository extends JpaRepository<ConversationState, UUID> {

    Optional<ConversationState> findByUserIdAndOtherUserId(UUID userId, UUID otherUserId);

    List<ConversationState> findByUserIdAndHiddenTrue(UUID userId);

    /** A new message in either direction brings the conversation back into both inboxes. */
    @Modifying
    @Query("UPDATE ConversationState c SET c.hidden = false " +
            "WHERE (c.userId = :userA AND c.otherUserId = :userB) " +
            "OR (c.userId = :userB AND c.otherUserId = :userA)")
    int unhideBetween(@Param("userA") UUID userA, @Param("userB") UUID userB);
}
