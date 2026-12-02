/**
 * FocusPulse · Signature Interactive Study Lamp & Auth Controller
 * Manages the interactive desk lamp state, audio feedback, and unified auth tab switching.
 */

(function () {
  'use strict';

  // 1. Web Audio Synthesizer for mechanical lamp switch click
  function playLampToggleSound(isTurningOn) {
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      const ctx = new AudioContextClass();
      if (ctx.state === 'suspended') {
        ctx.resume();
      }

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(isTurningOn ? 2400 : 1800, ctx.currentTime);

      osc.type = isTurningOn ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(isTurningOn ? 1400 : 980, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(isTurningOn ? 420 : 260, ctx.currentTime + 0.045);

      gain.gain.setValueAtTime(0.25, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.045);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);

      osc.start();
      osc.stop(ctx.currentTime + 0.05);
    } catch (e) {
      // AudioContext unavailable or blocked by policy
    }
  }

  // 2. Initialize Lamp State
  function initDeskLamp() {
    const storyContainer = document.querySelector('.auth-story');
    if (!storyContainer) return;

    const pullCord = document.getElementById('lampPullCord');
    const baseSwitch = document.getElementById('lampBaseSwitch');
    const hintBtn = document.getElementById('lampInteractionHint');
    const statusText = document.getElementById('lampStatusText');

    // Retrieve saved state, default to 'on'
    const savedState = localStorage.getItem('focuspulse_lamp_state') || 'on';
    setLampState(savedState === 'on', false);

    function setLampState(isOn, playSound = true) {
      if (isOn) {
        storyContainer.classList.remove('lamp-off');
        storyContainer.classList.add('lamp-on');
        localStorage.setItem('focuspulse_lamp_state', 'on');
        if (statusText) statusText.textContent = 'Lamp On · Pull cord or click switch to toggle';
        if (pullCord) pullCord.setAttribute('aria-checked', 'true');
        if (baseSwitch) baseSwitch.setAttribute('aria-checked', 'true');
      } else {
        storyContainer.classList.remove('lamp-on');
        storyContainer.classList.add('lamp-off');
        localStorage.setItem('focuspulse_lamp_state', 'off');
        if (statusText) statusText.textContent = 'Lamp Off · Click cord to illuminate';
        if (pullCord) pullCord.setAttribute('aria-checked', 'false');
        if (baseSwitch) baseSwitch.setAttribute('aria-checked', 'false');
      }

      if (playSound) {
        playLampToggleSound(isOn);
      }
    }

    function toggleLamp() {
      const isCurrentlyOn = !storyContainer.classList.contains('lamp-off');
      setLampState(!isCurrentlyOn, true);
    }

    if (pullCord) {
      pullCord.addEventListener('click', (e) => {
        e.preventDefault();
        toggleLamp();
      });
      pullCord.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          toggleLamp();
        }
      });
    }

    if (baseSwitch) {
      baseSwitch.addEventListener('click', (e) => {
        e.preventDefault();
        toggleLamp();
      });
      baseSwitch.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          toggleLamp();
        }
      });
    }

    if (hintBtn) {
      hintBtn.addEventListener('click', (e) => {
        e.preventDefault();
        toggleLamp();
      });
    }
  }

  // 3. Tab Switcher between Sign In and Create Account
  function initAuthTabs() {
    const tabSignIn = document.getElementById('tabSignIn');
    const tabRegister = document.getElementById('tabRegister');
    const loginSection = document.getElementById('loginSection');
    const registerSection = document.getElementById('registerSection');

    if (!tabSignIn || !tabRegister || !loginSection || !registerSection) return;

    function switchView(view) {
      if (view === 'register') {
        tabSignIn.classList.remove('active');
        tabSignIn.setAttribute('aria-selected', 'false');
        tabRegister.classList.add('active');
        tabRegister.setAttribute('aria-selected', 'true');

        loginSection.hidden = true;
        registerSection.hidden = false;
        document.title = 'Create an account · FocusPulse';
      } else {
        tabRegister.classList.remove('active');
        tabRegister.setAttribute('aria-selected', 'false');
        tabSignIn.classList.add('active');
        tabSignIn.setAttribute('aria-selected', 'true');

        registerSection.hidden = true;
        loginSection.hidden = false;
        document.title = 'Sign in · FocusPulse';
      }
    }

    tabSignIn.addEventListener('click', (e) => {
      e.preventDefault();
      switchView('login');
      if (location.pathname.endsWith('register.html')) {
        history.replaceState(null, '', 'login.html');
      }
    });

    tabRegister.addEventListener('click', (e) => {
      e.preventDefault();
      switchView('register');
      if (location.pathname.endsWith('login.html')) {
        history.replaceState(null, '', 'register.html');
      }
    });

    // Check query params or current page to set initial view
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('mode') === 'register' || window.location.pathname.endsWith('register.html')) {
      switchView('register');
    } else {
      switchView('login');
    }
  }

  // Auto-init on DOM ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      initDeskLamp();
      initAuthTabs();
    });
  } else {
    initDeskLamp();
    initAuthTabs();
  }
})();
