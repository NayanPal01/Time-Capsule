// app.js — Main orchestrator for Time Capsule Storyteller
// Supabase-powered: auth, real-time sync, cloud storage

import {
  getAllCapsules, addCapsule, deleteCapsule,
  getMemories, addMemory,
  getUserUnlocks, recordUnlock,
  subscribeToCapsules, subscribeToMemories
} from './db.js';
import {
  initMap, updateUserPosition, centerOnUser,
  addCapsuleMarker, clearCapsuleMarkers,
  updateCapsuleMarkerState, fitBoundsToMarkers,
  invalidateMapSize, getMapCenter
} from './map.js';
import {
  getCurrentPosition, watchPosition,
  formatDistance, haversineDistance
} from './geo.js';
import {
  canUnlock, canView, getDistanceToCapsule,
  compressImage, createParticleBurst,
  formatDate, formatCoords
} from './capsule.js';
import { signInWithGoogle, signOut, getSession, onAuthChange } from './auth.js';

// ─── Constants ─────────────────────────────────────────────────
const UNLOCK_RADIUS = 50;
const SPLASH_MS = 1600;
const SWIPE_THRESHOLD = 100;

// ─── State ─────────────────────────────────────────────────────
const state = {
  user: null,
  userLat: null,
  userLng: null,
  accuracy: null,
  watchId: null,
  capsules: [],
  unlockedIds: new Set(),
  selectedCapsule: null,
  selectedMemories: [],
  isFirstLocate: true,
  geoGranted: false,
  imageBase64: null,
  drawerFilter: 'all',
  authMode: 'signin',
};

// ─── DOM ───────────────────────────────────────────────────────
const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);

// ─── Boot ──────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', boot);

async function boot() {
  // Always bind auth events first so the login form works
  bindAuthEvents();

  try {
    const session = await getSession();
    if (session?.user) {
      state.user = session.user;
      await startApp();
    } else {
      showAuthScreen();
    }
  } catch (err) {
    console.error('[Boot]', err);
    showAuthScreen();
  }

  // Listen for auth changes (login/logout from other tabs)
  onAuthChange(async (session) => {
    if (session?.user && !state.user) {
      state.user = session.user;
      await startApp();
    } else if (!session?.user && state.user) {
      state.user = null;
      showAuthScreen();
    }
  });

  // Fade splash
  setTimeout(() => {
    const splash = $('#splash');
    if (splash) {
      splash.classList.add('fade-out');
      setTimeout(() => splash.classList.add('hidden'), 600);
    }
  }, SPLASH_MS);
}

async function startApp() {
  hideAuthScreen();
  initMap('map');
  invalidateMapSize();

  // Load user's unlocks
  state.unlockedIds = new Set(await getUserUnlocks(state.user.id));

  await refreshCapsules();
  tryGeolocation();
  bindEvents();
  registerSW();
  showEmptyStateIfNeeded();
  setupRealtime();
  updateDrawerUser();

  // Fit bounds after map settles
  setTimeout(() => {
    invalidateMapSize();
    if (state.capsules.length > 0 && !state.userLat) fitBoundsToMarkers();
  }, 800);
}

// ─── Auth UI ───────────────────────────────────────────────────
function showAuthScreen() {
  $('#authScreen')?.classList.remove('hidden');
  $('#app')?.classList.add('hidden');
}

function hideAuthScreen() {
  $('#authScreen')?.classList.add('hidden');
  $('#app')?.classList.remove('hidden');
}


async function handleLogout() {
  try {
    await signOut();
    state.user = null;
    state.capsules = [];
    state.unlockedIds.clear();
    clearCapsuleMarkers();
    showAuthScreen();
  } catch (err) {
    console.error('[Logout]', err);
  }
}

// ─── Real-time ────────────────────────────────────────────────
function setupRealtime() {
  subscribeToCapsules(async (payload) => {
    console.log('[Realtime] capsule:', payload.eventType);
    await refreshCapsules();
  });

  subscribeToMemories(async (payload) => {
    // If viewing the capsule that got a new memory, refresh it
    if (state.selectedCapsule && payload.new?.capsule_id === state.selectedCapsule.id) {
      state.selectedMemories = await getMemories(state.selectedCapsule.id);
      renderCapsuleSheet(state.selectedCapsule);
    }
  });
}

