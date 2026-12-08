/**
 * FocusPulse - Utilities Module
 * Web Audio API synthesizer, Local Timezone/Midnight handler, Toast notifications, Modal helpers.
 */

const Utils = {
  // Make user-entered text safe to put inside an HTML template (names, notes, titles).
  escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  },

  // --------------------------------------------------------------------------
  // 1. Web Audio API Synthesizer (Zero External Audio Files Required)
  // --------------------------------------------------------------------------
  audioCtx: null,

  getAudioContext() {
    if (!this.audioCtx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) {
        this.audioCtx = new AudioContextClass();
      }
    }
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume();
    }
    return this.audioCtx;
  },

  soundAllowed(effect) {
    const prefs = Storage?.getData?.(STORAGE_KEYS.PREFERENCES, {}) || {};
    return prefs.soundEnabled !== false && prefs[`${effect}Sound`] !== false;
  },

  routeSound(gain, ctx) {
    const prefs = Storage?.getData?.(STORAGE_KEYS.PREFERENCES, {}) || {};
    const master = ctx.createGain();
    master.gain.value = Math.max(0, Math.min(1, Number(prefs.masterVolume ?? 0.3)));
    gain.connect(master);
    master.connect(ctx.destination);
  },

  playControlSound(effect = 'pause') {
    try {
      if (!this.soundAllowed(effect)) return;
      const ctx = this.getAudioContext(); if (!ctx) return;
      const osc = ctx.createOscillator(), gain = ctx.createGain(), now = ctx.currentTime;
      osc.type = 'sine'; osc.frequency.setValueAtTime(effect === 'resume' ? 440 : 330, now);
      gain.gain.setValueAtTime(.001, now); gain.gain.linearRampToValueAtTime(.07, now + .025); gain.gain.exponentialRampToValueAtTime(.001, now + .16);
      osc.connect(gain); this.routeSound(gain, ctx); osc.start(now); osc.stop(now + .17);
    } catch (e) { console.warn('Control sound unavailable:', e); }
  },

  // Futuristic power-up ramp
  playActivationSound() {
    try {
      if (!this.soundAllowed('start')) return;
      const ctx = this.getAudioContext();
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      const now = ctx.currentTime;
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.35);

      gain.gain.setValueAtTime(0.01, now);
      gain.gain.linearRampToValueAtTime(0.2, now + 0.1);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

      osc.connect(gain);
      this.routeSound(gain, ctx);

      osc.start(now);
      osc.stop(now + 0.45);
    } catch (e) {
      console.warn('Audio playback prevented or unsupported:', e);
    }
  },

  // Triumphant double-chime / arpeggio chord
  playCompletionSound(effect = 'complete') {
    try {
      if (!this.soundAllowed(effect)) return;
      const ctx = this.getAudioContext();
      if (!ctx) return;

      const notes = [523.25, 659.25, 783.99, 1046.50]; // C5, E5, G5, C6 arpeggio
      notes.forEach((freq, index) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const startTime = ctx.currentTime + index * 0.12;

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, startTime);

        gain.gain.setValueAtTime(0.001, startTime);
        gain.gain.linearRampToValueAtTime(0.25, startTime + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.8);

        osc.connect(gain);
        this.routeSound(gain, ctx);

        osc.start(startTime);
        osc.stop(startTime + 0.85);
      });
    } catch (e) {
      console.warn('Audio playback prevented:', e);
    }
  },

  // Gentle recovery break bell
  playBreakSound() {
    try {
      if (!this.soundAllowed('break')) return;
      const ctx = this.getAudioContext();
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      const now = ctx.currentTime;
      osc.frequency.setValueAtTime(440, now); // A4
      osc.frequency.exponentialRampToValueAtTime(554.37, now + 0.25); // C#5

      gain.gain.setValueAtTime(0.01, now);
      gain.gain.linearRampToValueAtTime(0.18, now + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.9);

      osc.connect(gain);
      this.routeSound(gain, ctx);

      osc.start(now);
      osc.stop(now + 0.9);
    } catch (e) {
      console.warn('Audio playback error:', e);
    }
  },

  playGoalSound() {
    this.playCompletionSound('goal');
  },

  // --------------------------------------------------------------------------
  // 2. Local Timezone & Midnight Calculation (S16)
  // --------------------------------------------------------------------------
  /**
   * Generates a local date string YYYY-MM-DD.
   * Avoids toISOString() which shifts date in positive/negative timezones!
   */
  getLocalDateString(date = new Date()) {
    const d = new Date(date);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  },

  formatTime(totalSeconds) {
    const mins = Math.floor(Math.max(0, totalSeconds) / 60);
    const secs = Math.floor(Math.max(0, totalSeconds) % 60);
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  },

  formatMinutes(minutes) {
    if (!minutes || minutes <= 0) return '0m';
    const hrs = Math.floor(minutes / 60);
    const mins = minutes % 60;
    if (hrs > 0) {
      return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
    }
    return `${mins}m`;
  },

  formatDateFriendly(dateStr) {
    if (!dateStr) return '';
    const [y, m, d] = dateStr.split('-');
    const date = new Date(y, m - 1, d);
    return date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  },

  // Returns a version of a course colour that stays visible on both light and dark cards
  // (about 3:1 against each). Very dark colours are mixed with white, very light ones with black.
  // The saved course colour is never changed; this is only for drawing it.
  visibleAccent(hex, fallback = '#7F9A74') {
    if (typeof hex !== 'string' || !/^#[\da-f]{6}$/i.test(hex)) hex = fallback;
    const toRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
    const lum = rgb => {
      const [r, g, b] = rgb.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const MIN = 0.19, MAX = 0.30;
    const base = toRgb(hex);
    let rgb = base;
    const target = lum(base) < MIN ? 255 : lum(base) > MAX ? 0 : null;
    if (target === null) return hex;
    for (let t = 0.05; t <= 1; t += 0.05) {
      rgb = base.map(v => Math.round(v + (target - v) * t));
      const L = lum(rgb);
      if (L >= MIN && L <= MAX) break;
    }
    return '#' + rgb.map(v => v.toString(16).padStart(2, '0')).join('');
  },

  // Returns array of 7 local date strings for current Monday through Sunday
  getCurrentWeekDates() {
    const now = new Date();
    const dayOfWeek = now.getDay(); // 0 is Sunday, 1 is Monday
    const distanceToMonday = (dayOfWeek + 6) % 7;
    const monday = new Date(now);
    monday.setDate(now.getDate() - distanceToMonday);

    const weekDates = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      weekDates.push(this.getLocalDateString(d));
    }
    return weekDates;
  },

  // --------------------------------------------------------------------------
  // 3. Toast Notifications
  // --------------------------------------------------------------------------
  showToast(message, type = 'info', duration = 3500) {
    let container = document.querySelector('.toast-container');
    if (!container) {
      container = document.createElement('div');
      container.className = 'toast-container';
      document.body.appendChild(container);
    }

    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.setAttribute('role', type === 'error' ? 'alert' : 'status');
    toast.setAttribute('aria-live', type === 'error' ? 'assertive' : 'polite');
    
    // Icon based on type
    const icons = {
      success: '✓',
      error: '✕',
      warning: '⚠',
      info: 'ℹ'
    };

    const icon = document.createElement('span');
    icon.setAttribute('aria-hidden', 'true');
    icon.style.fontWeight = 'bold';
    icon.style.fontSize = '1.1rem';
    icon.textContent = icons[type] || '•';
    const content = document.createElement('span');
    content.textContent = String(message ?? '');
    toast.append(icon, content);

    container.appendChild(toast);

    // Trigger animation
    requestAnimationFrame(() => {
      toast.classList.add('show');
    });

    setTimeout(() => {
      toast.classList.remove('show');
      setTimeout(() => {
        if (toast.parentNode) {
          toast.parentNode.removeChild(toast);
        }
      }, 300);
    }, duration);
  },

  // --------------------------------------------------------------------------
  // 4. Modal Dialog Helpers
  // --------------------------------------------------------------------------
  openModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
      if (modal.classList.contains('active')) return;
      modal._returnFocusElement = document.activeElement;
      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      const title = modal.querySelector('.modal-title, h1, h2, h3');
      if (title) {
        if (!title.id) title.id = `${modalId}Title`;
        modal.setAttribute('aria-labelledby', title.id);
      }
      modal.classList.add('active');
      if (!modal._keyboardDialogBound) {
        modal.addEventListener('keydown', event => {
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            Utils.closeModal(modalId);
            return;
          }
          if (event.key !== 'Tab') return;

          const focusable = [...modal.querySelectorAll(
            'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )].filter(element => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden');
          if (!focusable.length) {
            event.preventDefault();
            modal.tabIndex = -1;
            modal.focus();
            return;
          }

          const first = focusable[0];
          const last = focusable[focusable.length - 1];
          if (event.shiftKey && (document.activeElement === first || !modal.contains(document.activeElement))) {
            event.preventDefault();
            last.focus();
          } else if (!event.shiftKey && (document.activeElement === last || !modal.contains(document.activeElement))) {
            event.preventDefault();
            first.focus();
          }
        });
        modal._keyboardDialogBound = true;
      }
      const focusInitialElement = () => {
        if (!modal.classList.contains('active')) return;
        if (getComputedStyle(modal).visibility !== 'visible') {
          requestAnimationFrame(focusInitialElement);
          return;
        }
        const preferredFocus = modal.querySelector('[autofocus]:not([disabled])');
        const initialFocus = preferredFocus?.getClientRects().length ? preferredFocus : [...modal.querySelectorAll(
          'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )].find(element => element.getClientRects().length > 0);
        if (initialFocus && getComputedStyle(initialFocus).visibility !== 'visible') {
          requestAnimationFrame(focusInitialElement);
          return;
        }
        if (initialFocus) initialFocus.focus();
        else {
          modal.tabIndex = -1;
          modal.focus();
        }
      };
      requestAnimationFrame(focusInitialElement);
    }
  },

  closeModal(modalId) {
    const modal = document.getElementById(modalId);
    // A dialog marked busy (for example while a file uploads) stays open until the work finishes.
    if (modal?.dataset.busy === 'true') return;
    if (modal) {
      modal.classList.remove('active');
      modal.removeAttribute('aria-modal');
      const returnFocus = modal._returnFocusElement;
      delete modal._returnFocusElement;
      if (returnFocus?.isConnected) returnFocus.focus();
    }
  }
};

// Expose on window: other scripts check window.Utils, and a top-level const is never a window property.
window.Utils = Utils;

// Allow unit tests (Node/Jest) to import this module; browsers ignore this.
if (typeof module !== "undefined" && module.exports) { module.exports = Utils; }
