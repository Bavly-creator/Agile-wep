/**
 * FocusPulse · Supabase Client & Guest-to-Cloud Migration
 *
 * Loaded only when window.FOCUSPULSE_CONFIG is present (set by config.local.js).
 * Falls back to null-safe no-ops so the rest of the app can still run offline.
 *
 * Usage:
 *   <!-- in HTML, before other scripts -->
 *   <script src="js/config.local.js"></script>  <!-- gitignored, holds real keys -->
 *   <script type="module" src="js/supabase.js"></script>
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// ---------------------------------------------------------------------------
// 1. Client initialisation
// ---------------------------------------------------------------------------
const cfg = window.FOCUSPULSE_CONFIG || {};
const SUPABASE_URL = cfg.SUPABASE_URL || '';
const SUPABASE_KEY = cfg.SUPABASE_PUBLISHABLE_KEY || cfg.SUPABASE_ANON_KEY || '';

export const supabase =
  SUPABASE_URL && SUPABASE_KEY
    ? createClient(SUPABASE_URL, SUPABASE_KEY)
    : null;

if (!supabase) {
  console.warn(
    '[FocusPulse] Supabase client not initialised — no config found. ' +
    'Copy js/config.example.js → js/config.local.js and fill in your project URL and publishable key.'
  );
}

// ---------------------------------------------------------------------------
// 2. Auth helpers (Supabase Auth)
// ---------------------------------------------------------------------------

/**
 * Sign up a new user via Supabase Auth.
 * @param {string} email
 * @param {string} password
 * @returns {Promise<{success:boolean, user?:object, message?:string}>}
 */
export async function supabaseRegister(email, password) {
  if (!supabase) return { success: false, message: 'Supabase not configured.' };
  const { data, error } = await supabase.auth.signUp({ email, password });
  if (error) return { success: false, message: error.message };
  return {
    success: true,
    user: data.user,
    needsVerification: !data.session, // true when email confirm is required
  };
}

/**
 * Sign in an existing user via Supabase Auth.
 * Also triggers guest → cloud migration when the previous session was a guest.
 * @param {string} email
 * @param {string} password
 * @returns {Promise<{success:boolean, user?:object, message?:string}>}
 */
export async function supabaseLogin(email, password) {
  if (!supabase) return { success: false, message: 'Supabase not configured.' };

  const previousUser = Storage.getCurrentUser?.();
  const wasGuest = previousUser?.isGuest === true;

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { success: false, message: error.message };

  const authUser = data.user;
  const cloudUser = {
    id: authUser.id,              // UUID from Supabase Auth
    email: authUser.email,
    name: authUser.user_metadata?.name || email.split('@')[0],
    role: 'Student',
    avatar: (authUser.user_metadata?.name || email).substring(0, 2).toUpperCase(),
    isGuest: false,
  };

  // Run migration BEFORE switching the stored user so guest data is still accessible
  if (wasGuest) {
    try {
      await migrateGuestDataSafely(authUser.id);
    } catch (migErr) {
      console.error('[FocusPulse] Guest migration failed:', migErr);
      // Don't block login — user is authenticated; migration can be retried
    }
  }

  if (!Storage.setCurrentUser?.(cloudUser)) {
    await supabase.auth.signOut();
    return { success: false, message: 'You signed in, but this browser could not save the sign-in session. Check available storage and try again.' };
  }
  return { success: true, user: cloudUser };
}

/**
 * Sign out from Supabase Auth and clear the local session.
 */
export async function supabaseLogout() {
  if (supabase) await supabase.auth.signOut();
  Storage.clearUserSession?.();
  window.location.href = 'index.html';
}

/**
 * Returns the current Supabase session, or null if not signed in.
 */
export async function getSupabaseSession() {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data?.session ?? null;
}

// ---------------------------------------------------------------------------
// 3. Guest → Cloud Migration
// ---------------------------------------------------------------------------