// ─── Geolocation ───────────────────────────────────────────────
function tryGeolocation() {
  if (!navigator.geolocation) { showGeoBanner(); return; }
  getCurrentPosition()
    .then((pos) => { handlePositionUpdate(pos); state.geoGranted = true; startWatching(); })
    .catch((err) => { console.warn('[Geo]', err.message); showGeoBanner(); });
}

function startWatching() {
  state.watchId = watchPosition(handlePositionUpdate, (err) => console.warn('[Geo]', err.message));
}

function handlePositionUpdate(position) {
  const { latitude, longitude, accuracy } = position.coords;
  state.userLat = latitude;
  state.userLng = longitude;
  state.accuracy = accuracy;
  updateUserPosition(latitude, longitude, accuracy);
  updateCoordsDisplay();
  if (state.isFirstLocate) { state.isFirstLocate = false; centerOnUser(latitude, longitude, 14); }
  updateMarkerStates();
  updateNearbyBadge();
}

function showGeoBanner() { $('#geoBanner')?.classList.remove('hidden'); }

// ─── Capsule Data ─────────────────────────────────────────────
async function refreshCapsules() {
  try {
    state.capsules = await getAllCapsules();
  } catch (err) {
    console.error('[Refresh]', err);
    state.capsules = [];
  }
  renderMapMarkers();
  updateDrawerStats();
  renderDrawerList();
  showEmptyStateIfNeeded();
}

function renderMapMarkers() {
  clearCapsuleMarkers();
  for (const c of state.capsules) {
    const isOwn = c.user_id === state.user?.id;
    const isUnlocked = state.unlockedIds.has(c.id);
    const unlockable = canUnlock(c, state.user?.id, state.unlockedIds, state.userLat, state.userLng, UNLOCK_RADIUS);
    addCapsuleMarker(c, unlockable, isOwn, isUnlocked, onCapsuleClick);
  }
}

function updateMarkerStates() {
  for (const c of state.capsules) {
    const isOwn = c.user_id === state.user?.id;
    const isUnlocked = state.unlockedIds.has(c.id);
    const unlockable = canUnlock(c, state.user?.id, state.unlockedIds, state.userLat, state.userLng, UNLOCK_RADIUS);
    updateCapsuleMarkerState(c.id, unlockable, isOwn, isUnlocked);
  }
}

function updateNearbyBadge() {
  if (!state.userLat) return;
  const nearby = state.capsules.filter(c =>
    c.user_id !== state.user?.id &&
    !state.unlockedIds.has(c.id) &&
    haversineDistance(state.userLat, state.userLng, c.lat, c.lng) <= UNLOCK_RADIUS
  );
  const badge = $('#nearbyBadge');
  const count = $('#nearbyCount');
  if (!badge || !count) return;
  if (nearby.length > 0) {
    count.textContent = nearby.length;
    badge.classList.remove('hidden');
    if (navigator.vibrate) navigator.vibrate(80);
  } else { badge.classList.add('hidden'); }
}

// ─── Empty State ──────────────────────────────────────────────
function showEmptyStateIfNeeded() {
  let el = $('#emptyState');
  if (state.capsules.length > 0) { if (el) el.classList.add('hidden'); return; }
  if (!el) {
    el = document.createElement('div');
    el.id = 'emptyState';
    el.className = 'empty-state';
    el.innerHTML = `<div class="empty-state-content">
      <div class="empty-state-icon">📍</div>
      <h2 class="empty-state-title">Your map is empty</h2>
      <p class="empty-state-text">Drop your first time capsule by tapping the <strong>+</strong> button below.</p>
    </div>`;
    $('#app')?.appendChild(el);
  }
  el.classList.remove('hidden');
}

