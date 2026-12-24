package com.loconet.backend.repository;

import com.loconet.backend.entity.ChatMessage;
import com.loconet.backend.dto.InboxProjection;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.UUID;

public interface ChatMessageRepository extends JpaRepository<ChatMessage, UUID> {

    @Query("SELECT m FROM ChatMessage m " +
            "WHERE (m.senderId = :userAId AND m.receiverId = :userBId) " +
            "OR (m.senderId = :userBId AND m.receiverId = :userAId) " +
            "ORDER BY m.timestamp ASC")
    List<ChatMessage> findChatHistory(@Param("userAId") UUID userAId, @Param("userBId") UUID userBId);

    @Query("SELECT CASE WHEN COUNT(DISTINCT m.senderId) = 2 THEN true ELSE false END FROM ChatMessage m WHERE " +
            "((m.senderId = :user1 AND m.receiverId = :user2) OR " +
            "(m.senderId = :user2 AND m.receiverId = :user1))")
    boolean hasChatHistory(@Param("user1") UUID user1, @Param("user2") UUID user2);

    @Modifying
    @Query("UPDATE ChatMessage m SET m.status = com.loconet.backend.entity.MessageStatus.READ " +
            "WHERE m.senderId = :senderId AND m.receiverId = :receiverId " +
            "AND m.status <> com.loconet.backend.entity.MessageStatus.READ")
    int markMessagesAsRead(@Param("senderId") UUID senderId, @Param("receiverId") UUID receiverId);

    @Query(value = """
        SELECT 
            u.id AS userId,
            u.full_name AS fullName,
            m.content AS lastMessage,
            m.timestamp AS timestamp,
            COALESCE((
                SELECT COUNT(*)
                FROM chat_messages cm
                WHERE cm.sender_id = u.id
                  AND cm.receiver_id = :userId
                  AND cm.status <> 'READ'
            ), 0) AS unreadCount
        FROM users u
        JOIN (
            SELECT DISTINCT ON (partner_id) 
                partner_id, content, timestamp
            FROM (
                SELECT receiver_id AS partner_id, content, timestamp FROM chat_messages WHERE sender_id = :userId
                UNION ALL
                SELECT sender_id AS partner_id, content, timestamp FROM chat_messages WHERE receiver_id = :userId
            ) combined
            ORDER BY partner_id, timestamp DESC
        ) m ON u.id = m.partner_id
        ORDER BY m.timestamp DESC
    """, nativeQuery = true)
    List<InboxProjection> getUserInbox(@Param("userId") UUID userId);
}