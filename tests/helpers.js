// Shared helpers for building test data relative to "today", so tests never depend on the real date.
const USER = { id: 'u1', name: 'Test Student', email: 'test@focuspulse.edu' };

function dateStr(daysAgo = 0) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return Utils.getLocalDateString(d);
}

function signIn(user = USER) {
  Storage.setCurrentUser(user);
}

function setGoal(n) {
  Goals.setDailyGoal(n);
}

// Adds `count` completed sessions on the day that was `daysAgo` days ago.
function addSessions(daysAgo, count, status = 'completed', minutes = 25) {
  const all = Storage.getData(STORAGE_KEYS.SESSIONS, []);
  for (let i = 0; i < count; i++) {
    all.push({
      id: `s_${daysAgo}_${status}_${all.length}`,
      userId: USER.id,
      status,
      dateStr: dateStr(daysAgo),
      durationMinutes: minutes,
      completedAt: new Date().toISOString()
    });
  }
  Storage.saveData(STORAGE_KEYS.SESSIONS, all);
}

module.exports = { USER, dateStr, signIn, setGoal, addSessions };