// ─── Capsule Sheet ────────────────────────────────────────────
function onCapsuleClick(capsule) {
  state.selectedCapsule = capsule;
  loadAndRenderSheet(capsule);
}

async function loadAndRenderSheet(capsule) {
  // Load memories for this capsule
  try { state.selectedMemories = await getMemories(capsule.id); }
  catch { state.selectedMemories = []; }
  renderCapsuleSheet(capsule);
}

function renderCapsuleSheet(capsule) {
  const sheet = $('#capsuleSheet');
  const content = $('#sheetContent');
  if (!sheet || !content) return;

  const userId = state.user?.id;
  const dist = getDistanceToCapsule(capsule, state.userLat, state.userLng);
  const isOwn = capsule.user_id === userId;
  const isUnlocked = state.unlockedIds.has(capsule.id);
  const viewable = isOwn || isUnlocked;
  const unlockable = canUnlock(capsule, userId, state.unlockedIds, state.userLat, state.userLng, UNLOCK_RADIUS);

  if (viewable) {
    const memories = state.selectedMemories;
    const memoriesHtml = memories.length > 0
      ? memories.map(m => `
          <div class="memory-item">
            <div class="memory-text">${esc(m.text)}</div>
            <div class="memory-meta">${formatDate(m.created_at)}</div>
          </div>`).join('')
      : '<div class="memory-empty">No memories yet — be the first to leave one.</div>';

    content.innerHTML = `
      <div class="capsule-reveal">
        <div class="capsule-detail-header">
          <h2 class="capsule-detail-title">${esc(capsule.title)}</h2>
          <span class="capsule-detail-distance ${dist <= UNLOCK_RADIUS ? 'dist-near' : 'dist-far'}">
            ${dist === Infinity ? '—' : formatDistance(dist)}
          </span>
        </div>
        <div class="capsule-detail-meta">
          <span>🕐 ${formatDate(capsule.created_at)}</span>
          <span>📍 ${formatCoords(capsule.lat, capsule.lng)}</span>
          ${isOwn ? '<span>💎 Your capsule</span>' : '<span>📖 Unlocked</span>'}
        </div>
        ${capsule.image_url ? `<img class="capsule-detail-image" src="${capsule.image_url}" alt="Photo" loading="lazy">` : ''}
        <div class="capsule-detail-message">${esc(capsule.message)}</div>
        <div class="memories-section">
          <div class="memories-header">
            <span class="memories-title">Memories</span>
            <span class="memories-count">${memories.length}</span>
          </div>
          <div class="memories-list">${memoriesHtml}</div>
          <form class="memory-form" id="memoryForm">
            <input type="text" id="memoryInput" class="memory-input" placeholder="Leave a memory…" maxlength="300" autocomplete="off">
            <button type="submit" class="memory-submit" id="memorySubmitBtn" disabled>Post</button>
          </form>
        </div>
        <div style="display:flex;gap:8px;">
          <button class="btn-close-sheet" style="flex:1;" id="closeSheetBtn">Close</button>
          <button class="btn-close-sheet" style="flex:1;" id="shareSheetBtn" data-title="${esc(capsule.title)}" data-lat="${capsule.lat}" data-lng="${capsule.lng}">Share</button>
        </div>
        ${isOwn ? `<button class="btn-delete" id="deleteSheetBtn" data-id="${capsule.id}">Delete this capsule</button>` : ''}
      </div>`;
  } else if (unlockable) {
    content.innerHTML = `
      <div class="capsule-detail-header">
        <h2 class="capsule-detail-title">${esc(capsule.title)}</h2>
        <span class="capsule-detail-distance dist-near">${formatDistance(dist)}</span>
      </div>
      <div class="capsule-detail-meta">
        <span>🕐 ${formatDate(capsule.created_at)}</span>
        <span>📍 ${formatCoords(capsule.lat, capsule.lng)}</span>
      </div>
      <div class="capsule-locked-overlay">
        <div class="capsule-locked-icon">✨</div>
        <div class="capsule-locked-title">You're close enough!</div>
        <div class="capsule-locked-sub">Unlock this capsule to reveal its story.</div>
      </div>
      <button class="btn-unlock" id="unlockSheetBtn">🔓 Unlock Capsule</button>
      <button class="btn-close-sheet" id="closeSheetBtn">Close</button>`;
  } else {
    content.innerHTML = `
      <div class="capsule-detail-header">
        <h2 class="capsule-detail-title">${esc(capsule.title)}</h2>
        <span class="capsule-detail-distance dist-far">${dist === Infinity ? '—' : formatDistance(dist)}</span>
      </div>
      <div class="capsule-detail-meta">
        <span>🕐 ${formatDate(capsule.created_at)}</span>
        <span>📍 ${formatCoords(capsule.lat, capsule.lng)}</span>
      </div>
      <div class="capsule-locked-overlay">
        <div class="capsule-locked-icon">🔒</div>
        <div class="capsule-locked-title">Capsule Locked</div>
        <div class="capsule-locked-sub">Travel to this location to unlock</div>
        <div class="capsule-locked-distance">${dist === Infinity ? 'Location needed' : formatDistance(dist) + ' away'}</div>
      </div>
      <button class="btn-close-sheet" id="closeSheetBtn">Close</button>`;
  }

  sheet.classList.remove('hidden');
  bindSheetEvents();
}