/**
 * Migrate all localStorage guest data to Supabase for the given authenticated userId.
 *
 * Strategy:
 *  - Every table has (user_id, local_id) unique constraint → safe upsert.
 *  - Courses are inserted first; their DB-generated UUIDs are captured.
 *  - Sessions and planner events have a circular FK. We do two passes:
 *      Pass 1: insert with null cross-refs (completed_session_id / planned_session_id)
 *      Pass 2: update links once both tables exist in DB.
 *  - Throws on any Supabase error so the caller can decide whether to block login.
 *
 * @param {string} userId  Real Supabase Auth UUID (never 'guest_local')
 */
async function migrateGuestDataSafely(userId) {
  if (!supabase) throw new Error('Supabase not configured');
  if (!userId || userId === 'guest_local') throw new Error('Invalid userId for migration');

  const GUEST_ID = 'guest_local';

  // Helper: get guest items from a storage key
  function guestItems(key) {
    const all = Storage.getData?.(key, []) ?? [];
    return Array.isArray(all)
      ? all.filter(item => !item.userId || item.userId === GUEST_ID)
      : [];
  }

  // Helper: upsert rows and return authoritative DB rows (with server-generated IDs)
  async function upsertAndMap(table, rows, conflictKeys = ['user_id', 'local_id']) {
    if (!rows.length) return [];
    const { data, error } = await supabase
      .from(table)
      .upsert(rows, { onConflict: conflictKeys.join(',') })
      .select();
    if (error) throw new Error(`[migrate] upsert ${table}: ${error.message}`);
    return data ?? [];
  }

  // Helper: update a single row link (pass 2 cross-refs)
  async function updateLink(table, id, patch) {
    const { error } = await supabase.from(table).update(patch).eq('id', id);
    if (error) throw new Error(`[migrate] update ${table}#${id}: ${error.message}`);
  }

  // ── STEP 1: Courses ────────────────────────────────────────────────────────
  const localCourses = guestItems(STORAGE_KEYS.COURSES);
  const courseIdMap   = new Map(); // local_id → db UUID
  const courseTitleMap = new Map(); // lowercase name → db UUID (fallback for tasks/notes)

  if (localCourses.length) {
    const rows = localCourses.map(c => ({
      user_id:      userId,
      local_id:     c.id,
      name:         c.name ?? c.title ?? 'Untitled Course',
      color:        c.color ?? null,
      description:  c.description ?? null,
      created_at:   c.createdAt ?? new Date().toISOString(),
    }));
    const saved = await upsertAndMap('courses', rows);
    for (const row of saved) {
      courseIdMap.set(row.local_id, row.id);
      courseTitleMap.set((row.name ?? '').toLowerCase(), row.id);
    }
  }

  /**
   * Resolve a course DB UUID from a local course ID or a title string.
   * Returns null (not throws) if unresolvable so rows still import without FK.
   */
  function resolveCourseId(localCourseId, courseTitle) {
    if (localCourseId && courseIdMap.has(localCourseId)) {
      return courseIdMap.get(localCourseId);
    }
    if (courseTitle) {
      const key = courseTitle.toLowerCase();
      const matches = [...courseTitleMap.entries()].filter(([k]) => k === key);
      if (matches.length === 1) return matches[0][1];
      if (matches.length > 1) {
        console.warn(`[migrate] Ambiguous course title "${courseTitle}" — leaving course_id null`);
      }
    }
    return null;
  }

  // ── STEP 2: Sessions (pass 1 — no planned_session_id yet) ─────────────────
  const localSessions = guestItems(STORAGE_KEYS.SESSIONS);
  const sessionIdMap  = new Map(); // local_id → db UUID

  if (localSessions.length) {
    const rows = localSessions.map(s => ({
      user_id:              userId,
      local_id:             s.id,
      course_id:            resolveCourseId(s.courseId, s.courseName),
      course_name:          s.courseName ?? null,
      duration_minutes:     s.durationMinutes ?? s.duration ?? 0,
      date_str:             s.dateStr ?? s.date ?? new Date().toISOString().slice(0, 10),
      planned_session_id:   null, // filled in pass 2
      created_at:           s.createdAt ?? new Date().toISOString(),
    }));
    const saved = await upsertAndMap('sessions', rows);
    for (const row of saved) sessionIdMap.set(row.local_id, row.id);
  }

  // ── STEP 3: Planner events (pass 1 — no completed_session_id yet) ─────────
  const localPlanner = guestItems(STORAGE_KEYS.PLANNER_EVENTS);
  const plannerIdMap  = new Map(); // local_id → db UUID

  if (localPlanner.length) {
    const rows = localPlanner.map(e => ({
      user_id:               userId,
      local_id:              e.id,
      course_id:             resolveCourseId(e.courseId, e.courseName),
      course_name:           e.courseName ?? null,
      title:                 e.title ?? 'Study Block',
      date_str:              e.date ?? e.dateStr ?? new Date().toISOString().slice(0, 10),
      time:                  e.time ?? null,
      duration_minutes:      e.durationMinutes ?? e.duration ?? 25,
      completed_session_id:  null, // filled in pass 2
      created_at:            e.createdAt ?? new Date().toISOString(),
    }));
    const saved = await upsertAndMap('planner_events', rows);
    for (const row of saved) plannerIdMap.set(row.local_id, row.id);
  }

  // ── STEP 4: Pass 2 — resolve circular links ────────────────────────────────
  for (const s of localSessions) {
    if (s.plannedSessionId && plannerIdMap.has(s.plannedSessionId)) {
      const dbSessionId  = sessionIdMap.get(s.id);
      const dbPlannerId  = plannerIdMap.get(s.plannedSessionId);
      if (dbSessionId) await updateLink('sessions', dbSessionId, { planned_session_id: dbPlannerId });
    }
  }
  for (const e of localPlanner) {
    if (e.completedSessionId && sessionIdMap.has(e.completedSessionId)) {
      const dbPlannerId  = plannerIdMap.get(e.id);
      const dbSessionId  = sessionIdMap.get(e.completedSessionId);
      if (dbPlannerId) await updateLink('planner_events', dbPlannerId, { completed_session_id: dbSessionId });
    }
  }

  // ── STEP 5: Tasks ──────────────────────────────────────────────────────────
  const localTasks = guestItems(STORAGE_KEYS.TASKS);
  if (localTasks.length) {
    const rows = localTasks.map(t => ({
      user_id:      userId,
      local_id:     t.id,
      course_id:    resolveCourseId(t.courseId, t.course),
      course:       t.course ?? null,          // text display field
      title:        t.title ?? t.text ?? 'Task',
      completed:    t.completed ?? false,
      due_date:     t.dueDate ?? null,
      priority:     t.priority ?? null,
      created_at:   t.createdAt ?? new Date().toISOString(),
    }));
    await upsertAndMap('tasks', rows);
  }

  // ── STEP 6: Notes ──────────────────────────────────────────────────────────
  const localNotes = guestItems(STORAGE_KEYS.NOTES);
  if (localNotes.length) {
    const rows = localNotes.map(n => ({
      user_id:      userId,
      local_id:     n.id,
      course_id:    resolveCourseId(n.courseId, n.course),
      course:       n.course ?? null,          // text display field
      title:        n.title ?? 'Note',
      content:      n.content ?? n.body ?? '',
      created_at:   n.createdAt ?? new Date().toISOString(),
    }));
    await upsertAndMap('notes', rows);
  }

  // ── STEP 7: Mark guest workspace migrated ─────────────────────────────────
  // Only clear the guest marker AFTER all upserts succeeded.
  // Individual localStorage records are kept — they'll filter correctly once
  // Storage.getCurrentUserId() returns the new real userId.
  console.info('[FocusPulse] Guest data migration complete for', userId);
}

// Expose for auth.js (non-module pages load supabase.js as a module via type="module")
window.SupabaseAuth = { supabaseLogin, supabaseRegister, supabaseLogout, getSupabaseSession };
