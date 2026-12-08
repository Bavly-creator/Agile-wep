const { JSDOM } = require('jsdom');
const { setWorldConstructor, Before } = require('@cucumber/cucumber');

// Give the browser-style modules a fake browser (localStorage + window).
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
global.window = dom.window;
global.document = dom.window.document;
global.localStorage = dom.window.localStorage;

const { Storage, STORAGE_KEYS } = require('../../js/storage.js');
global.Storage = Storage;
global.STORAGE_KEYS = STORAGE_KEYS;
global.Utils = require('../../js/utils.js');
global.Goals = require('../../js/goals.js');
global.History = require('../../js/history.js');
global.Streaks = require('../../js/streaks.js');

class FocusWorld {
  dateStr(daysAgo) {
    const d = new Date();
    d.setDate(d.getDate() - daysAgo);
    return Utils.getLocalDateString(d);
  }
  addSessions(daysAgo, count, status = 'completed') {
    const all = Storage.getData(STORAGE_KEYS.SESSIONS, []);
    for (let i = 0; i < count; i++) {
      all.push({ id: `s${all.length}`, userId: 'u1', status, dateStr: this.dateStr(daysAgo), durationMinutes: 25, completedAt: new Date().toISOString() });
    }
    Storage.saveData(STORAGE_KEYS.SESSIONS, all);
  }
}
setWorldConstructor(FocusWorld);

Before(function () {
  localStorage.clear();
  Storage.setCurrentUser({ id: 'u1', name: 'Test Student' });
});