function closeCapsuleSheet() {
  const sheet = $('#capsuleSheet');
  if (!sheet) return;
  sheet.style.transform = '';
  sheet.style.transition = '';
  sheet.classList.add('hidden');
  state.selectedCapsule = null;
  state.selectedMemories = [];
}

function bindSheetEvents() {
  $('#closeSheetBtn')?.addEventListener('click', closeCapsuleSheet);

  // Unlock
  $('#unlockSheetBtn')?.addEventListener('click', async () => {
    const capsule = state.selectedCapsule;
    if (!capsule || !state.user) return;
    try {
      await recordUnlock(capsule.id, state.user.id);
      state.unlockedIds.add(capsule.id);
      showToast('✨ Capsule unlocked!', 'success');
      createParticleBurst($('#sheetContent'));
      if (navigator.vibrate) navigator.vibrate([50, 50, 100]);
      updateMarkerStates();
      await loadAndRenderSheet(capsule);
    } catch (err) {
      showToast('Failed to unlock', 'error');
      console.error('[Unlock]', err);
    }
  });

  // Delete
  $('#deleteSheetBtn')?.addEventListener('click', async (e) => {
    const id = e.target.dataset.id;
    if (!confirm('Delete this capsule permanently?')) return;
    try {
      await deleteCapsule(id);
      closeCapsuleSheet();
      showToast('Capsule deleted', 'success');
      await refreshCapsules();
    } catch (err) {
      showToast('Failed to delete', 'error');
      console.error('[Delete]', err);
    }
  });

  // Share
  $('#shareSheetBtn')?.addEventListener('click', async (e) => {
    const title = e.target.dataset.title || 'Time Capsule';
    const shareText = `I found a time capsule: "${title}" — dropped at ${e.target.dataset.lat}, ${e.target.dataset.lng}`;
    if (navigator.share) {
      try { await navigator.share({ title: 'Time Capsule', text: shareText, url: location.href }); }
      catch (err) { if (err.name !== 'AbortError') console.warn('[Share]', err); }
    } else {
      try { await navigator.clipboard.writeText(shareText); showToast('Copied to clipboard', 'success'); }
      catch { showToast('Share not available', 'error'); }
    }
  });

  // Memory form
  const memInput = $('#memoryInput');
  const memBtn = $('#memorySubmitBtn');
  if (memInput && memBtn) {
    memInput.addEventListener('input', () => { memBtn.disabled = !memInput.value.trim(); });
  }
  $('#memoryForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = memInput?.value.trim();
    if (!text || !state.selectedCapsule || !state.user) return;
    if (memBtn) { memBtn.disabled = true; memBtn.textContent = '…'; }
    try {
      await addMemory(state.selectedCapsule.id, state.user.id, text);
      state.selectedMemories = await getMemories(state.selectedCapsule.id);
      showToast('Memory added ✨', 'success');
      if (navigator.vibrate) navigator.vibrate(50);
      renderCapsuleSheet(state.selectedCapsule);
    } catch (err) {
      showToast('Failed to add memory', 'error');
      console.error('[Memory]', err);
      if (memBtn) { memBtn.disabled = false; memBtn.textContent = 'Post'; }
    }
  });

  // Swipe to dismiss
  initSwipeToDismiss();
}

