package com.loconet.backend.service;

import com.loconet.backend.dto.SocietyMessageDTO;
import com.loconet.backend.dto.SocietyRoomDTO;
import com.loconet.backend.dto.SocietyRoomRequest;
import com.loconet.backend.entity.Society;
import com.loconet.backend.entity.SocietyMessage;
import com.loconet.backend.entity.User;
import com.loconet.backend.entity.UserSociety;
import com.loconet.backend.exception.ResourceNotFoundException;
import com.loconet.backend.repository.SocietyMessageRepository;
import com.loconet.backend.repository.SocietyRepository;
import com.loconet.backend.repository.UserRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import lombok.extern.slf4j.Slf4j;
import org.locationtech.jts.geom.Coordinate;
import org.locationtech.jts.geom.GeometryFactory;
import org.locationtech.jts.geom.Point;
import org.locationtech.jts.geom.PrecisionModel;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

@Service
@Slf4j
public class SocietyRoomService {

    private static final int SRID_WGS84 = 4326;
    private static final GeometryFactory GEOMETRY_FACTORY =
            new GeometryFactory(new PrecisionModel(), SRID_WGS84);

    public static final double JOIN_RADIUS_METERS = 1000.0;
    public static final double DEFAULT_SEARCH_RADIUS_METERS = 2000.0;
    public static final double MAX_SEARCH_RADIUS_METERS = 20000.0;

    @PersistenceContext
    private EntityManager em;

    private final SocietyRepository societyRepository;
    private final SocietyMessageRepository societyMessageRepository;
    private final UserRepository userRepository;
    private final SocietyMembershipService membershipService;

    public SocietyRoomService(SocietyRepository societyRepository,
                              SocietyMessageRepository societyMessageRepository,
                              UserRepository userRepository,
                              SocietyMembershipService membershipService) {
        this.societyRepository = societyRepository;
        this.societyMessageRepository = societyMessageRepository;
        this.userRepository = userRepository;
        this.membershipService = membershipService;
    }

    @Transactional
    public SocietyRoomDTO createRoom(UUID userId, SocietyRoomRequest request) {
        if (request.getName() == null || request.getName().isBlank()) {
            throw new IllegalArgumentException("Room name is required.");
        }

        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found: " + userId));

        Point center = toPoint(request.getLatitude(), request.getLongitude());
        String address = (request.getAddress() == null || request.getAddress().isBlank())
                ? "Geo room @ " + request.getLatitude() + "," + request.getLongitude()
                : request.getAddress().trim();

        Society society = societyRepository.save(Society.builder()
                .name(request.getName().trim())
                .address(address)
                .centerPoint(center)
                .createdBy(userId)
                .build());

        grantVerifiedMembership(user, society);
        log.info("User {} created geo room {}", userId, society.getId());

        return toDto(society, 0.0, true);
    }

    @Transactional(readOnly = true)
    public List<SocietyRoomDTO> findNearby(UUID userId, double lat, double lng, Double radiusMeters) {
        double radius = radiusMeters == null ? DEFAULT_SEARCH_RADIUS_METERS
                : Math.min(Math.max(radiusMeters, 1.0), MAX_SEARCH_RADIUS_METERS);

        Point origin = toPoint(lat, lng);
        Set<UUID> joined = new HashSet<>(em.createQuery(
                        "SELECT us.society.id FROM UserSociety us " +
                                "WHERE us.user.id = :u AND us.verificationStatus = :v", UUID.class)
                .setParameter("u", userId)
                .setParameter("v", SocietyMembershipService.VERIFIED_STATUS)
                .getResultList());

        return societyRepository.findNearby(origin, radius).stream()
                .map(s -> toDto(s, distanceMeters(origin, s.getCenterPoint()), joined.contains(s.getId())))
                .toList();
    }

