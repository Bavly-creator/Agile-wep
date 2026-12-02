/**
 * FocusPulse authentication.
 *
 * Priority order for login/register:
 *   1. Supabase Auth — when window.SupabaseAuth is loaded (config.local.js present)
 *   2. Express /api/auth — when the Node server is running
 *   3. Local demo fallback — offline / Live Server demo mode
 */
const Auth = {
  apiBase: '/api/auth',

  /** True when Supabase client is configured and loaded. */
  get hasSupabase() { return Boolean(window.SupabaseAuth?.supabaseLogin); },

  isLoggedIn() { return Boolean(Storage.getCurrentUser()); },

  async requireAuth() {
    const user = Storage.getCurrentUser();
    if (!user) {
      window.location.replace('index.html');
      return false;
    }
    if (user.isGuest) return true;

    // Attempt background validation if server is present, but never boot a valid local demo session if server is offline
    try {
      const result = await this.request('/me', { method: 'GET' });
      if (result.success && result.user) {
        Storage.setCurrentUser(result.user);
      } else if (result.code === 'unauthorized') {
        Storage.clearUserSession();
        window.location.replace('index.html');
        return false;
      }
    } catch {
      // Offline / Live Server demo mode: keep existing valid user
    }
    return true;
  },

  async redirectIfAuth() {
    const user = Storage.getCurrentUser();
    if (user?.isGuest) { window.location.replace('dashboard.html'); return; }
    if (user && !user.isGuest) {
      const result = await this.request('/me', { method: 'GET' });
      if (result.success && result.user) {
        if (!Storage.setCurrentUser(result.user)) {
          Utils.showToast('Your browser could not refresh the sign-in session. Check available storage and try again.', 'error');
          return;
        }
        window.location.replace('dashboard.html');
      } else if (result.message?.includes('unavailable')) {
        window.location.replace('dashboard.html');
      } else if (result.code === 'unauthorized') {
        Storage.clearUserSession();
      }
    }
  },

  async request(path, options = {}) {
    const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
    const csrf = document.cookie.split('; ').find(cookie => cookie.startsWith('fp_csrf='))?.split('=').slice(1).join('=');
    if (csrf) headers['X-CSRF-Token'] = decodeURIComponent(csrf);
    let response;
    try {
      response = await fetch(`${this.apiBase}${path}`, { credentials: 'same-origin', ...options, headers });
    } catch {
      return { success: false, message: 'FocusPulse account service is unavailable. You can still continue as a guest.' };
    }
    const contentType = response.headers.get('content-type') || '';
    if ([404, 405, 501].includes(response.status) && !contentType.toLowerCase().includes('json')) {
      return { success: false, message: 'FocusPulse account service is unavailable. You can still continue as a guest.' };
    }
    const result = await response.json().catch(() => ({}));
    return response.ok ? { success: true, ...result } : { success: false, ...result, message: result.message || 'Something went wrong. Please try again.' };
  },

  startGuestSession() {
    const previous = Storage.getCurrentUser();
    const user = { id: 'guest_local', name: 'Guest Student', role: 'Guest', avatar: 'GS', isGuest: true, createdAt: Utils.getLocalDateString() };
    const keys = [STORAGE_KEYS.COURSES, STORAGE_KEYS.SESSIONS, STORAGE_KEYS.GROUPS, STORAGE_KEYS.BADGES, STORAGE_KEYS.DISTRACTIONS, STORAGE_KEYS.TASKS, STORAGE_KEYS.PLANNER_EVENTS, STORAGE_KEYS.NOTES, STORAGE_KEYS.EXAMS];
    keys.forEach(key => {
      const rows = Storage.getData(key, []);
      if (!Array.isArray(rows)) return;
      const migrated = rows.map(row => {
        const isGuestOwned = previous?.isGuest && row.userId === previous.id;
        if (!row.userId || isGuestOwned) return { ...row, userId: user.id, ...(Array.isArray(row.members) ? { members: row.members.map(member => member.id === previous?.id ? { ...member, id: user.id, name: user.name, role: 'Team Lead / Creator' } : member) } : {}) };
        return row;
      });
      Storage.saveData(key, migrated);
    });
    const availability = Storage.getData(STORAGE_KEYS.STUDY_AVAILABILITY, {});
    if (previous?.isGuest && availability[previous.id]) { availability[user.id] = availability[previous.id]; delete availability[previous.id]; Storage.saveData(STORAGE_KEYS.STUDY_AVAILABILITY, availability); }
    const oldUsers = Storage.getData(STORAGE_KEYS.USERS, []);
    if (Array.isArray(oldUsers)) Storage.saveData(STORAGE_KEYS.USERS, oldUsers.map(({ password, ...userRecord }) => userRecord));
    Storage.setCurrentUser(user);
    window.location.href = 'dashboard.html';
  },

  migrateGuestData(targetUser) {
    const guest = Storage.getCurrentUser();
    if (!guest?.isGuest) return true;
    if (!targetUser?.id) return false;

    const collectionKeys = [
      STORAGE_KEYS.COURSES,
      STORAGE_KEYS.SESSIONS,
      STORAGE_KEYS.GROUPS,
      STORAGE_KEYS.BADGES,
      STORAGE_KEYS.DISTRACTIONS,
      STORAGE_KEYS.TASKS,
      STORAGE_KEYS.PLANNER_EVENTS,
      STORAGE_KEYS.NOTES,
      STORAGE_KEYS.EXAMS
    ];
    const changes = [];

    const readJSON = key => {
      const raw = localStorage.getItem(key);
      if (raw === null) return null;
      try {
        return JSON.parse(raw);
      } catch (error) {
        Storage.preserveCorruptData(key, raw, error);
        throw new Error(`Guest data in ${key} could not be read safely.`);
      }
    };

    try {
      collectionKeys.forEach(key => {
        const records = readJSON(key);
        if (records === null) return;
        if (!Array.isArray(records)) throw new Error(`Guest data in ${key} has an invalid format.`);
        let changed = false;
        const migrated = records.map(record => {
          if (record?.userId !== guest.id) return record;
          changed = true;
          return {
            ...record,
            userId: targetUser.id,
            ...(Array.isArray(record.members) ? {
              members: record.members.map(member => member.id === guest.id
                ? { ...member, id: targetUser.id, name: targetUser.name, role: 'Team Lead / Creator' }
                : member)
            } : {})
          };
        });
        if (changed) changes.push([key, migrated]);
      });

      [STORAGE_KEYS.GOALS, STORAGE_KEYS.STUDY_AVAILABILITY].forEach(key => {
        const values = readJSON(key);
        if (values === null) return;
        if (!values || typeof values !== 'object' || Array.isArray(values)) {
          throw new Error(`Guest data in ${key} has an invalid format.`);
        }
        if (!Object.prototype.hasOwnProperty.call(values, guest.id)) return;
        const migrated = { ...values };
        if (!Object.prototype.hasOwnProperty.call(migrated, targetUser.id)) {
          migrated[targetUser.id] = migrated[guest.id];
        }
        delete migrated[guest.id];
        changes.push([key, migrated]);
      });
    } catch (error) {
      console.error('[Auth] Guest data could not be prepared for account transfer:', error);
      return false;
    }

    const snapshots = changes.map(([key]) => [key, localStorage.getItem(key)]);
    let savedCount = 0;
    for (const [key, value] of changes) {
      if (!Storage.saveData(key, value)) {
        snapshots.slice(0, savedCount).forEach(([savedKey, raw]) => {
          try {
            if (raw === null) localStorage.removeItem(savedKey);
            else localStorage.setItem(savedKey, raw);
          } catch (error) {
            console.error(`[Auth] Could not roll back guest data in ${savedKey}:`, error);
          }
        });
        return false;
      }
      savedCount += 1;
    }
    return true;
  },

  async register(email, password, confirmPassword) {
    if (password !== confirmPassword) return { success: false, message: 'The passwords do not match.' };
    if (password.length < 8) {
      return { success: false, message: 'Password must be at least 8 characters.' };
    }
    const cleanEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) return { success: false, message: 'Enter a valid email address.' };

    // ── 1. Supabase Auth ────────────────────────────────────────────────────
    if (this.hasSupabase) {
      return window.SupabaseAuth.supabaseRegister(cleanEmail, password);
    }

    // ── 2. Express server ───────────────────────────────────────────────────
    const serverResult = await this.request('/register', { method: 'POST', body: JSON.stringify({ email: cleanEmail, password }) });
    if (serverResult.success) return serverResult;
    if (!serverResult.message?.includes('unavailable')) return serverResult;

    // ── 3. Local demo fallback ───────────────────────────────────────────────
    const users = Storage.getData(STORAGE_KEYS.USERS, []);
    if (users.some(u => u.email?.toLowerCase() === cleanEmail)) {
      return { success: false, message: 'An account with this email already exists.' };
    }

    const userName = cleanEmail.split('@')[0].replace(/[._]/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
    let credential;
    try {
      credential = await Storage.createPasswordCredential(password);
    } catch (error) {
      console.error('[Auth] Local password credential could not be created:', error);
      return { success: false, message: error.message || 'Secure local registration is unavailable in this browser.' };
    }
    const newUser = {
      id: 'u_' + Date.now(),
      email: cleanEmail,
      name: userName,
      role: 'Student',
      avatar: userName.substring(0, 2).toUpperCase(),
      createdAt: new Date().toISOString(),
      ...credential
    };
    users.push(newUser);
    if (!Storage.saveData(STORAGE_KEYS.USERS, users)) {
      return { success: false, message: 'Your account could not be saved in this browser. Check available storage and try again.' };
    }
    const safeUser = { id: newUser.id, email: newUser.email, name: newUser.name, role: newUser.role, avatar: newUser.avatar };
    if (!this.migrateGuestData(safeUser)) {
      return { success: false, message: 'Your account was created, but your guest study data could not be transferred. Sign in again to retry the transfer.' };
    }
    if (!Storage.setCurrentUser(safeUser)) {
      return { success: false, message: 'Your account was created, but this browser could not save the sign-in session. Please sign in again.' };
    }

    return { success: true, message: 'Account created successfully (Local Demo Mode).', user: safeUser, needsVerification: false };
  },

  async login(email, password) {
    const cleanEmail = email.trim().toLowerCase();

    // ── 1. Supabase Auth (when configured) ──────────────────────────────────
    if (this.hasSupabase) {
      return window.SupabaseAuth.supabaseLogin(cleanEmail, password);
    }

    // ── 2. Express server ───────────────────────────────────────────────────
    const serverResult = await this.request('/login', { method: 'POST', body: JSON.stringify({ email: cleanEmail, password }) });
    if (serverResult.success && serverResult.user) {
      const previous = Storage.getCurrentUser();
      if (previous?.isGuest) {
        [STORAGE_KEYS.COURSES, STORAGE_KEYS.SESSIONS, STORAGE_KEYS.GROUPS, STORAGE_KEYS.BADGES, STORAGE_KEYS.DISTRACTIONS, STORAGE_KEYS.TASKS, STORAGE_KEYS.PLANNER_EVENTS, STORAGE_KEYS.NOTES, STORAGE_KEYS.EXAMS].forEach(key => {
          const records = Storage.getData(key, []);
          if (!Array.isArray(records)) return;
          Storage.saveData(key, records.map(record => record.userId === previous.id ? { ...record, userId: serverResult.user.id, ...(Array.isArray(record.members) ? { members: record.members.map(member => member.id === previous.id ? { ...member, id: serverResult.user.id, name: serverResult.user.name, role: 'Team Lead / Creator' } : member) } : {}) } : record));
        });
        const goals = Storage.getData(STORAGE_KEYS.GOALS, {});
        if (goals[previous.id]) { goals[serverResult.user.id] = goals[previous.id]; delete goals[previous.id]; Storage.saveData(STORAGE_KEYS.GOALS, goals); }
        const availability = Storage.getData(STORAGE_KEYS.STUDY_AVAILABILITY, {});
        if (availability[previous.id]) { availability[serverResult.user.id] = availability[previous.id]; delete availability[previous.id]; Storage.saveData(STORAGE_KEYS.STUDY_AVAILABILITY, availability); }
      }
      if (!Storage.setCurrentUser(serverResult.user)) {
        return { success: false, message: 'You signed in, but this browser could not save the sign-in session. Check available storage and try again.' };
      }
      return serverResult;
    }
    if (!serverResult.message?.includes('unavailable')) return serverResult;

    // ── 3. Local demo fallback ───────────────────────────────────────────────
    const credentialsReady = await Storage.credentialsReady;
    if (!credentialsReady) {
      return { success: false, message: 'Local credentials could not be migrated securely. Use the account service or continue as a guest.' };
    }
    const users = Storage.getData(STORAGE_KEYS.USERS, []);
    const localUser = users.find(u => u.email?.toLowerCase() === cleanEmail);
    if (localUser) {
      const demoPasswordIsValid = localUser.demoAccount && password === 'StudyHard123!';
      const storedPasswordIsValid = localUser.passwordHash
        ? await Storage.verifyPassword(password, localUser)
        : false;
      if (!demoPasswordIsValid && !storedPasswordIsValid) {
        return { success: false, message: 'Invalid password. Try again or use StudyHard123!' };
      }
      const previous = Storage.getCurrentUser();
      if (previous?.isGuest) {
        const collectionKeys = [STORAGE_KEYS.COURSES, STORAGE_KEYS.SESSIONS, STORAGE_KEYS.GROUPS, STORAGE_KEYS.BADGES, STORAGE_KEYS.DISTRACTIONS, STORAGE_KEYS.TASKS, STORAGE_KEYS.PLANNER_EVENTS, STORAGE_KEYS.NOTES, STORAGE_KEYS.EXAMS];
        collectionKeys.forEach(key => {
          const records = Storage.getData(key, []);
          if (!Array.isArray(records)) return;
          Storage.saveData(key, records.map(record => record.userId === previous.id
            ? {
                ...record,
                userId: localUser.id,
                ...(Array.isArray(record.members) ? {
                  members: record.members.map(member => member.id === previous.id
                    ? { ...member, id: localUser.id, name: localUser.name, role: 'Team Lead / Creator' }
                    : member)
                } : {})
              }
            : record));
        });
        const goals = Storage.getData(STORAGE_KEYS.GOALS, {});
        if (goals[previous.id] && !goals[localUser.id]) {
          goals[localUser.id] = goals[previous.id];
          delete goals[previous.id];
          Storage.saveData(STORAGE_KEYS.GOALS, goals);
        }
        const availability = Storage.getData(STORAGE_KEYS.STUDY_AVAILABILITY, {});
        if (availability[previous.id] && !availability[localUser.id]) {
          availability[localUser.id] = availability[previous.id];
          delete availability[previous.id];
          Storage.saveData(STORAGE_KEYS.STUDY_AVAILABILITY, availability);
        }
      }
      const safeUser = { id: localUser.id, email: localUser.email, name: localUser.name, role: localUser.role || 'Student', avatar: localUser.avatar || 'ST' };
      if (!Storage.setCurrentUser(safeUser)) {
        return { success: false, message: 'This browser could not save your sign-in session. Check available storage and try again.' };
      }
      return { success: true, user: safeUser, message: 'Logged in (Local Demo Mode)' };
    }

    // Demo default student account
    if ((cleanEmail === 'student@focuspulse.edu' || cleanEmail === 'demo@focuspulse.edu') && password === 'StudyHard123!') {
      const safeUser = { id: 'u_student', email: cleanEmail, name: 'Demo Student', role: 'Student', avatar: 'DS' };
      if (!Storage.setCurrentUser(safeUser)) {
        return { success: false, message: 'This browser could not save the sign-in session. Check available storage and try again.' };
      }
      return { success: true, user: safeUser };
    }

    return {
      success: false,
      message: serverResult.message && !serverResult.message.includes('unavailable')
        ? serverResult.message
        : 'Invalid email or password. Check your details and try again.'
    };
  },

  async logout() {
    await this.request('/logout', { method: 'POST', body: '{}' });
    Storage.clearUserSession();
    window.location.href = 'index.html';
  },

  async resetPassword(email) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return { success: false, message: 'Enter a valid email address.' };
    return this.request('/forgot-password', { method: 'POST', body: JSON.stringify({ email: email.trim() }) });
  },

  async completePasswordReset(token, password, confirmPassword) {
    if (password !== confirmPassword) return { success: false, message: 'The passwords do not match.' };
    if (password.length < 10 || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/\d/.test(password)) return { success: false, message: 'Use at least 10 characters, including uppercase, lowercase, and a number.' };
    return this.request('/reset-password', { method: 'POST', body: JSON.stringify({ token, password }) });
  }
};
