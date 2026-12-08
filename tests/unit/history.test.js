const { signIn, addSessions } = require('../helpers');

beforeEach(() => { localStorage.clear(); });

describe('History.getSummaryStats', () => {
  test('is all zeros when signed out', () => {
    expect(History.getSummaryStats()).toEqual({ totalCompletedMinutes: 0, totalCompletedSessions: 0, interruptedCount: 0 });
  });

  test('sums completed minutes and counts interrupted sessions separately', () => {
    signIn();
    addSessions(0, 2, 'completed', 25);
    addSessions(1, 1, 'completed', 50);
    addSessions(0, 3, 'interrupted', 10);
    expect(History.getSummaryStats()).toEqual({ totalCompletedMinutes: 100, totalCompletedSessions: 3, interruptedCount: 3 });
  });

  test('ignores sessions without a duration', () => {
    signIn();
    Storage.saveData(STORAGE_KEYS.SESSIONS, [{ userId: 'u1', status: 'completed' }]);
    expect(History.getSummaryStats().totalCompletedMinutes).toBe(0);
    expect(History.getSummaryStats().totalCompletedSessions).toBe(1);
  });
});

describe('History.getSessions (S08 focus log)', () => {
  const sess = (id, over) => ({ id, userId: 'u1', status: 'completed', courseId: 'c1', courseName: 'Agile', dateStr: dateToday(), durationMinutes: 25, completedAt: new Date().toISOString(), ...over });
  const dateToday = () => Utils.getLocalDateString();

  test('returns [] when signed out', () => {
    expect(History.getSessions()).toEqual([]);
  });

  test('returns only the signed-in user sessions, newest first', () => {
    signIn();
    Storage.saveData(STORAGE_KEYS.SESSIONS, [
      sess('old', { completedAt: '2026-01-01T10:00:00Z' }),
      sess('new', { completedAt: '2026-02-01T10:00:00Z' }),
      sess('other', { userId: 'u2' })
    ]);
    expect(History.getSessions().map(s => s.id)).toEqual(['new', 'old']);
  });

  test('filters by course and status', () => {
    signIn();
    Storage.saveData(STORAGE_KEYS.SESSIONS, [
      sess('a', { courseId: 'c1' }),
      sess('b', { courseId: 'c2' }),
      sess('c', { courseId: 'c1', status: 'interrupted' })
    ]);
    expect(History.getSessions('c1').map(s => s.id).sort()).toEqual(['a', 'c']);
    expect(History.getSessions('all', 'interrupted').map(s => s.id)).toEqual(['c']);
    expect(History.getSessions('c1', 'completed').map(s => s.id)).toEqual(['a']);
  });

  test('daily breakdown sums minutes per course and ignores interrupted', () => {
    signIn();
    Storage.saveData(STORAGE_KEYS.SESSIONS, [
      sess('a', { courseName: 'Agile', durationMinutes: 25 }),
      sess('b', { courseName: 'Agile', durationMinutes: 25 }),
      sess('c', { courseName: undefined, durationMinutes: 10 }),
      sess('d', { status: 'interrupted', durationMinutes: 99 })
    ]);
    expect(History.getDailyCourseBreakdown()).toEqual({ Agile: 50, General: 10 });
  });

  test('daily breakdown is empty when signed out', () => {
    expect(History.getDailyCourseBreakdown()).toEqual({});
  });
});
