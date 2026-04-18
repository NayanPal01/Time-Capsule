// map.js — Leaflet map initialization and marker management

/* global L */

let map = null;
let userMarker = null;
let userCircle = null;
let capsuleMarkers = {};
let markerLayer = null;

/**
 * Initialize the Leaflet map with dark CartoDB tiles.
 */
export function initMap(containerId, lat = 20, lng = 0, zoom = 3) {
  map = L.map(containerId, {
    zoomControl: false,
    attributionControl: false
  }).setView([lat, lng], zoom);

  // Dark-themed tile layer (CartoDB Dark Matter)
  L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png', {
    maxZoom: 19,
    subdomains: 'abcd',
    detectRetina: true
  }).addTo(map);

  // Subtle attribution
  L.control.attribution({ position: 'bottomleft', prefix: false })
    .addAttribution('© <a href="https://www.openstreetmap.org/copyright" target="_blank">OSM</a> · <a href="https://carto.com/" target="_blank">CARTO</a>')
    .addTo(map);

  // Zoom control top-right
  L.control.zoom({ position: 'topright' }).addTo(map);

  markerLayer = L.layerGroup().addTo(map);
  return map;
}

export function getMap() { return map; }

/**
 * Force Leaflet to recalculate container size (call after container becomes visible).
 */
export function invalidateMapSize() {
  if (map) {
    setTimeout(() => map.invalidateSize({ animate: false }), 50);
  }
}

/**
 * Get the current center of the map.
 */
export function getMapCenter() {
  if (!map) return { lat: 0, lng: 0 };
  const c = map.getCenter();
  return { lat: c.lat, lng: c.lng };
}

/**
 * Update / create the user's live position marker (pulsing blue dot).
 */
export function updateUserPosition(lat, lng, accuracy) {
  if (!map) return;

  const userIcon = L.divIcon({
    className: 'user-marker',
    html: '<div class="user-marker-dot"><div class="user-marker-pulse"></div></div>',
    iconSize: [24, 24],
    iconAnchor: [12, 12]
  });

  if (userMarker) {
    userMarker.setLatLng([lat, lng]);
  } else {
    userMarker = L.marker([lat, lng], { icon: userIcon, zIndexOffset: 1000 }).addTo(map);
  }

  if (userCircle) {
    userCircle.setLatLng([lat, lng]).setRadius(accuracy || 50);
  } else {
    userCircle = L.circle([lat, lng], {
      radius: accuracy || 50,
      color: 'rgba(255, 255, 255, 0.2)',
      fillColor: 'rgba(255, 255, 255, 0.05)',
      fillOpacity: 1,
      weight: 1
    }).addTo(map);
  }
}

/**
 * Fly the map to the user's position.
 */
export function centerOnUser(lat, lng, zoom = 15) {
  if (map) map.flyTo([lat, lng], zoom, { duration: 1.5 });
}

/**
 * Create a Leaflet DivIcon for a capsule marker.
 */
function createCapsuleIcon(isUnlockable, isOwn, isUnlocked) {
  let cls = 'capsule-marker';
  let emoji = '🔒';

  if (isUnlocked) {
    cls += ' capsule-unlocked'; emoji = '📖';
  } else if (isOwn) {
    cls += ' capsule-own'; emoji = '💎';
  } else if (isUnlockable) {
    cls += ' capsule-unlockable'; emoji = '✨';
  } else {
    cls += ' capsule-locked'; emoji = '🔒';
  }

  return L.divIcon({
    className: cls,
    html: `<div class="capsule-marker-inner"><span>${emoji}</span></div>`,
    iconSize: [46, 46],
    iconAnchor: [23, 23]
  });
}

/**
 * Add a capsule marker to the map.
 */
export function addCapsuleMarker(capsule, isUnlockable, isOwn, isUnlocked, onClick) {
  if (!map) return null;
  const icon = createCapsuleIcon(isUnlockable, isOwn, isUnlocked);
  const marker = L.marker([capsule.lat, capsule.lng], { icon }).addTo(markerLayer);
  marker.on('click', () => onClick(capsule));
  capsuleMarkers[capsule.id] = marker;
  return marker;
}

/**
 * Remove a single marker.
 */
export function removeCapsuleMarker(id) {
  if (capsuleMarkers[id]) {
    markerLayer.removeLayer(capsuleMarkers[id]);
    delete capsuleMarkers[id];
  }
}

/**
 * Clear all capsule markers.
 */
export function clearCapsuleMarkers() {
  markerLayer.clearLayers();
  capsuleMarkers = {};
}

/**
 * Update a marker's icon state (e.g., after unlocking).
 */
export function updateCapsuleMarkerState(capsuleId, isUnlockable, isOwn, isUnlocked) {
  const marker = capsuleMarkers[capsuleId];
  if (!marker) return;
  const icon = createCapsuleIcon(isUnlockable, isOwn, isUnlocked);
  marker.setIcon(icon);
}

/**
 * Fit map bounds to show all markers.
 */
export function fitBoundsToMarkers() {
  if (!map || Object.keys(capsuleMarkers).length === 0) return;
  const group = L.featureGroup(Object.values(capsuleMarkers));
  map.fitBounds(group.getBounds().pad(0.2));
}
