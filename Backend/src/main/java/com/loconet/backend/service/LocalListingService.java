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
            double lat,
            double lon
    ) {}

    public record ListingResponse(
            UUID id,
            String title,
            String category,
            String description,
            UUID ownerId,
            String ownerName,
            double distanceInMeters,
            double latitude,
            double longitude,
            LocalDateTime createdAt,
            boolean mine
    ) {}

    @Transactional
    public ListingResponse createListing(String email, CreateListingRequest req) {
        User user = userRepository.findByEmail(email)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));

        String title = req.title() == null ? "" : req.title().trim();
        String desc = req.description() == null ? "" : req.description().trim();
        String category = req.category() == null ? "SHOP" : req.category().trim().toUpperCase(Locale.ROOT);

        if (title.isEmpty() || title.length() > 100) {
            throw new IllegalArgumentException("Title must be between 1 and 100 characters.");
        }
        if (desc.isEmpty() || desc.length() > 500) {
            throw new IllegalArgumentException("Description must be between 1 and 500 characters.");
        }
        if (!VALID_CATEGORIES.contains(category)) {
            throw new IllegalArgumentException("Invalid category. Use SHOP, FREELANCER, or STARTUP.");
        }

        profanityFilterService.assertClean(title, "Title");
        profanityFilterService.assertClean(desc, "Description");

        Point point = GEOMETRY_FACTORY.createPoint(new Coordinate(req.lon(), req.lat()));

        LocalListing saved = listingRepository.save(LocalListing.builder()
                .user(user)
                .title(title)
                .category(category)
                .description(desc)
                .location(point)
                .build());

        return toResponse(saved, user.getId(), 0.0);
    }

    @Transactional(readOnly = true)
    public List<ListingResponse> getNearbyListings(String email, double lat, double lon, double radiusMeters, String category) {
        User currentUser = userRepository.findByEmail(email)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));

        double clampedRadius = Math.max(500, Math.min(radiusMeters, 15000));
        String filterCat = (category == null || category.isBlank() || "ALL".equalsIgnoreCase(category))
                ? null
                : category.trim().toUpperCase(Locale.ROOT);

        return listingRepository.findNearby(lat, lon, clampedRadius).stream()
                .filter(l -> filterCat == null || filterCat.equalsIgnoreCase(l.getCategory()))
                .map(l -> {
                    double dist = haversineMeters(lat, lon, l.getLocation().getY(), l.getLocation().getX());
                    return toResponse(l, currentUser.getId(), dist);
                })
                .toList();
    }

    @Transactional
    public void deleteListing(String email, UUID listingId) {
        User currentUser = userRepository.findByEmail(email)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));

        LocalListing listing = listingRepository.findById(listingId)
                .orElseThrow(() -> new IllegalArgumentException("Listing not found"));

        if (!listing.getUser().getId().equals(currentUser.getId())) {
            throw new IllegalArgumentException("Only the owner can delete this listing.");
        }
        listingRepository.delete(listing);
    }

    private ListingResponse toResponse(LocalListing l, UUID currentUserId, double distanceInMeters) {
        return new ListingResponse(
                l.getId(),
                l.getTitle(),
                l.getCategory(),
                l.getDescription(),
                l.getUser().getId(),
                l.getUser().getFullName(),
                distanceInMeters,
                l.getLocation().getY(),
                l.getLocation().getX(),
                l.getCreatedAt(),
                l.getUser().getId().equals(currentUserId)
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