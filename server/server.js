/**
 * FocusPulse server: Node.js + Express.
 *   - serves the website (the folder above this one)
 *   - /api/auth  accounts, stored in data/db.json
 *   - /api/ai    Pulse AI through Gemini (key in .env, never sent to the browser)
 *
 * Start it from this folder with:  npm install   then   npm start
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Read server/.env into process.env (values already set in the environment win).
(function loadEnv() {
  const file = path.join(__dirname, '.env');
  if (!fs.existsSync(file)) return;
  fs.readFileSync(file, 'utf8').split(/\r?\n/).forEach(line => {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (match && !line.trim().startsWith('#') && process.env[match[1]] === undefined) {
      process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  });
})();

const express = require('express');
const auth = require('./auth');
const ai = require('./ai');

const app = express();
app.set('trust proxy', 1); // behind Render/Railway HTTPS proxy: makes req.secure true so cookies get the Secure flag
const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || (process.env.RENDER ? '0.0.0.0' : '127.0.0.1'); // this computer only; set HOST=0.0.0.0 to share on a network

app.disable('x-powered-by');
app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'SAMEORIGIN' });
  // CSRF token cookie that js/auth.js reads and sends back in the X-CSRF-Token header
  if (!auth.parseCookies(req).fp_csrf) {
    res.cookie('fp_csrf', crypto.randomBytes(24).toString('base64url'), { sameSite: 'strict', secure: req.secure, path: '/' });
  }
  next();
});

// API writes must come from this site's own pages.
app.use('/api', (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.get('origin');
  let sameSite = true;
  if (origin) {
    try { sameSite = new URL(origin).host === req.get('host'); } catch { sameSite = false; }
  }
  if (!sameSite) return res.status(403).json({ message: 'Cross-site request blocked.', error: 'Cross-site request blocked.' });
  next();
});

app.use('/api/auth', express.json({ limit: '100kb' }), auth.router);
app.use('/api/ai', express.json({ limit: '8mb' }), ai.router); // a whole course library can be sent with a question
app.use('/api', (req, res) => res.status(404).json({ message: 'Not found.', error: 'Not found.' }));

// Never serve the server's own files (.env, data, node_modules) or hidden folders.
app.use((req, res, next) => {
  let requested = req.path;
  try { requested = decodeURIComponent(req.path); } catch { /* keep raw path */ }
  const segments = requested.toLowerCase().split(/[\\/]+/);
  if (segments[1] === 'server' || segments.some(segment => segment.startsWith('.'))) return res.status(404).send('Not found');
  next();
});
app.use(express.static(ROOT, { dotfiles: 'ignore', index: 'index.html' }));
app.use((req, res) => res.status(404).send('Not found'));

// Errors: JSON for the API (for example a file over 10 MB), plain text elsewhere.
app.use((error, req, res, next) => {
  const status = error.code === 'LIMIT_FILE_SIZE' ? 413 : error.type === 'entity.too.large' ? 413 : error.status || 500;
  const message = status === 413 ? 'That file or request is too large (the limit is 10 MB).'
    : status < 500 ? (error.expose ? error.message : 'The request could not be read.') : 'Something went wrong on the server.';
  if (status >= 500) console.error('[server]', error);
  if (req.path.startsWith('/api')) return res.status(status).json({ message, error: message });
  res.status(status).send(message);
});

auth.seedDemoAccounts();
const server = app.listen(PORT, HOST, () => {
  console.log(`FocusPulse is running at http://localhost:${PORT}`);
  console.log(process.env.GEMINI_API_KEY ? `Pulse AI: Gemini (${process.env.GEMINI_MODEL || 'gemini-3-flash-preview'})` : 'Pulse AI: off (no GEMINI_API_KEY in server/.env)');
});
server.on('error', error => {
  if (error.code === 'EADDRINUSE') {
    console.error(`\nPort ${PORT} is already used by another program.`);
    console.error(`Close that program, or set a different port in server/.env, for example PORT=${PORT + 5}, then run npm start again.\n`);
  } else {
    console.error('[server] Could not start:', error.message);
  }
  process.exit(1);
});