function initSwipeToDismiss() {
  const sheet = $('#capsuleSheet');
  const handle = sheet?.querySelector('.sheet-handle-area');
  if (!handle) return;
  let startY = 0, curY = 0, dragging = false;
  const onStart = (e) => { startY = (e.touches?.[0] || e).clientY; dragging = true; sheet.style.transition = 'none'; };
  const onMove = (e) => { if (!dragging) return; curY = Math.max(0, (e.touches?.[0] || e).clientY - startY); sheet.style.transform = `translateY(${curY}px)`; };
  const onEnd = () => { if (!dragging) return; dragging = false; sheet.style.transition = 'transform 0.3s var(--ease-spring)'; curY > SWIPE_THRESHOLD ? closeCapsuleSheet() : (sheet.style.transform = ''); curY = 0; };
  handle.addEventListener('touchstart', onStart, { passive: true });
  handle.addEventListener('touchmove', onMove, { passive: true });
  handle.addEventListener('touchend', onEnd);
  handle.addEventListener('mousedown', onStart);
  document.addEventListener('mousemove', onMove);
  document.addEventListener('mouseup', onEnd);
}

// ─── Create Capsule ───────────────────────────────────────────
function openCreateModal() {
  $('#createOverlay')?.classList.remove('hidden');
  updateCoordsDisplay();
  resetCreateForm();
}
function closeCreateModal() {
  $('#createOverlay')?.classList.add('hidden');
  resetCreateForm();
}
function resetCreateForm() {
  $('#createForm')?.reset();
  state.imageBase64 = null;
  $('#photoPreview')?.classList.add('hidden');
  $('#photoPlaceholder')?.classList.remove('hidden');
  const cc = $('#charCount'); if (cc) cc.textContent = '0';
  updateDropBtnState();
}
function updateCoordsDisplay() {
  const el = $('#coordsDisplay'); if (!el) return;
  if (state.userLat != null) el.textContent = formatCoords(state.userLat, state.userLng);
  else { const c = getMapCenter(); el.textContent = `${formatCoords(c.lat, c.lng)} (map center)`; }
}
function updateDropBtnState() {
  const btn = $('#dropBtn'); if (!btn) return;
  btn.disabled = !($('#capsuleTitle')?.value.trim() && $('#capsuleMessage')?.value.trim());
}

async function handleCreateSubmit(e) {
  e.preventDefault();
  const title = $('#capsuleTitle')?.value.trim();
  const message = $('#capsuleMessage')?.value.trim();
  if (!title || !message || !state.user) return;

  let lat = state.userLat, lng = state.userLng;
  if (lat == null) { const c = getMapCenter(); lat = c.lat; lng = c.lng; }

  const btn = $('#dropBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Dropping…'; }

  try {
    const capsule = await addCapsule({
      user_id: state.user.id,
      title, message,
      image_url: state.imageBase64 || null,
      lat, lng
    });
    closeCreateModal();
    showToast('💎 Capsule dropped!', 'success');
    if (navigator.vibrate) navigator.vibrate([50, 100]);
    await refreshCapsules();
    centerOnUser(capsule.lat, capsule.lng, 16);
  } catch (err) {
    showToast('Failed to drop capsule', 'error');
    console.error('[Create]', err);
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = '🚀 Drop Capsule Here'; }
  }
}

