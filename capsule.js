// capsule.js — Capsule utilities, proximity logic, and animations
// No direct DB calls — those are in db.js

import { haversineDistance } from './geo.js';

/**
 * Compress an image file to max dimensions and JPEG quality.
 * Returns a base64 data URL.
 */
export function compressImage(file, maxWidth = 800, quality = 0.7) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let { width, height } = img;
        if (width > maxWidth) {
          height = (maxWidth / width) * height;
          width = maxWidth;
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => reject(new Error('Failed to load image'));
      img.src = e.target.result;
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

/**
 * Determine if a capsule can be unlocked by the user.
 * @param {Object} capsule - The capsule record
 * @param {string} currentUserId - The logged-in user's ID
 * @param {Set} unlockedIds - Set of capsule IDs the user has unlocked
 * @param {number|null} userLat - User latitude
 * @param {number|null} userLng - User longitude
 * @param {number} radiusMeters - Unlock radius in meters
 */
export function canUnlock(capsule, currentUserId, unlockedIds, userLat, userLng, radiusMeters = 50) {
  // Own capsules are always viewable
  if (capsule.user_id === currentUserId) return true;
  // Already unlocked
  if (unlockedIds.has(capsule.id)) return true;
  // Check proximity
  if (userLat == null || userLng == null) return false;
  return haversineDistance(userLat, userLng, capsule.lat, capsule.lng) <= radiusMeters;
}

/**
 * Check if a capsule is viewable (owned or unlocked).
 */
export function canView(capsule, currentUserId, unlockedIds) {
  return capsule.user_id === currentUserId || unlockedIds.has(capsule.id);
}

/**
 * Get distance in meters from user to capsule.
 */
export function getDistanceToCapsule(capsule, userLat, userLng) {
  if (userLat == null || userLng == null) return Infinity;
  return haversineDistance(userLat, userLng, capsule.lat, capsule.lng);
}

/**
 * Particle burst animation (canvas) — used on capsule unlock.
 */
export function createParticleBurst(container) {
  if (!container) return;
  const canvas = document.createElement('canvas');
  canvas.className = 'particle-canvas';
  const rect = container.getBoundingClientRect();
  canvas.width = rect.width;
  canvas.height = rect.height;
  container.appendChild(canvas);

  const ctx = canvas.getContext('2d');
  const colors = ['#FFFFFF', '#94A3B8', '#FFB340', '#34D399', '#F8FAFC'];
  const particles = [];

  for (let i = 0; i < 50; i++) {
    particles.push({
      x: canvas.width / 2,
      y: canvas.height / 3,
      vx: (Math.random() - 0.5) * 14,
      vy: (Math.random() - 0.5) * 14,
      r: Math.random() * 4 + 1.5,
      color: colors[Math.floor(Math.random() * colors.length)],
      alpha: 1,
      decay: Math.random() * 0.018 + 0.008
    });
  }

  function tick() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    let alive = false;
    for (const p of particles) {
      if (p.alpha <= 0) continue;
      alive = true;
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.12;
      p.alpha -= p.decay;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = p.color;
      ctx.globalAlpha = Math.max(0, p.alpha);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (alive) requestAnimationFrame(tick);
    else canvas.remove();
  }
  requestAnimationFrame(tick);
}

/**
 * Format a timestamp into a relative human-readable string.
 */
export function formatDate(isoString) {
  if (!isoString) return 'Unknown';
  const date = new Date(isoString);
  const now = new Date();
  const diffMs = now - date;
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffDays < 0) return 'From the future ✨';
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays} days ago`;
  if (diffDays < 30) return `${Math.floor(diffDays / 7)} weeks ago`;
  if (diffDays < 365) return `${Math.floor(diffDays / 30)} months ago`;
  return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

/**
 * Format coordinates for display.
 */
export function formatCoords(lat, lng) {
  const latDir = lat >= 0 ? 'N' : 'S';
  const lngDir = lng >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(4)}°${latDir}, ${Math.abs(lng).toFixed(4)}°${lngDir}`;
}
