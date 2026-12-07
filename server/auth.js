/**
 * FocusPulse - account routes, mounted at /api/auth.
 * Matches what js/auth.js in the website expects: JSON bodies, { user } on success,
 * { message, code } on failure, a session cookie, and the fp_csrf double-submit check.
 */
const express = require('express');
const crypto = require('crypto');
const db = require('./db');

const router = express.Router();
const SESSION_COOKIE = 'fp_session';
const SESSION_MS = 7 * 24 * 60 * 60 * 1000;
const RESET_MS = 30 * 60 * 1000; // the reset page tells users 30 minutes
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DEMO_PASSWORD = 'StudyHard123!';

const sha256 = value => crypto.createHash('sha256').update(value).digest('hex');

function parseCookies(req) {
  return Object.fromEntries((req.headers.cookie || '').split(';').map(part => {
    const index = part.indexOf('=');
    if (index < 0) return null;
    try { return [part.slice(0, index).trim(), decodeURIComponent(part.slice(index + 1).trim())]; } catch { return null; }
  }).filter(Boolean));
}

// Passwords are stored as salted scrypt hashes, never as plain text.
function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  return { passwordSalt: salt.toString('hex'), passwordHash: crypto.scryptSync(password, salt, 64).toString('hex') };
}

function passwordMatches(password, user) {
  if (!user?.passwordHash) {
    crypto.scryptSync(password, 'timing-padding', 64); // same work either way, so timing does not reveal which emails exist
    return false;
  }
  const actual = crypto.scryptSync(password, Buffer.from(user.passwordSalt, 'hex'), 64);
  return crypto.timingSafeEqual(actual, Buffer.from(user.passwordHash, 'hex'));
}

function nameFromEmail(email) {
  return email.split('@')[0].replace(/[._-]+/g, ' ').trim().replace(/\b\w/g, letter => letter.toUpperCase()) || 'Student';
}

const initials = name => name.split(/\s+/).map(word => word[0]).join('').slice(0, 2).toUpperCase() || 'ST';
const publicUser = user => ({ id: user.id, email: user.email, name: user.name, role: user.role || 'Student', avatar: user.avatar || initials(user.name) });

function startSession(req, res, userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const data = db.load();
  const now = Date.now();
  data.sessions = data.sessions.filter(session => session.expiresAt > now);
  data.sessions.push({ tokenHash: sha256(token), userId, createdAt: now, expiresAt: now + SESSION_MS });
  db.save();
  res.cookie(SESSION_COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: req.secure, maxAge: SESSION_MS, path: '/' });
}

function currentSession(req) {
  const token = parseCookies(req)[SESSION_COOKIE];
  if (!token) return null;
  const data = db.load();
  const session = data.sessions.find(item => item.tokenHash === sha256(token) && item.expiresAt > Date.now());
  const user = session && data.users.find(item => item.id === session.userId);
  return user ? { session, user } : null;
}

// Demo accounts used by the "Sign in as Alex / Student" buttons. Same ids as the website's demo data.
function seedDemoAccounts() {
  const data = db.load();
  const demos = [
    { id: 'u_student', email: 'student@focuspulse.edu', name: 'Demo Student', avatar: 'DS' },
    { id: 'u_alex', email: 'alex@focuspulse.edu', name: 'Alex Morgan', avatar: 'AM' },
    { id: 'u_sarah', email: 'sarah@focuspulse.edu', name: 'Sarah Connor', avatar: 'SC' }
  ];
  let added = 0;
  demos.forEach(demo => {
    if (data.users.some(user => user.email === demo.email)) return;
    data.users.push({ ...demo, role: 'Student', demoAccount: true, createdAt: new Date().toISOString(), ...hashPassword(DEMO_PASSWORD) });
    added += 1;
  });
  if (added) db.save();
}

// Every state-changing request must echo the fp_csrf cookie in the X-CSRF-Token header (js/auth.js does this).
router.use((req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD') return next();
  const cookie = parseCookies(req).fp_csrf;
  const header = req.get('x-csrf-token');
  if (!cookie || !header || cookie.length !== header.length || !crypto.timingSafeEqual(Buffer.from(cookie), Buffer.from(header))) {
    return res.status(403).json({ code: 'csrf', message: 'Your session token is out of date. Reload the page and try again.' });
  }
  next();
});

