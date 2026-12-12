package com.loconet.backend.controller;

import com.loconet.backend.service.LocalListingService;
import com.loconet.backend.service.LocalListingService.CreateListingRequest;
import com.loconet.backend.service.LocalListingService.ListingResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.security.Principal;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/listings")
@RequiredArgsConstructor
public class LocalListingController {

    private final LocalListingService listingService;

    @PostMapping
    public ResponseEntity<ListingResponse> create(
            Principal principal,
            @RequestBody CreateListingRequest request
    ) {
        String identifier = principal != null ? principal.getName() : "";
        return ResponseEntity.ok(listingService.createListing(identifier, request));
    }

    @GetMapping("/nearby")
    public ResponseEntity<List<ListingResponse>> nearby(
            Principal principal,
            @RequestParam double lat,
            @RequestParam double lon,
            @RequestParam(defaultValue = "5000") double radiusMeters,
            @RequestParam(required = false) String category
    ) {
        String identifier = principal != null ? principal.getName() : "";
        return ResponseEntity.ok(
                listingService.getNearbyListings(identifier, lat, lon, radiusMeters, category)
        );
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(Principal principal, @PathVariable UUID id) {
        String identifier = principal != null ? principal.getName() : "";
        listingService.deleteListing(identifier, id);
        return ResponseEntity.noContent().build();
    }
}