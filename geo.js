// geo.js — Geolocation tracking and Haversine distance calculations

const EARTH_RADIUS_METERS = 6371000;

/**
 * Calculate the great-circle distance between two GPS coordinates.
 * Returns distance in meters.
 */
export function haversineDistance(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => deg * Math.PI / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 +
            Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
            Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_METERS * c;
}

/**
 * Check if a point is within a given radius (meters) of the user.
 */
export function isWithinRadius(capsuleLat, capsuleLng, userLat, userLng, radiusMeters = 50) {
  return haversineDistance(userLat, userLng, capsuleLat, capsuleLng) <= radiusMeters;
}

/**
 * Format a distance in meters to a human-readable string.
 */
export function formatDistance(meters) {
  if (meters < 1000) return `${Math.round(meters)}m`;
  return `${(meters / 1000).toFixed(1)}km`;
}

/**
 * Get current position as a Promise.
 */
export function getCurrentPosition(options = {}) {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Geolocation is not supported by this browser.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true,
      timeout: 10000,
      maximumAge: 60000,
      ...options
    });
  });
}

/**
 * Continuously watch the user's position.
 * Returns the watchId (use clearWatch to stop).
 */
export function watchPosition(successCallback, errorCallback, options = {}) {
  if (!navigator.geolocation) {
    errorCallback(new Error('Geolocation is not supported.'));
    return null;
  }
  return navigator.geolocation.watchPosition(successCallback, errorCallback, {
    enableHighAccuracy: true,
    timeout: 15000,
    maximumAge: 5000,
    ...options
  });
}

/**
 * Stop watching position.
 */
export function clearWatch(watchId) {
  if (watchId !== null && navigator.geolocation) {
    navigator.geolocation.clearWatch(watchId);
  }
}