// ─── Photo ────────────────────────────────────────────────────
function handlePhotoSelect(e) {
  const file = e.target.files?.[0]; if (!file) return;
  compressImage(file).then((b64) => {
    state.imageBase64 = b64;
    const img = $('#previewImg'); if (img) img.src = b64;
    $('#photoPreview')?.classList.remove('hidden');
    $('#photoPlaceholder')?.classList.add('hidden');
  }).catch(() => showToast('Failed to process photo', 'error'));
}
function removePhoto() {
  state.imageBase64 = null;
  const input = $('#capsulePhoto'); if (input) input.value = '';
  $('#photoPreview')?.classList.add('hidden');
  $('#photoPlaceholder')?.classList.remove('hidden');
}

// ─── Drawer ───────────────────────────────────────────────────
function openDrawer() {
  $('#drawerOverlay')?.classList.remove('hidden');
  $('#drawer')?.classList.add('open');
  updateDrawerStats();
  renderDrawerList();
}
function closeDrawer() {
  $('#drawerOverlay')?.classList.add('hidden');
  $('#drawer')?.classList.remove('open');
}
function updateDrawerUser() {
  if (!state.user) return;
  const email = state.user.email || '';
  const meta = state.user.user_metadata || {};
  const name = meta.full_name || meta.name || email.split('@')[0] || 'Explorer';
  const initial = (name.charAt(0) || '?').toUpperCase();

  const avatar = $('#profileAvatar');
  const nameEl = $('#profileName');
  const emailEl = $('#drawerUserEmail');

  if (avatar) {
    if (meta.avatar_url) {
      avatar.innerHTML = `<img src="${meta.avatar_url}" alt="" style="width:100%;height:100%;border-radius:50%;object-fit:cover;">`;
    } else {
      avatar.textContent = initial;
    }
  }
  if (nameEl) nameEl.textContent = name;
  if (emailEl) emailEl.textContent = email;
}
function updateDrawerStats() {
  const uid = state.user?.id;
  const own = state.capsules.filter(c => c.user_id === uid).length;
  const unlocked = state.unlockedIds.size;
  const s = (id, v) => { const el = $(id); if (el) el.textContent = v; };
  s('#statDropped', own);
  s('#statUnlocked', unlocked);
  s('#statTotal', state.capsules.length);
}
function renderDrawerList() {
  const container = $('#drawerList'); if (!container) return;
  const uid = state.user?.id;
  let filtered = [...state.capsules];
  if (state.drawerFilter === 'mine') filtered = filtered.filter(c => c.user_id === uid);
  else if (state.drawerFilter === 'unlocked') filtered = filtered.filter(c => state.unlockedIds.has(c.id) && c.user_id !== uid);
  filtered.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

  if (!filtered.length) {
    container.innerHTML = `<div class="drawer-list-empty">${state.drawerFilter === 'all' ? 'No capsules yet — drop your first one!' : 'Nothing here yet.'}</div>`;
    return;
  }
  container.innerHTML = filtered.map(c => {
    const dist = getDistanceToCapsule(c, state.userLat, state.userLng);
    const icon = c.user_id === uid ? '💎' : state.unlockedIds.has(c.id) ? '📖' : '🔒';
    return `<div class="drawer-list-item" data-id="${c.id}">
      <div class="drawer-list-item-icon">${icon}</div>
      <div class="drawer-list-item-info">
        <div class="drawer-list-item-title">${esc(c.title)}</div>
        <div class="drawer-list-item-meta">${formatDate(c.created_at)} · ${dist === Infinity ? '—' : formatDistance(dist)}</div>
      </div></div>`;
  }).join('');

  container.querySelectorAll('.drawer-list-item').forEach(el => {
    el.addEventListener('click', () => {
      const capsule = state.capsules.find(c => c.id === el.dataset.id);
      if (capsule) { closeDrawer(); centerOnUser(capsule.lat, capsule.lng, 16); setTimeout(() => onCapsuleClick(capsule), 800); }
    });
  });
}
function setDrawerFilter(f) {
  state.drawerFilter = f;
  $$('.drawer-link').forEach(b => b.classList.remove('active'));
  const m = { all: '#navShowAll', mine: '#navShowMine', unlocked: '#navShowUnlocked' };
  $(m[f])?.classList.add('active');
  renderDrawerList();
}

