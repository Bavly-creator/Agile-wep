/**
 * FocusPulse - JSON file database.
 * Accounts, sign-in sessions and password-reset tokens live in data/db.json.
 * Uploaded lecture documents live one per file in data/documents/<id>.json.
 * Writes go to a temporary file first and are then renamed, so a crash never leaves half a file.
 */
const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const DOCS_DIR = path.join(DATA_DIR, 'documents');

const emptyDb = () => ({ users: [], sessions: [], resetTokens: [] });
let cache = null;

function writeJsonAtomic(file, value) {
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
  fs.renameSync(tmp, file);
}

function load() {
  if (cache) return cache;
  fs.mkdirSync(DOCS_DIR, { recursive: true });
  try {
    cache = { ...emptyDb(), ...JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) };
  } catch (error) {
    if (error.code !== 'ENOENT') {
      // Keep the unreadable file so nothing is lost, then start fresh.
      const backup = `${DB_FILE}.unreadable-${Date.now()}`;
      fs.copyFileSync(DB_FILE, backup);
      console.error(`[db] ${DB_FILE} could not be read (${error.message}). A copy was kept at ${backup}.`);
    }
    cache = emptyDb();
    writeJsonAtomic(DB_FILE, cache);
  }
  return cache;
}

function save() {
  writeJsonAtomic(DB_FILE, load());
}

const DOC_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function saveDocument(doc) {
  load();
  writeJsonAtomic(path.join(DOCS_DIR, `${doc.id}.json`), doc);
}

function getDocument(id) {
  if (typeof id !== 'string' || !DOC_ID.test(id)) return null;
  try {
    return JSON.parse(fs.readFileSync(path.join(DOCS_DIR, `${id}.json`), 'utf8'));
  } catch {
    return null;
  }
}

function deleteDocument(id) {
  if (typeof id !== 'string' || !DOC_ID.test(id)) return false;
  try {
    fs.unlinkSync(path.join(DOCS_DIR, `${id}.json`));
    return true;
  } catch {
    return false;
  }
}

module.exports = { load, save, saveDocument, getDocument, deleteDocument };