// Simple brute-force protection: 10 failed sign-ins per email and address every 15 minutes.
const failedLogins = new Map();
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
function tooManyAttempts(key) {
  const entry = failedLogins.get(key);
  if (!entry || Date.now() - entry.first > LOGIN_WINDOW_MS) return false;
  return entry.count >= 10;
}
function recordFailure(key) {
  const entry = failedLogins.get(key);
  if (!entry || Date.now() - entry.first > LOGIN_WINDOW_MS) failedLogins.set(key, { count: 1, first: Date.now() });
  else entry.count += 1;
}

router.post('/register', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  if (!EMAIL_RE.test(email) || email.length > 200) return res.status(400).json({ message: 'Enter a valid email address.' });
  if (password.length < 8 || password.length > 200) return res.status(400).json({ message: 'Password must be at least 8 characters.' });

  const data = db.load();
  if (data.users.some(user => user.email === email)) {
    return res.status(409).json({ code: 'email_taken', message: 'An account with this email already exists.' });
  }
  const name = nameFromEmail(email);
  const user = {
    id: `u_${crypto.randomUUID()}`,
    email,
    name,
    role: 'Student',
    avatar: initials(name),
    createdAt: new Date().toISOString(),
    ...hashPassword(password)
  };
  data.users.push(user);
  db.save();
  startSession(req, res, user.id);
  // This server has no email service, so accounts are active straight away.
  res.status(201).json({ message: 'Account created.', user: publicUser(user), needsVerification: false });
});

router.post('/login', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const key = `${req.ip}|${email}`;
  if (tooManyAttempts(key)) {
    return res.status(429).json({ code: 'rate_limited', message: 'Too many sign-in attempts. Wait 15 minutes and try again.' });
  }
  const user = db.load().users.find(item => item.email === email);
  if (!passwordMatches(password, user)) {
    recordFailure(key);
    return res.status(401).json({ code: 'invalid_credentials', message: 'Invalid email or password. Check your details and try again.' });
  }
  failedLogins.delete(key);
  startSession(req, res, user.id);
  res.json({ message: 'Signed in.', user: publicUser(user) });
});

router.post('/logout', (req, res) => {
  const current = currentSession(req);
  if (current) {
    const data = db.load();
    data.sessions = data.sessions.filter(session => session.tokenHash !== current.session.tokenHash);
    db.save();
  }
  res.clearCookie(SESSION_COOKIE, { path: '/' });
  res.json({ message: 'Signed out.' });
});

router.get('/me', (req, res) => {
  const current = currentSession(req);
  if (!current) return res.status(401).json({ code: 'unauthorized', message: 'Please sign in again.' });
  res.json({ user: publicUser(current.user) });
});

// No email service: the reset link is printed in the server terminal instead of being emailed.
router.post('/forgot-password', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const data = db.load();
  const user = data.users.find(item => item.email === email);
  if (user) {
    const token = crypto.randomBytes(32).toString('base64url');
    const now = Date.now();
    data.resetTokens = data.resetTokens.filter(item => item.expiresAt > now && item.userId !== user.id);
    data.resetTokens.push({ tokenHash: sha256(token), userId: user.id, expiresAt: now + RESET_MS });
    db.save();
    console.log(`\n[auth] Password reset link for ${email} (valid 30 minutes):\n  ${req.protocol}://${req.get('host')}/reset-password.html?token=${token}\n`);
  }
  // Same answer whether or not the account exists, so the form cannot be used to find accounts.
  res.json({ message: 'If an account exists for that email, a reset link was created. This server has no email service, so the link appears in the server terminal.' });
});

router.post('/reset-password', (req, res) => {
  const token = String(req.body?.token || '');
  const password = String(req.body?.password || '');
  if (password.length < 8 || password.length > 200) return res.status(400).json({ message: 'Password must be at least 8 characters.' });
  const data = db.load();
  const entry = data.resetTokens.find(item => item.tokenHash === sha256(token) && item.expiresAt > Date.now());
  const user = entry && data.users.find(item => item.id === entry.userId);
  if (!user) return res.status(400).json({ code: 'invalid_token', message: 'This reset link is invalid or has expired. Request a new one.' });
  Object.assign(user, hashPassword(password));
  data.resetTokens = data.resetTokens.filter(item => item.userId !== user.id);
  data.sessions = data.sessions.filter(session => session.userId !== user.id); // sign out everywhere
  db.save();
  res.json({ message: 'Your password was updated. You can now sign in.' });
});

// Accounts are active as soon as they are created, so verification always succeeds.
router.post('/verify-email', (req, res) => res.json({ message: 'Email verification is not needed on this server. Your account is already active.' }));
router.post('/resend-verification', (req, res) => res.json({ message: 'Email verification is not needed on this server. You can sign in now.' }));

module.exports = { router, seedDemoAccounts, parseCookies, currentSession };
