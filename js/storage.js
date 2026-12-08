/**
 * FocusPulse - Storage Module (Vanilla JavaScript)
 * Safely manages client-side persistence in localStorage.
 * Handles schema validation, corrupt data fallback, and version-safe local defaults.
 */

const STORAGE_KEYS = {
  USERS: 'focuspulse_users',
  CURRENT_USER: 'focuspulse_current_user',
  COURSES: 'focuspulse_courses',
  SESSIONS: 'focuspulse_sessions',
  GOALS: 'focuspulse_goals',
  GROUPS: 'focuspulse_groups',
  BADGES: 'focuspulse_badges',
  DISTRACTIONS: 'focuspulse_distractions',
  ACTIVE_TIMER: 'focuspulse_active_timer',
  PREFERENCES: 'focuspulse_preferences',
  TASKS: 'focuspulse_tasks',
  PLANNER_EVENTS: 'focuspulse_planner_events',
  NOTES: 'focuspulse_notes',
  EXAMS: 'focuspulse_exams',
  STUDY_AVAILABILITY: 'focuspulse_study_availability'
};

const STORAGE_SCHEMA_VERSION_KEY = 'focuspulse_storage_schema_version';
const STORAGE_SCHEMA_VERSION = 1;
const USER_COLLECTION_KEYS = [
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

const Storage = {
  // Generic safe getters and setters
  getData(key, defaultValue = null) {
    try {
      const data = localStorage.getItem(key);
      if (data === null) return defaultValue;
      try {
        return JSON.parse(data);
      } catch (error) {
        this.preserveCorruptData(key, data, error);
        return defaultValue;
      }
    } catch (e) {
      console.error(`[Storage] Error reading ${key}:`, e);
      return defaultValue;
    }
  },

  preserveCorruptData(key, rawValue, error) {
    try {
      const backupKey = `${key}_corrupt_backup`;
      if (localStorage.getItem(backupKey) === null) {
        localStorage.setItem(backupKey, rawValue);
      }
      console.error(`[Storage] Invalid JSON in ${key}; original data preserved as ${backupKey}.`, error);
    } catch (backupError) {
      console.error(`[Storage] Could not preserve invalid data for ${key}:`, backupError);
    }
  },

  saveData(key, value) {
    try {
      const serialized = JSON.stringify(value);
      if (typeof serialized !== 'string') {
        throw new TypeError(`Value for ${key} cannot be serialized as JSON.`);
      }
      localStorage.setItem(key, serialized);
      return true;
    } catch (e) {
      console.error(`[Storage] Error saving ${key}:`, e);
      return false;
    }
  },

  deleteData(key) {
    try {
      localStorage.removeItem(key);
      return true;
    } catch (e) {
      console.error(`[Storage] Error removing ${key}:`, e);
      return false;
    }
  },

  getCurrentUserId() {
    return this.getCurrentUser()?.id || 'guest_local';
  },

  getUserItems(key) {
    const userId = this.getCurrentUserId();
    const data = this.getData(key, []);
    return Array.isArray(data)
      ? data.filter(item => item && typeof item === 'object' && item.userId === userId)
      : [];
  },

  saveUserItems(key, items) {
    if (!Array.isArray(items)) {
      console.error(`[Storage] Refusing to save non-array user collection ${key}.`);
      return false;
    }
    const userId = this.getCurrentUserId();
    const all = this.getData(key, []);
    const otherUsers = Array.isArray(all)
      ? all.filter(item => !item || typeof item !== 'object' || item.userId !== userId)
      : [];
    return this.saveData(key, [
      ...otherUsers,
      ...items.filter(item => item && typeof item === 'object').map(item => ({ ...item, userId }))
    ]);
  },

  // Everything that belongs to the signed-in account, and nothing from other accounts on this device.
  // Used by both "Export my data" buttons (Settings and Profile).
  exportUserData() {
    const userId = this.getCurrentUserId();
    const own = (key, fallback) => {
      const map = this.getData(key, {});
      return map && typeof map === 'object' && !Array.isArray(map) && userId in map ? map[userId] : fallback;
    };
    const groups = this.getData(STORAGE_KEYS.GROUPS, []);
    return {
      exportedAt: new Date().toISOString(),
      courses: this.getUserItems(STORAGE_KEYS.COURSES),
      sessions: this.getUserItems(STORAGE_KEYS.SESSIONS),
      tasks: this.getUserItems(STORAGE_KEYS.TASKS),
      plannerEvents: this.getUserItems(STORAGE_KEYS.PLANNER_EVENTS),
      exams: this.getUserItems(STORAGE_KEYS.EXAMS),
      notes: this.getUserItems(STORAGE_KEYS.NOTES),
      badges: this.getUserItems(STORAGE_KEYS.BADGES),
      distractions: this.getUserItems(STORAGE_KEYS.DISTRACTIONS),
      groups: Array.isArray(groups) ? groups.filter(group => group?.members?.some(member => member.id === userId)) : [],
      goals: own(STORAGE_KEYS.GOALS, {}),
      availability: own(STORAGE_KEYS.STUDY_AVAILABILITY, {}),
      preferences: this.getData(STORAGE_KEYS.PREFERENCES, {})
    };
  },

  downloadUserData(fileName = 'focuspulse-data-backup.json') {
    const url = URL.createObjectURL(new Blob([JSON.stringify(this.exportUserData(), null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  },

  getActiveTimer() {
    const stored = this.getData(STORAGE_KEYS.ACTIVE_TIMER, null);
    if (!stored || typeof stored !== 'object') return null;
    const userId = this.getCurrentUserId();
    if (stored.byUser && typeof stored.byUser === 'object') {
      return stored.byUser[userId] || null;
    }
    if (stored.userId) return stored.userId === userId ? stored : null;
    if (stored.mode) {
      this.saveActiveTimer(stored);
      return stored;
    }
    return null;
  },

  saveActiveTimer(state) {
    const stored = this.getData(STORAGE_KEYS.ACTIVE_TIMER, null);
    const byUser = stored?.byUser && typeof stored.byUser === 'object'
      ? { ...stored.byUser }
      : {};
    if (stored && !stored.byUser && typeof stored === 'object' && stored.mode) {
      byUser[stored.userId || this.getCurrentUserId()] = stored;
    }
    const userId = this.getCurrentUserId();
    byUser[userId] = { ...state, userId };
    return this.saveData(STORAGE_KEYS.ACTIVE_TIMER, { version: 1, byUser });
  },

  deleteActiveTimer() {
    const stored = this.getData(STORAGE_KEYS.ACTIVE_TIMER, null);
    if (!stored || typeof stored !== 'object') return true;
    if (!stored.byUser || typeof stored.byUser !== 'object') {
      return this.deleteData(STORAGE_KEYS.ACTIVE_TIMER);
    }
    const byUser = { ...stored.byUser };
    delete byUser[this.getCurrentUserId()];
    return Object.keys(byUser).length
      ? this.saveData(STORAGE_KEYS.ACTIVE_TIMER, { version: 1, byUser })
      : this.deleteData(STORAGE_KEYS.ACTIVE_TIMER);
  },

  // Current session management
  getCurrentUser() {
    return this.getData(STORAGE_KEYS.CURRENT_USER, null);
  },

  setCurrentUser(user) {
    if (!user || typeof user !== 'object') {
      return this.deleteData(STORAGE_KEYS.CURRENT_USER);
    }
    const { password, passwordHash, passwordSalt, passwordIterations, ...safeUser } = user;
    return this.saveData(STORAGE_KEYS.CURRENT_USER, safeUser);
  },

  clearUserSession() {
    this.deleteActiveTimer();
    this.deleteData(STORAGE_KEYS.CURRENT_USER);
  },

  async createPasswordCredential(password) {
    if (!window.crypto?.subtle || !window.crypto?.getRandomValues) {
      throw new Error('Secure password storage requires a modern browser on HTTPS or localhost.');
    }
    const salt = window.crypto.getRandomValues(new Uint8Array(16));
    const iterations = 120000;
    const key = await window.crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(password),
      'PBKDF2',
      false,
      ['deriveBits']
    );
    const bits = await window.crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
      key,
      256
    );
    return {
      passwordSalt: Array.from(salt, byte => byte.toString(16).padStart(2, '0')).join(''),
      passwordHash: Array.from(new Uint8Array(bits), byte => byte.toString(16).padStart(2, '0')).join(''),
      passwordIterations: iterations
    };
  },

  async verifyPassword(password, credential) {
    if (!window.crypto?.subtle || !credential?.passwordSalt || !credential?.passwordHash ||
        !/^[0-9a-f]{32}$/i.test(credential.passwordSalt) ||
        !/^[0-9a-f]{64}$/i.test(credential.passwordHash)) {
      return false;
    }
    const iterations = Number(credential.passwordIterations);
    if (!Number.isInteger(iterations) || iterations < 100000 || iterations > 1000000) return false;
    try {
      const salt = new Uint8Array(credential.passwordSalt.match(/.{2}/g).map(byte => parseInt(byte, 16)));
      const key = await window.crypto.subtle.importKey(
        'raw',
        new TextEncoder().encode(password),
        'PBKDF2',
        false,
        ['deriveBits']
      );
      const bits = await window.crypto.subtle.deriveBits(
        { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
        key,
        256
      );
      const actual = Array.from(new Uint8Array(bits), byte => byte.toString(16).padStart(2, '0')).join('');
      let difference = 0;
      for (let index = 0; index < actual.length; index += 1) {
        difference |= actual.charCodeAt(index) ^ credential.passwordHash.charCodeAt(index);
      }
      return difference === 0;
    } catch (error) {
      console.error('[Storage] Password verification failed:', error);
      return false;
    }
  },

  async migrateLegacyCredentials() {
    const users = this.getData(STORAGE_KEYS.USERS, []);
    if (!Array.isArray(users) || !users.some(user => typeof user?.password === 'string')) return true;
    if (!window.crypto?.subtle || !window.crypto?.getRandomValues) {
      console.error('[Storage] Legacy local passwords could not be migrated: secure browser cryptography is unavailable.');
      return false;
    }
    try {
      const migrated = [];
      for (const user of users) {
        if (typeof user?.password !== 'string') {
          migrated.push(user);
          continue;
        }
        const { password, ...userRecord } = user;
        migrated.push({ ...userRecord, ...await this.createPasswordCredential(password) });
      }
      if (!this.saveData(STORAGE_KEYS.USERS, migrated)) return false;
      return true;
    } catch (error) {
      console.error('[Storage] Legacy local password migration failed:', error);
      return false;
    }
  },

  // Initialize version-safe local data without fictional student activity.
  initLocalData() {
    // Demo identities contain no authentication secrets; the demo password is
    // checked in Auth and never persisted in browser storage.
    const existingUsers = this.getData(STORAGE_KEYS.USERS, null);
    if (!Array.isArray(existingUsers) || existingUsers.length === 0) {
      const demoUsers = [
        { id: 'u_student', email: 'student@focuspulse.edu', name: 'Demo Student', role: 'Student', avatar: 'DS', demoAccount: true, createdAt: new Date().toISOString() },
        { id: 'u_alex', email: 'alex@focuspulse.edu', name: 'Alex Morgan', role: 'Student', avatar: 'AM', demoAccount: true, createdAt: new Date().toISOString() },
        { id: 'u_sarah', email: 'sarah@focuspulse.edu', name: 'Sarah Connor', role: 'Student', avatar: 'SC', demoAccount: true, createdAt: new Date().toISOString() }
      ];
      this.saveData(STORAGE_KEYS.USERS, demoUsers);
    }
    this.credentialsReady = this.migrateLegacyCredentials();

    const currentUserId = this.getCurrentUser()?.id || 'guest_local';
    const schemaVersion = Number(this.getData(STORAGE_SCHEMA_VERSION_KEY, 0)) || 0;
    if (schemaVersion < STORAGE_SCHEMA_VERSION) {
      USER_COLLECTION_KEYS.forEach(key => {
        const records = this.getData(key, null);
        if (!Array.isArray(records)) return;
        const migrated = records.map(record => (
          record && typeof record === 'object' && !record.userId
            ? { ...record, userId: currentUserId }
            : record
        ));
        if (migrated.some((record, index) => record !== records[index])) {
          this.saveData(key, migrated);
        }
      });
      this.saveData(STORAGE_SCHEMA_VERSION_KEY, STORAGE_SCHEMA_VERSION);
    }

    // Ensure core collections exist while preserving existing records.
    if (!Array.isArray(this.getData(STORAGE_KEYS.COURSES, null))) this.saveData(STORAGE_KEYS.COURSES, []);

    // Set a reasonable default goal without inventing completed activity.
    let goals = this.getData(STORAGE_KEYS.GOALS, null);
    if (!goals) {
      goals = {
        [currentUserId]: {
          dailySessionsGoal: 4, // 4 Pomodoros target per day (100 min)
          updatedAt: new Date().toISOString()
        }
      };
      this.saveData(STORAGE_KEYS.GOALS, goals);
    }

    if (!Array.isArray(this.getData(STORAGE_KEYS.SESSIONS, null))) this.saveData(STORAGE_KEYS.SESSIONS, []);
    if (!Array.isArray(this.getData(STORAGE_KEYS.GROUPS, null))) this.saveData(STORAGE_KEYS.GROUPS, []);
    if (!Array.isArray(this.getData(STORAGE_KEYS.BADGES, null))) this.saveData(STORAGE_KEYS.BADGES, []);
    if (!Array.isArray(this.getData(STORAGE_KEYS.DISTRACTIONS, null))) this.saveData(STORAGE_KEYS.DISTRACTIONS, []);
    const storedPrefs = this.getData(STORAGE_KEYS.PREFERENCES, null);
    const defaultPrefs = {
        theme: 'system',
        longBreakDuration: 15,
        soundEnabled: true,
        startSound: true,
        pauseSound: false,
        resumeSound: false,
        breakSound: true,
        completeSound: true,
        goalSound: true,
        masterVolume: 0.3,
        animationsEnabled: true,
        reduceMotion: false,
        autoStartBreaks: true,
        focusDuration: 25,
        breakDuration: 5
    };
    if (!storedPrefs || typeof storedPrefs !== 'object' || Array.isArray(storedPrefs)) {
      const prefs = defaultPrefs;
      this.saveData(STORAGE_KEYS.PREFERENCES, prefs);
    } else {
      const prefs = { ...defaultPrefs, ...storedPrefs };
      if (Object.keys(defaultPrefs).some(key => !(key in storedPrefs))) {
        this.saveData(STORAGE_KEYS.PREFERENCES, prefs);
      }
    }

    // Empty, version-safe collections for the academic workspace modules.
    [STORAGE_KEYS.TASKS, STORAGE_KEYS.PLANNER_EVENTS, STORAGE_KEYS.NOTES].forEach(key => {
      if (!Array.isArray(this.getData(key, null))) this.saveData(key, []);
    });
    if (!Array.isArray(this.getData(STORAGE_KEYS.EXAMS, null))) this.saveData(STORAGE_KEYS.EXAMS, []);
  }
};

// Initialize seed data automatically on load
Storage.initLocalData();

// Allow unit tests (Node/Jest) to import this module; browsers ignore this.
if (typeof module !== "undefined" && module.exports) { module.exports = { Storage, STORAGE_KEYS }; }
