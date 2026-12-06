package com.loconet.backend.repository;

import com.loconet.backend.entity.Block;
import com.loconet.backend.entity.User;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface BlockRepository extends JpaRepository<Block, UUID> {

    boolean existsByBlockerIdAndBlockedId(UUID blockerId, UUID blockedId);

    /** True when either user has blocked the other. */
    @Query("SELECT CASE WHEN COUNT(b) > 0 THEN true ELSE false END FROM Block b " +
            "WHERE (b.blocker.id = :userA AND b.blocked.id = :userB) " +
            "OR (b.blocker.id = :userB AND b.blocked.id = :userA)")
    boolean existsBlockBetween(@Param("userA") UUID userA, @Param("userB") UUID userB);

    @Query("SELECT b.blocked.id FROM Block b WHERE b.blocker.id = :userId " +
            "UNION " +
            "SELECT b.blocker.id FROM Block b WHERE b.blocked.id = :userId")
    List<UUID> getExcludedUserIds(@Param("userId") UUID userId);

    @Modifying
    @Query("DELETE FROM Block b WHERE b.blocker.id = :blockerId AND b.blocked.id = :blockedId")
    void unblockUser(@Param("blockerId") UUID blockerId, @Param("blockedId") UUID blockedId);

    // Users that :userId has blocked (one direction only)
    @Query("SELECT b.blocked FROM Block b WHERE b.blocker.id = :userId")
    List<User> findBlockedUsersByBlockerId(@Param("userId") UUID userId);
}
