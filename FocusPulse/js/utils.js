/**
 * FocusPulse - Utilities Module
 * Web Audio API synthesizer, Local Timezone/Midnight handler, Toast notifications, Modal helpers.
 */

const Utils = {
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
  confirmDialogSequence: 0,

  confirmDialog(message, options = {}) {
    return new Promise(resolve => {
      const dialog = document.createElement('dialog');
      const title = document.createElement('h2');
      const description = document.createElement('p');
      const actions = document.createElement('div');
      const cancelButton = document.createElement('button');
      const confirmButton = document.createElement('button');
      const sequence = ++this.confirmDialogSequence;
      const returnFocus = document.activeElement;
      let resolved = false;

      title.id = `focuspulse-confirm-title-${sequence}`;
      title.textContent = options.title || 'Please confirm';
      description.id = `focuspulse-confirm-description-${sequence}`;
      description.textContent = String(message ?? '');
      actions.className = 'quick-capture-actions';
      cancelButton.type = 'button';
      cancelButton.className = 'sage-btn';
      cancelButton.textContent = options.cancelLabel || 'Cancel';
      confirmButton.type = 'button';
      confirmButton.className = 'sage-btn primary';
      confirmButton.textContent = options.confirmLabel || 'Continue';
      dialog.className = 'quick-capture-dialog confirm-dialog';
      dialog.setAttribute('aria-labelledby', title.id);
      dialog.setAttribute('aria-describedby', description.id);
      cancelButton.setAttribute('autofocus', '');
      actions.append(cancelButton, confirmButton);
      dialog.append(title, description, actions);

      const finish = confirmed => {
        if (resolved) return;
        resolved = true;
        dialog.remove();
        if (returnFocus?.isConnected) returnFocus.focus();
        resolve(confirmed);
      };

      dialog.addEventListener('close', () => finish(dialog.returnValue === 'confirm'));
      dialog.addEventListener('keydown', event => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        dialog.close('cancel');
      });
      dialog.addEventListener('click', event => {
        if (event.target === dialog) dialog.close('cancel');
      });
      cancelButton.addEventListener('click', () => dialog.close('cancel'));
      confirmButton.addEventListener('click', () => dialog.close('confirm'));

      if (typeof dialog.showModal !== 'function') {
        this.showToast('This browser does not support confirmation dialogs. No changes were made.', 'error');
        finish(false);
        return;
      }

      document.body.append(dialog);
      try {
        dialog.showModal();
        cancelButton.focus();
      } catch (error) {
        console.error('Could not open confirmation dialog:', error);
        this.showToast('The confirmation dialog could not be opened. No changes were made.', 'error');
        finish(false);
      }
    });
  },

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
    if (modal) {
      modal.classList.remove('active');
      modal.removeAttribute('aria-modal');
      const returnFocus = modal._returnFocusElement;
      delete modal._returnFocusElement;
      if (returnFocus?.isConnected) returnFocus.focus();
    }
  }
};
