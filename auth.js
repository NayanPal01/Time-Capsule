// auth.js — Supabase Authentication helpers

import { sb } from './supabase.js';

/**
 * Sign up with email and password.
 */
export async function signUp(email, password, name = '') {
  const { data, error } = await sb.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: name || email.split('@')[0] }
    }
  });
  if (error) throw error;
  return data;
}

/**
 * Sign in with email and password.
 */
export async function signIn(email, password) {
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}

/**
 * Sign in with Google OAuth (redirect flow).
 */
export async function signInWithGoogle() {
  const { error } = await sb.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: window.location.origin
    }
  });
  if (error) throw error;
}

/**
 * Sign out the current user.
 */
export async function signOut() {
  const { error } = await sb.auth.signOut();
  if (error) throw error;
}

/**
 * Get the current session (null if not logged in).
 */
export async function getSession() {
  const { data: { session } } = await sb.auth.getSession();
  return session;
}

/**
 * Get the current user from the session.
 */
export async function getUser() {
  const session = await getSession();
  return session?.user || null;
}

/**
 * Listen for auth state changes (login/logout).
 */
export function onAuthChange(callback) {
  return sb.auth.onAuthStateChange((_event, session) => {
    callback(session);
  });
}
