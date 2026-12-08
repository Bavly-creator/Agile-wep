const { signIn, setGoal, addSessions } = require('../helpers');

beforeEach(() => { localStorage.clear(); signIn(); setGoal(2); });

const EMPTY = { currentStreak: 0, longestStreak: 0, lastActiveDate: null, isGoalMetToday: false };

describe('Streaks (S06 current streak, S09 reset, S16 local dates)', () => {
  test('new user has no streak', () => {
    expect(Streaks.calculate()).toEqual(EMPTY);
  });

  test('signed-out user has no streak', () => {
    Storage.clearUserSession();
    expect(Streaks.calculate()).toEqual(EMPTY);
  });

  test('a day counts only when sessions >= daily goal', () => {
    addSessions(0, 1); // goal is 2
    expect(Streaks.calculate()).toEqual(EMPTY);
  });

  test('streak grows when the goal is met on consecutive days', () => {
    addSessions(2, 2);
    addSessions(1, 2);
    addSessions(0, 2);
    const s = Streaks.calculate();
    expect(s.currentStreak).toBe(3);
    expect(s.longestStreak).toBe(3);
    expect(s.isGoalMetToday).toBe(true);
  });

  test('streak stays alive while today is still in progress', () => {
    addSessions(2, 2);
    addSessions(1, 2);
    addSessions(0, 1); // not yet at goal
    const s = Streaks.calculate();
    expect(s.currentStreak).toBe(2);
    expect(s.isGoalMetToday).toBe(false);
  });

  test('S09: missing a full day resets the current streak to 0', () => {
    addSessions(4, 2);
    addSessions(3, 2);
    addSessions(2, 2); // nothing yesterday or today
    const s = Streaks.calculate();
    expect(s.currentStreak).toBe(0);
    expect(s.longestStreak).toBe(3);
  });

  test('a gap in the middle splits the streak and keeps the longest', () => {
    addSessions(6, 2);
    addSessions(5, 2);
    addSessions(4, 2);
    // gap on day 3
    addSessions(2, 2);
    addSessions(1, 2);
    addSessions(0, 2);
    const s = Streaks.calculate();
    expect(s.currentStreak).toBe(3);
    expect(s.longestStreak).toBe(3);
  });

  test('current streak stops at the first gap going backwards', () => {
    addSessions(5, 2);
    addSessions(4, 2);
    addSessions(3, 2);
    addSessions(1, 2);
    addSessions(0, 2);
    const s = Streaks.calculate();
    expect(s.currentStreak).toBe(2);
    expect(s.longestStreak).toBe(3);
  });

  test('interrupted sessions do not count', () => {
    addSessions(0, 5, 'interrupted');
    expect(Streaks.calculate()).toEqual(EMPTY);
  });

  test('other users sessions do not count', () => {
    const all = Storage.getData(STORAGE_KEYS.SESSIONS, []);
    all.push({ id: 'x', userId: 'someone-else', status: 'completed', dateStr: Utils.getLocalDateString() });
    all.push({ id: 'y', userId: 'someone-else', status: 'completed', dateStr: Utils.getLocalDateString() });
    Storage.saveData(STORAGE_KEYS.SESSIONS, all);
    expect(Streaks.calculate()).toEqual(EMPTY);
  });

  test('changing the goal changes which days qualify', () => {
    addSessions(1, 2);
    addSessions(0, 2);
    expect(Streaks.calculate().currentStreak).toBe(2);
    setGoal(3);
    expect(Streaks.calculate().currentStreak).toBe(0);
  });

  test('uses the local calendar date (not UTC) for a session without dateStr', () => {
    const all = [];
    for (let i = 0; i < 2; i++) all.push({ id: `n${i}`, userId: 'u1', status: 'completed', completedAt: new Date().toISOString() });
    Storage.saveData(STORAGE_KEYS.SESSIONS, all);
    const s = Streaks.calculate();
    expect(s.lastActiveDate).toBe(Utils.getLocalDateString());
    expect(s.currentStreak).toBe(1);
  });

  test('S16: getLocalDateString formats local year-month-day', () => {
    expect(Utils.getLocalDateString(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
    expect(Utils.getLocalDateString(new Date(2026, 11, 31, 0, 1))).toBe('2026-12-31');
  });
});
