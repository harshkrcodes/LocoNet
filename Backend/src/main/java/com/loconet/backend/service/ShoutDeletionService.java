package com.loconet.backend.service;

import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

/**
 * Author-only shout deletion, done directly through JPA so ShoutService stays untouched.
 * Assumes the Shout entity exposes attributes "id" (UUID) and "user" (the author) — "user" is
 * confirmed by User.shouts(mappedBy = "user").
 */
@Service
public class ShoutDeletionService {

    public enum Result { DELETED, NOT_FOUND, FORBIDDEN }

    @PersistenceContext
    private EntityManager em;

    @Transactional
    public Result deleteOwnShout(UUID shoutId, UUID currentUserId) {
        List<UUID> owners = em
                .createQuery("select s.user.id from Shout s where s.id = :id", UUID.class)
                .setParameter("id", shoutId)
                .getResultList();

        if (owners.isEmpty()) return Result.NOT_FOUND;
        if (!owners.get(0).equals(currentUserId)) return Result.FORBIDDEN;

        em.createQuery("delete from Shout s where s.id = :id")
                .setParameter("id", shoutId)
                .executeUpdate();
        return Result.DELETED;
    }
}
