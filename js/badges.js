/**
 * FocusPulse - Badges & Achievements Module
 * Implements S18: Badges for streak milestones (3-day, 7-day, 30-day) & productivity.
 * Evaluates conditions automatically, prevents duplicates, and triggers unlock notifications.
 */

const Badges = {
  DEFINITIONS: [
    { id: 'bdg_first_session', title: 'First Focus', description: 'Complete your first focus session.', icon: '◉' },
    { id: 'bdg_streak_3', title: 'Finding a Rhythm', description: 'Build a three-day study streak.', icon: '✦' },
    { id: 'bdg_streak_7', title: 'Steady Practice', description: 'Build a seven-day study streak.', icon: '✧' },
    { id: 'bdg_streak_30', title: 'A Month of Focus', description: 'Build a thirty-day study streak.', icon: '◇' },
    { id: 'bdg_century', title: 'The First Hundred', description: 'Complete 100 minutes of focused study.', icon: '◷' },
    { id: 'bdg_team', title: 'Better Together', description: 'Join or create a study group.', icon: '⌂' }
  ],

  getAll() {
    const saved = Storage.getUserItems(STORAGE_KEYS.BADGES);
    return this.DEFINITIONS.map(definition => ({
      ...definition,
      ...saved.find(badge => badge.id === definition.id)
    }));
  },

  // S18: Automatically evaluate and award badges for the user
  evaluate(userId) {
    if (!userId) {
      const user = Storage.getCurrentUser();
      if (!user) return [];
      userId = user.id;
    }

    const currentUser = Storage.getCurrentUser();
    if (!currentUser || currentUser.id !== userId) return [];

    const badges = this.getAll();
    const streakData = Streaks.calculate();
    const historySummary = History.getSummaryStats();
    const userGroups = Groups.getUserGroups();
    const newUnlocked = [];

    badges.forEach(badge => {
      if (badge.unlocked) return; // Already unlocked

      let shouldUnlock = false;

      switch (badge.id) {
        case 'bdg_first_session':
          if (historySummary.totalCompletedSessions >= 1) shouldUnlock = true;
          break;
        case 'bdg_streak_3':
          if (streakData.currentStreak >= 3 || streakData.longestStreak >= 3) shouldUnlock = true;
          break;
        case 'bdg_streak_7':
          if (streakData.currentStreak >= 7 || streakData.longestStreak >= 7) shouldUnlock = true;
          break;
        case 'bdg_streak_30':
          if (streakData.currentStreak >= 30 || streakData.longestStreak >= 30) shouldUnlock = true;
          break;
        case 'bdg_century':
          if (historySummary.totalCompletedMinutes >= 100) shouldUnlock = true;
          break;
        case 'bdg_team':
          if (userGroups.length > 0) shouldUnlock = true;
          break;
      }

      if (shouldUnlock) {
        badge.unlocked = true;
        badge.unlockedAt = Utils.getLocalDateString();
        newUnlocked.push(badge);

      }
    });

    if (newUnlocked.length > 0) {
      if (!Storage.saveUserItems(STORAGE_KEYS.BADGES, badges)) {
        console.error('[Badges] Newly unlocked achievements could not be saved.');
        Utils.showToast('New achievements could not be saved. Check available browser storage and try again.', 'error');
        return this.getAll();
      }
      newUnlocked.forEach(badge => {
        Utils.showToast(`🏆 Achievement Unlocked: ${badge.title}!`, 'success', 4500);
      });
    }

    return badges;
  }
};

// Expose on window: other scripts check window.Badges, and a top-level const is never a window property.
window.Badges = Badges;

// Allow unit tests (Node/Jest) to import this module; browsers ignore this.
if (typeof module !== "undefined" && module.exports) { module.exports = Badges; }
