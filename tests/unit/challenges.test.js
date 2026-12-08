const Challenges = require('../../js/challenges.js');

function stubGroups(groups, statsById) {
  global.Groups = {
    getUserGroups: () => groups,
    getWeeklyStats: id => statsById[id]
  };
}

describe('Challenges (S14 weekly group challenge)', () => {
  test('returns an empty list when the user has no groups', () => {
    stubGroups([], {});
    expect(Challenges.getActiveChallenges()).toEqual([]);
  });

  test('shows progress and remaining minutes below target', () => {
    stubGroups([{ id: 'g1', name: 'Study Crew' }], {
      g1: { targetMinutes: 1000, totalMinutes: 250, members: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }] }
    });
    const [c] = Challenges.getActiveChallenges();
    expect(c).toMatchObject({ groupId: 'g1', groupName: 'Study Crew', percentage: 25, isCompleted: false, remainingMinutes: 750 });
    expect(c.topContributors).toHaveLength(3);
  });

  test('is completed and capped at 100% when the target is exceeded', () => {
    stubGroups([{ id: 'g1', name: 'A' }], { g1: { targetMinutes: 100, totalMinutes: 180, members: [] } });
    const [c] = Challenges.getActiveChallenges();
    expect(c.isCompleted).toBe(true);
    expect(c.percentage).toBe(100);
    expect(c.remainingMinutes).toBe(0);
  });

  test('falls back to a 1200-minute target and 0 progress', () => {
    stubGroups([{ id: 'g1', name: 'A' }], { g1: { members: [] } });
    const [c] = Challenges.getActiveChallenges();
    expect(c.targetMinutes).toBe(1200);
    expect(c.currentMinutes).toBe(0);
    expect(c.percentage).toBe(0);
  });
});