    @Transactional
    public SocietyRoomDTO joinRoom(UUID userId, UUID societyId, double lat, double lng) {
        Society society = findSociety(societyId);
        Point userPoint = toPoint(lat, lng);

        boolean insideBoundary = society.getBoundary() != null && society.getBoundary().covers(userPoint);
        double distance = distanceMeters(userPoint, society.getCenterPoint());
        if (!insideBoundary && distance > JOIN_RADIUS_METERS) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                    "You must be within " + (int) JOIN_RADIUS_METERS + "m of this room to join.");
        }

        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found: " + userId));
        grantVerifiedMembership(user, society);

        return toDto(society, distance, true);
    }

    @Transactional
    public void leaveRoom(UUID userId, UUID societyId) {
        findSociety(societyId);
        em.createQuery("DELETE FROM UserSociety us WHERE us.user.id = :u AND us.society.id = :s")
                .setParameter("u", userId)
                .setParameter("s", societyId)
                .executeUpdate();
        log.info("User {} left room {}", userId, societyId);
    }

    @Transactional
    public void deleteRoom(UUID userId, UUID societyId) {
        Society society = findSociety(societyId);
        membershipService.requireVerifiedMember(userId, societyId);
        if (society.getCreatedBy() == null || !society.getCreatedBy().equals(userId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only the room creator can delete this room.");
        }
        em.createQuery("DELETE FROM SocietyMessage m WHERE m.societyId = :s")
                .setParameter("s", societyId)
                .executeUpdate();
        em.createQuery("DELETE FROM UserSociety us WHERE us.society.id = :s")
                .setParameter("s", societyId)
                .executeUpdate();
        societyRepository.delete(society);
        log.info("User {} deleted room {}", userId, societyId);
    }

    @Transactional(readOnly = true)
    public List<SocietyMessageDTO> getMessages(UUID userId, UUID societyId) {
        findSociety(societyId);
        membershipService.requireVerifiedMember(userId, societyId);
        return societyMessageRepository.findBySocietyIdOrderByTimestampAsc(societyId).stream()
                .map(this::toMessageDto)
                .toList();
    }

    @Transactional
    public SocietyMessageDTO sendMessage(UUID senderId, UUID societyId, String content) {
        if (societyId == null) {
            throw new IllegalArgumentException("societyId is required.");
        }
        if (content == null || content.isBlank()) {
            throw new IllegalArgumentException("Message content cannot be blank.");
        }
        membershipService.requireVerifiedMember(senderId, societyId);

        SocietyMessage saved = societyMessageRepository.save(SocietyMessage.builder()
                .societyId(societyId)
                .senderId(senderId)
                .content(content.trim())
                .build());
        return toMessageDto(saved);
    }

    /** Author-only delete. A message that belongs to another room is reported as "not found". */
    @Transactional
    public void deleteOwnMessage(UUID userId, UUID societyId, UUID messageId) {
        SocietyMessage message = societyMessageRepository.findById(messageId)
                .orElseThrow(() -> new ResourceNotFoundException("Message not found."));
        if (!societyId.equals(message.getSocietyId())) {
            throw new ResourceNotFoundException("Message not found.");
        }
        if (!userId.equals(message.getSenderId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You can only delete your own messages.");
        }
        societyMessageRepository.delete(message);
    }

    private Society findSociety(UUID societyId) {
        return societyRepository.findById(societyId)
                .orElseThrow(() -> new ResourceNotFoundException("Society not found: " + societyId));
    }

    private void grantVerifiedMembership(User user, Society society) {
        List<UserSociety> existing = em.createQuery(
                        "SELECT us FROM UserSociety us WHERE us.user.id = :u AND us.society.id = :s",
                        UserSociety.class)
                .setParameter("u", user.getId())
                .setParameter("s", society.getId())
                .getResultList();

        if (existing.isEmpty()) {
            em.persist(UserSociety.builder()
                    .user(user)
                    .society(society)
                    .documentUrl("GEO_VERIFIED")
                    .verificationStatus(SocietyMembershipService.VERIFIED_STATUS)
                    .build());
        } else {
            em.createQuery("UPDATE UserSociety us SET us.verificationStatus = :v " +
                            "WHERE us.user.id = :u AND us.society.id = :s")
                    .setParameter("v", SocietyMembershipService.VERIFIED_STATUS)
                    .setParameter("u", user.getId())
                    .setParameter("s", society.getId())
                    .executeUpdate();
        }
    }

    private SocietyRoomDTO toDto(Society s, double distance, boolean joined) {
        return SocietyRoomDTO.builder()
                .id(s.getId())
                .name(s.getName())
                .address(s.getAddress())
                .latitude(s.getCenterPoint().getY())
                .longitude(s.getCenterPoint().getX())
                .distanceMeters(Math.round(distance * 10.0) / 10.0)
                .joined(joined)
                .createdBy(s.getCreatedBy())
                .build();
    }

    private SocietyMessageDTO toMessageDto(SocietyMessage m) {
        return SocietyMessageDTO.builder()
                .id(m.getId())
                .societyId(m.getSocietyId())
                .senderId(m.getSenderId())
                .content(m.getContent())
                .timestamp(m.getTimestamp())
                .build();
    }

    private Point toPoint(double lat, double lng) {
        Point p = GEOMETRY_FACTORY.createPoint(new Coordinate(lng, lat));
        p.setSRID(SRID_WGS84);
        return p;
    }

    private double distanceMeters(Point a, Point b) {
        final double r = 6371000.0;
        double dLat = Math.toRadians(b.getY() - a.getY());
        double dLng = Math.toRadians(b.getX() - a.getX());
        double h = Math.sin(dLat / 2) * Math.sin(dLat / 2)
                + Math.cos(Math.toRadians(a.getY())) * Math.cos(Math.toRadians(b.getY()))
                * Math.sin(dLng / 2) * Math.sin(dLng / 2);
        return 2 * r * Math.asin(Math.min(1.0, Math.sqrt(h)));
    }
}