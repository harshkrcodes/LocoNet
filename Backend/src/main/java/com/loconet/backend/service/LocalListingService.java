package com.loconet.backend.service;

import com.loconet.backend.entity.LocalListing;
import com.loconet.backend.entity.User;
import com.loconet.backend.repository.LocalListingRepository;
import com.loconet.backend.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.locationtech.jts.geom.Coordinate;
import org.locationtech.jts.geom.GeometryFactory;
import org.locationtech.jts.geom.Point;
import org.locationtech.jts.geom.PrecisionModel;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class LocalListingService {

    private static final Set<String> VALID_CATEGORIES = Set.of("SHOP", "FREELANCER", "STARTUP");
    private static final GeometryFactory GEOMETRY_FACTORY = new GeometryFactory(new PrecisionModel(), 4326);

    private final LocalListingRepository listingRepository;
    private final UserRepository userRepository;
    private final ProfanityFilterService profanityFilterService;

    public record CreateListingRequest(
            String title,
            String category,
            String description,
            String mediaUrl,
            double lat,
            double lon
    ) {}

    public record ListingResponse(
            UUID id,
            String title,
            String category,
            String description,
            String mediaUrl,
            UUID ownerId,
            String ownerName,
            double distanceInMeters,
            double latitude,
            double longitude,
            LocalDateTime createdAt,
            boolean mine
    ) {}

    @Transactional
    public ListingResponse createListing(String principalName, CreateListingRequest req) {
        User user = resolveUser(principalName);

        String title = req.title() == null ? "" : req.title().trim();
        String desc = req.description() == null ? "" : req.description().trim();
        String category = req.category() == null ? "SHOP" : req.category().trim().toUpperCase(Locale.ROOT);
        String mediaUrl = (req.mediaUrl() == null || req.mediaUrl().isBlank()) ? null : req.mediaUrl().trim();

        validateCoordinates(req.lat(), req.lon());

        if (title.isEmpty() || title.length() > 100) {
            throw new IllegalArgumentException("Title must be between 1 and 100 characters.");
        }
        if (desc.isEmpty() || desc.length() > 500) {
            throw new IllegalArgumentException("Description must be between 1 and 500 characters.");
        }
        if (!VALID_CATEGORIES.contains(category)) {
            throw new IllegalArgumentException("Invalid category. Use SHOP, FREELANCER, or STARTUP.");
        }
        if (mediaUrl != null && mediaUrl.length() > 1000) {
            throw new IllegalArgumentException("Media URL is too long.");
        }

        profanityFilterService.assertClean(title, "Title");
        profanityFilterService.assertClean(desc, "Description");

        Point point = GEOMETRY_FACTORY.createPoint(new Coordinate(req.lon(), req.lat()));
        point.setSRID(4326);

        LocalListing saved = listingRepository.save(LocalListing.builder()
                .user(user)
                .title(title)
                .category(category)
                .description(desc)
                .mediaUrl(mediaUrl)
                .location(point)
                .build());

        return toResponse(saved, user.getId(), 0.0);
    }

    @Transactional(readOnly = true)
    public List<ListingResponse> getNearbyListings(
            String principalName,
            double lat,
            double lon,
            double radiusMeters,
            String category
    ) {
        validateCoordinates(lat, lon);
        UUID currentUserId = resolveUserOptional(principalName);

        double clampedRadius = Math.max(500, Math.min(radiusMeters, 15000));
        String filterCat = (category == null || category.isBlank() || "ALL".equalsIgnoreCase(category))
                ? null
                : category.trim().toUpperCase(Locale.ROOT);

        return listingRepository.findNearby(lat, lon, clampedRadius).stream()
                .filter(l -> filterCat == null || filterCat.equalsIgnoreCase(l.getCategory()))
                .filter(l -> l.getLocation() != null)
                .map(l -> {
                    double dist = haversineMeters(lat, lon, l.getLocation().getY(), l.getLocation().getX());
                    return toResponse(l, currentUserId, dist);
                })
                .toList();
    }

    @Transactional
    public void deleteListing(String principalName, UUID listingId) {
        User currentUser = resolveUser(principalName);

        LocalListing listing = listingRepository.findById(listingId)
                .orElseThrow(() -> new IllegalArgumentException("Listing not found"));

        if (!listing.getUser().getId().equals(currentUser.getId())) {
            throw new IllegalArgumentException("Only the owner can delete this listing.");
        }
        listingRepository.delete(listing);
    }

    private User resolveUser(String identifier) {
        if (identifier == null || identifier.isBlank()) {
            throw new IllegalArgumentException("Authenticated user not found");
        }
        try {
            UUID userId = UUID.fromString(identifier.trim());
            return userRepository.findById(userId)
                    .orElseThrow(() -> new IllegalArgumentException("User not found"));
        } catch (IllegalArgumentException ignored) {
            return userRepository.findByEmail(identifier.trim())
                    .orElseThrow(() -> new IllegalArgumentException("User not found"));
        }
    }

    private UUID resolveUserOptional(String identifier) {
        if (identifier == null || identifier.isBlank()) {
            return null;
        }
        try {
            UUID userId = UUID.fromString(identifier.trim());
            return userRepository.findById(userId).map(User::getId).orElse(null);
        } catch (IllegalArgumentException ignored) {
            return userRepository.findByEmail(identifier.trim()).map(User::getId).orElse(null);
        }
    }

    private static void validateCoordinates(double lat, double lon) {
        if (Double.isNaN(lat) || Double.isNaN(lon)
                || lat < -90.0 || lat > 90.0
                || lon < -180.0 || lon > 180.0
                || (lat == 0.0 && lon == 0.0)) {
            throw new IllegalArgumentException("Invalid latitude or longitude coordinates.");
        }
    }

    private ListingResponse toResponse(LocalListing l, UUID currentUserId, double distanceInMeters) {
        UUID ownerId = l.getUser() != null ? l.getUser().getId() : null;
        String ownerName = l.getUser() != null && l.getUser().getFullName() != null
                ? l.getUser().getFullName()
                : "Local Member";
        boolean isMine = currentUserId != null && ownerId != null && ownerId.equals(currentUserId);

        return new ListingResponse(
                l.getId(),
                l.getTitle(),
                l.getCategory(),
                l.getDescription(),
                l.getMediaUrl(),
                ownerId,
                ownerName,
                distanceInMeters,
                l.getLocation().getY(),
                l.getLocation().getX(),
                l.getCreatedAt(),
                isMine
        );
    }

    private static double haversineMeters(double lat1, double lon1, double lat2, double lon2) {
        final double R = 6371000.0;
        double dLat = Math.toRadians(lat2 - lat1);
        double dLon = Math.toRadians(lon2 - lon1);
        double a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
                + Math.cos(Math.toRadians(lat1)) * Math.cos(Math.toRadians(lat2))
                * Math.sin(dLon / 2) * Math.sin(dLon / 2);
        return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }
}