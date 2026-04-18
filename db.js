// db.js — Supabase data layer for Time Capsule
// Replaces the old IndexedDB implementation with real-time cloud storage.

import { sb } from './supabase.js';

// ─── Capsules ─────────────────────────────────────────────────

/**
 * Fetch all capsules from the database.
 */
export async function getAllCapsules() {
  const { data, error } = await sb
    .from('capsules')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

/**
 * Insert a new capsule.
 */
export async function addCapsule({ user_id, title, message, image_url, lat, lng }) {
  const { data, error } = await sb
    .from('capsules')
    .insert({ user_id, title, message, image_url, lat, lng })
    .select()
    .single();
  if (error) throw error;
  return data;
}

/**
 * Delete a capsule by ID (RLS ensures only owner can delete).
 */
export async function deleteCapsule(id) {
  const { error } = await sb.from('capsules').delete().eq('id', id);
  if (error) throw error;
}

// ─── Memories ─────────────────────────────────────────────────

/**
 * Fetch all memories for a capsule.
 */
export async function getMemories(capsuleId) {
  const { data, error } = await sb
    .from('memories')
    .select('*')
    .eq('capsule_id', capsuleId)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return data || [];
}

/**
 * Add a memory to a capsule.
 */
export async function addMemory(capsuleId, userId, text) {
  const { data, error } = await sb
    .from('memories')
    .insert({ capsule_id: capsuleId, user_id: userId, text })
    .select()
    .single();
  if (error) throw error;
  return data;
}

// ─── Unlocks ──────────────────────────────────────────────────

/**
 * Get all capsule IDs the user has unlocked.
 */
export async function getUserUnlocks(userId) {
  const { data, error } = await sb
    .from('unlocks')
    .select('capsule_id')
    .eq('user_id', userId);
  if (error) throw error;
  return (data || []).map(r => r.capsule_id);
}

/**
 * Record that a user has unlocked a capsule.
 */
export async function recordUnlock(capsuleId, userId) {
  const { error } = await sb
    .from('unlocks')
    .insert({ capsule_id: capsuleId, user_id: userId });
  // Ignore duplicate key error (user already unlocked this capsule)
  if (error && error.code !== '23505') throw error;
}

// ─── Real-time Subscriptions ──────────────────────────────────

/**
 * Subscribe to real-time changes on the capsules table.
 * Callback receives the payload with eventType and new/old records.
 */
export function subscribeToCapsules(callback) {
  return sb
    .channel('capsules-realtime')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'capsules' }, callback)
    .subscribe();
}

/**
 * Subscribe to real-time changes on the memories table.
 */
export function subscribeToMemories(callback) {
  return sb
    .channel('memories-realtime')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'memories' }, callback)
    .subscribe();
}