// ─── Toast ────────────────────────────────────────────────────
let toastTm = null;
function showToast(msg, type = '') {
  const t = $('#toast'); if (!t) return;
  t.textContent = msg; t.className = 'toast';
  if (type) t.classList.add(`toast-${type}`);
  t.classList.remove('hidden');
  clearTimeout(toastTm);
  toastTm = setTimeout(() => {
    t.style.animation = 'toastOut 0.3s var(--ease-smooth) forwards';
    setTimeout(() => { t.classList.add('hidden'); t.style.animation = ''; }, 300);
  }, 3000);
}

// ─── Utilities ────────────────────────────────────────────────
function esc(text) { const d = document.createElement('div'); d.textContent = text; return d.innerHTML; }

// ─── Auth Events (bound at boot, before login) ───────────────
function bindAuthEvents() {
  $('#googleAuthBtn')?.addEventListener('click', handleGoogleAuth);
}

async function handleGoogleAuth() {
  const btn = $('#googleAuthBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Connecting…'; }
  try {
    await signInWithGoogle();
  } catch (err) {
    const errorEl = $('#authError');
    if (errorEl) { errorEl.textContent = err.message || 'Google sign-in failed'; errorEl.classList.remove('hidden'); }
    if (btn) { btn.disabled = false; btn.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24"><path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 01-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4"/><path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/><path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/><path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/></svg> Sign in with Google'; }
  }
}

// ─── App Events (bound after login) ───────────────────────────
function bindEvents() {

  // FAB
  $('#fab')?.addEventListener('click', openCreateModal);
  $('#closeCreateBtn')?.addEventListener('click', closeCreateModal);
  $('#createOverlay')?.addEventListener('click', (e) => { if (e.target === e.currentTarget) closeCreateModal(); });

  // Create form
  $('#createForm')?.addEventListener('submit', handleCreateSubmit);
  $('#capsuleTitle')?.addEventListener('input', updateDropBtnState);
  $('#capsuleMessage')?.addEventListener('input', (e) => {
    const cc = $('#charCount'); if (cc) cc.textContent = e.target.value.length;
    updateDropBtnState();
  });

  // Photo
  $('#photoUpload')?.addEventListener('click', () => { if (!state.imageBase64) $('#capsulePhoto')?.click(); });
  $('#capsulePhoto')?.addEventListener('change', handlePhotoSelect);
  $('#removePhoto')?.addEventListener('click', (e) => { e.stopPropagation(); removePhoto(); });

  // Drawer
  $('#menuBtn')?.addEventListener('click', openDrawer);
  $('#drawerOverlay')?.addEventListener('click', closeDrawer);
  $('#navShowAll')?.addEventListener('click', () => setDrawerFilter('all'));
  $('#navShowMine')?.addEventListener('click', () => setDrawerFilter('mine'));
  $('#navShowUnlocked')?.addEventListener('click', () => setDrawerFilter('unlocked'));
  $('#logoutBtn')?.addEventListener('click', handleLogout);

  // Locate
  $('#locateBtn')?.addEventListener('click', () => {
    state.userLat != null ? centerOnUser(state.userLat, state.userLng, 16) : tryGeolocation();
  });

  // Geo banner
  $('#geoEnableBtn')?.addEventListener('click', () => { tryGeolocation(); $('#geoBanner')?.classList.add('hidden'); });
  $('#geoDismissBtn')?.addEventListener('click', () => { $('#geoBanner')?.classList.add('hidden'); });

  // Sheet backdrop
  $('#capsuleSheet')?.addEventListener('click', (e) => { if (e.target === e.currentTarget) closeCapsuleSheet(); });

  // Escape key
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const s = $('#capsuleSheet'), o = $('#createOverlay'), d = $('#drawer');
    if (s && !s.classList.contains('hidden')) closeCapsuleSheet();
    else if (o && !o.classList.contains('hidden')) closeCreateModal();
    else if (d?.classList.contains('open')) closeDrawer();
  });
}

// ─── Service Worker ───────────────────────────────────────────
function registerSW() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(e => console.warn('[SW]', e));
}
