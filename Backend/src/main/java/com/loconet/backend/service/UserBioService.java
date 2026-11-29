package com.loconet.backend.service;

import com.loconet.backend.entity.User;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

/**
 * Reads/writes User.bio directly through JPA so the bio feature works without
 * touching UserService. (Fold this into UserService.updateProfile()/toDTO() later if you like.)
 */
@Service
public class UserBioService {

    public static final int MAX_BIO_LENGTH = 300;

    @PersistenceContext
    private EntityManager em;

    @Transactional(readOnly = true)
    public String getBio(UUID userId) {
        User user = em.find(User.class, userId);
        return user == null ? null : user.getBio();
    }

    /** @return the stored bio (null when cleared). */
    @Transactional
    public String updateBio(UUID userId, String rawBio) {
        String bio = sanitize(rawBio);
        User user = em.find(User.class, userId);
        if (user == null) {
            throw new IllegalArgumentException("User not found.");
        }
        user.setBio(bio);
        return bio;
    }

    static String sanitize(String raw) {
        if (raw == null) return null;
        String cleaned = raw.replaceAll("[\\p{Cntrl}&&[^\\n\\t]]", "").trim();
        if (cleaned.length() > MAX_BIO_LENGTH) {
            throw new IllegalArgumentException("Bio must be at most " + MAX_BIO_LENGTH + " characters.");
        }
        return cleaned.isEmpty() ? null : cleaned;
    }
}
