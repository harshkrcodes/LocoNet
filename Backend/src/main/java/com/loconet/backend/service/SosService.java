package com.loconet.backend.service;

import com.loconet.backend.dto.SosAlertDTO;
import com.loconet.backend.dto.SosTriggerRequest;
import com.loconet.backend.entity.SosEvent;
import com.loconet.backend.entity.User;
import com.loconet.backend.repository.SosEventRepository;
import com.loconet.backend.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.locationtech.jts.geom.Coordinate;
import org.locationtech.jts.geom.GeometryFactory;
import org.locationtech.jts.geom.Point;
import org.locationtech.jts.geom.PrecisionModel;
import org.springframework.http.HttpStatus;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class SosService {

    private static final Duration COOLDOWN = Duration.ofMinutes(10);
    private static final GeometryFactory GF = new GeometryFactory(new PrecisionModel(), 4326);

    private final SosEventRepository sosEventRepository;
    private final UserRepository userRepository;
    private final SimpMessagingTemplate messagingTemplate;

    @Transactional
    public SosAlertDTO triggerSos(UUID senderId, SosTriggerRequest req) {
        Instant cutoff = Instant.now().minus(COOLDOWN);
        if (sosEventRepository.existsBySenderIdAndStatusAndCreatedAtAfter(senderId, "ACTIVE", cutoff)) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Active SOS cooldown in effect");
        }

        User sender = userRepository.findById(senderId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));

        double radius = req.radiusMeters() != null ? req.radiusMeters() : 2000.0;
        Point point = GF.createPoint(new Coordinate(req.longitude(), req.latitude()));

        SosEvent event = SosEvent.builder()
                .senderId(senderId)
                .category(req.category())
                .note(req.note())
                .radiusMeters(radius)
                .location(point)
                .status("ACTIVE")
                .createdAt(Instant.now())
                .build();

        SosEvent saved = sosEventRepository.save(event);

        List<UUID> recipients = userRepository.findActiveUserIdsWithinRadius(
                req.latitude(), req.longitude(), radius, senderId
        );

        SosAlertDTO payload = new SosAlertDTO(
                saved.getId(), senderId, sender.getFullName(),
                saved.getCategory(), saved.getNote(),
                req.latitude(), req.longitude(), radius,
                saved.getStatus(), saved.getCreatedAt()
        );

        messagingTemplate.convertAndSend("/topic/sos", payload);
        for (UUID recipientId : recipients) {
            messagingTemplate.convertAndSendToUser(recipientId.toString(), "/queue/sos", payload);
        }

        return payload;
    }

    @Transactional
    public SosAlertDTO resolveSos(UUID eventId, UUID requesterId) {
        SosEvent event = sosEventRepository.findById(eventId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "SOS not found"));
        if (!event.getSenderId().equals(requesterId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not allowed to resolve this SOS");
        }
        event.setStatus("RESOLVED");
        event.setResolvedAt(Instant.now());
        SosEvent saved = sosEventRepository.save(event);
        User sender = userRepository.findById(requesterId).orElseThrow();
        Point p = saved.getLocation();
        return new SosAlertDTO(
                saved.getId(), requesterId, sender.getFullName(),
                saved.getCategory(), saved.getNote(),
                p.getY(), p.getX(), saved.getRadiusMeters(),
                saved.getStatus(), saved.getCreatedAt()
        );
    }
}