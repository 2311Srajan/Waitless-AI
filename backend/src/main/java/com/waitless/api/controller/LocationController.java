package com.waitless.api.controller;

import com.waitless.api.model.Location;
import com.waitless.api.service.LocationService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * Returns the locations together with their live queue size (currentPeople)
 * and average service time, which the frontend needs for the prediction.
 * (Previously this returned hard-coded maps without those fields, so every
 * prediction used peopleAhead = 0.)
 */
@RestController
@RequestMapping("/api/v1/locations")
@CrossOrigin(origins = "*")
public class LocationController {

  private final LocationService locationService;

  public LocationController(LocationService locationService) {
    this.locationService = locationService;
  }

  @GetMapping
  public ResponseEntity<List<Location>> getAllLocations() {
    return ResponseEntity.ok(locationService.all());
  }

  @GetMapping("/{id}")
  public ResponseEntity<Location> getLocationById(@PathVariable String id) {
    return locationService.all().stream()
        .filter(loc -> loc.id().equals(id))
        .findFirst()
        .map(ResponseEntity::ok)
        .orElse(ResponseEntity.notFound().build());
  }
}
