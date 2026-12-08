const { signIn, addSessions, USER } = require('../helpers');

beforeEach(() => { localStorage.clear(); });

describe('Goals (S05 daily goal)', () => {
  test('defaults to 4 sessions when no goal is set', () => {
    signIn();
    expect(Goals.getDailyGoal()).toBe(4);
  });

  test('defaults to 4 when nobody is signed in', () => {
    expect(Goals.getDailyGoal()).toBe(4);
  });

  test('saves a valid goal', () => {
    signIn();
    expect(Goals.setDailyGoal(6)).toEqual({ success: true, goal: 6 });
    expect(Goals.getDailyGoal()).toBe(6);
  });

  test.each([0, 13, -2, 'abc', ''])('rejects invalid goal %p', value => {
    signIn();
    const result = Goals.setDailyGoal(value);
    expect(result.success).toBe(false);
    expect(result.message).toMatch(/between 1 and 12/);
    expect(Goals.getDailyGoal()).toBe(4);
  });

  test('accepts boundary values 1 and 12', () => {
    signIn();
    expect(Goals.setDailyGoal(1).success).toBe(true);
    expect(Goals.setDailyGoal(12).success).toBe(true);
  });

  test('requires a signed-in user', () => {
    expect(Goals.setDailyGoal(3).success).toBe(false);
  });

  test('reports when storage cannot save', () => {
    signIn();
    const spy = jest.spyOn(Storage, 'saveData').mockReturnValue(false);
    const result = Goals.setDailyGoal(3);
    spy.mockRestore();
    expect(result.success).toBe(false);
    expect(result.message).toMatch(/could not be saved/);
  });

  test('goals are kept per user', () => {
    signIn();
    Goals.setDailyGoal(2);
    Storage.setCurrentUser({ id: 'u2', name: 'Other' });
    expect(Goals.getDailyGoal()).toBe(4);
    Storage.setCurrentUser(USER);
    expect(Goals.getDailyGoal()).toBe(2);
  });

  describe('getTodayProgress', () => {
    test('returns zero progress for a signed-out user', () => {
      expect(Goals.getTodayProgress()).toEqual({ completed: 0, target: 4, percentage: 0, isMet: false, remaining: 4 });
    });

    test('counts only completed sessions from today', () => {
      signIn();
      Goals.setDailyGoal(4);
      addSessions(0, 2);
      addSessions(0, 1, 'interrupted');
      addSessions(1, 3);
      expect(Goals.getTodayProgress()).toEqual({ completed: 2, target: 4, percentage: 50, isMet: false, remaining: 2 });
    });

    test('marks the goal met and caps percentage at 100', () => {
      signIn();
      Goals.setDailyGoal(2);
      addSessions(0, 3);
      const p = Goals.getTodayProgress();
      expect(p.isMet).toBe(true);
      expect(p.percentage).toBe(100);
      expect(p.remaining).toBe(0);
    });

    test('changing the goal mid-day updates the target', () => {
      signIn();
      Goals.setDailyGoal(2);
      addSessions(0, 2);
      expect(Goals.getTodayProgress().isMet).toBe(true);
      Goals.setDailyGoal(5);
      expect(Goals.getTodayProgress().isMet).toBe(false);
    });
  });
});
