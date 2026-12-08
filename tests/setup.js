// Makes the browser "global script" modules available to Jest, as they are in the browser.
const { Storage, STORAGE_KEYS } = require('../js/storage.js');
global.Storage = Storage;
global.STORAGE_KEYS = STORAGE_KEYS;
global.Utils = require('../js/utils.js');
global.Goals = require('../js/goals.js');
global.History = require('../js/history.js');
global.Streaks = require('../js/streaks.js');
