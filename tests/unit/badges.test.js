const { signIn, setGoal, addSessions, USER } = require('../helpers');

let groups;
beforeEach(() => {
  localStorage.clear();
  signIn();
  setGoal(1);
  groups = [];
  global.Groups = { getUserGroups: () => groups };
  global.Badges = require('../../js/badges.js');
  Utils.showToast = jest.fn();
});

const unlocked = () => Badges.getAll().filter(b => b.unlocked).map(b => b.id);

describe('Badges (S18)', () => {
  test('has six definitions and none unlocked at start', () => {
    expect(Badges.getAll()).toHaveLength(6);
    expect(unlocked()).toEqual([]);
  });

  test('returns nothing when signed out', () => {
    Storage.clearUserSession();
    expect(Badges.evaluate()).toEqual([]);
  });

  test('returns nothing for a different user id', () => {
    expect(Badges.evaluate('someone-else')).toEqual([]);
  });

  test('first session badge unlocks after one completed session', () => {
    addSessions(0, 1);
    Badges.evaluate(USER.id);
    expect(unlocked()).toContain('bdg_first_session');
    expect(Utils.showToast).toHaveBeenCalled();
  });

  test('century badge needs 100 focused minutes', () => {
    addSessions(0, 3); // 75 min
    Badges.evaluate();
    expect(unlocked()).not.toContain('bdg_century');
    addSessions(0, 1); // 100 min
    Badges.evaluate();
    expect(unlocked()).toContain('bdg_century');
  });

  test('3-day streak badge unlocks, 7-day does not yet', () => {
    [0, 1, 2].forEach(d => addSessions(d, 1));
    Badges.evaluate();
    expect(unlocked()).toContain('bdg_streak_3');
    expect(unlocked()).not.toContain('bdg_streak_7');
  });

  test('7 and 30 day streak badges unlock at their milestones', () => {
    for (let d = 0; d < 30; d++) addSessions(d, 1, 'completed', 1);
    Badges.evaluate();
    expect(unlocked()).toEqual(expect.arrayContaining(['bdg_streak_3', 'bdg_streak_7', 'bdg_streak_30']));
  });

  test('team badge unlocks when the user is in a group', () => {
    groups = [{ id: 'g1' }];
    Badges.evaluate();
    expect(unlocked()).toContain('bdg_team');
  });

  test('a badge is only awarded once (no duplicate toasts)', () => {
    addSessions(0, 1);
    Badges.evaluate();
    const calls = Utils.showToast.mock.calls.length;
    Badges.evaluate();
    expect(Utils.showToast.mock.calls.length).toBe(calls);
  });

  test('reports an error when unlocked badges cannot be saved', () => {
    addSessions(0, 1);
    const spy = jest.spyOn(Storage, 'saveUserItems').mockReturnValue(false);
    const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    Badges.evaluate();
    spy.mockRestore();
    errSpy.mockRestore();
    expect(Utils.showToast).toHaveBeenCalledWith(expect.stringMatching(/could not be saved/), 'error');
  });

  test('evaluate defaults to the signed-in user when no id is given', () => {
    addSessions(0, 1);
    expect(Badges.evaluate().find(b => b.id === 'bdg_first_session').unlocked).toBe(true);
  });
});
