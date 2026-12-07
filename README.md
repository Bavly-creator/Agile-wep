# FocusPulse

FocusPulse is a student-first workspace for managing courses, assignments, study plans, focus sessions, notes, and academic progress. The frontend uses HTML, CSS, and vanilla JavaScript. Pulse AI is an optional tool.

**Live app:** set after deploying (see Deployment). The old GitHub Pages link is the guest-only static frontend.

> GitHub Pages serves the static frontend only. Accounts and Pulse AI need the Node.js server in `server/`, which GitHub Pages cannot run.

**Stack:** HTML + CSS + vanilla JavaScript (frontend) · Node.js + Express (small server in `server/`) · JSON file as the database (`server/data/db.json`) · Google Gemini for Pulse AI. Test data only: no real student records.

## Features

- Dashboard with schedule, tasks, deadlines, course overview, study activity, and meaningful empty states.
- Course creation and management, course details, task editing and completion, and a daily, weekly, and monthly planner.
- Availability-based study suggestions using open tasks, deadlines, and exam topics. Suggested sessions can be reviewed and edited before study; replacing suggestions requires confirmation.
- Editorial digital focus timer with course and objective association, short and long breaks, reset, session history, timestamp-based countdown, and refresh recovery.
- Notes with search, course organization, tags, pinning, and a study journal that can link to courses and completed sessions.
- Progress, achievements, study groups, sound preferences, and a local data export.
- Forest, Sage, and Cream light and dark themes, responsive layouts, gentle background motion, and reduced-motion support.
- Pulse AI (Gemini): tutoring chat, lecture-grounded answers with slide citations, summaries, quizzes and flashcards.

## Run locally

### Full app: website + accounts + Pulse AI (recommended)

Needs [Node.js](https://nodejs.org/) 20 or newer.

1. Open a terminal in the `server` folder.
2. Copy `.env.example` to `.env` and put your Gemini API key in `GEMINI_API_KEY` (get one at [Google AI Studio](https://aistudio.google.com/apikey)). Without a key, accounts still work and Pulse AI shows clearly-labelled offline samples.
3. Run `npm install` once, then `npm start`.
4. Open the address it prints, normally <http://localhost:3000>. If port 3000 is busy, set another `PORT` in `.env`.

The server serves the website and the API from the same address. It listens on this computer only; set `HOST=0.0.0.0` in `.env` to reach it from other devices on your network.

**Demo accounts** (created on first start): `student@focuspulse.edu` and `alex@focuspulse.edu`, password `StudyHard123!`, or use the one-click buttons on the sign-in page.

### Website only (guest workspace)

Serve the `FocusPulse` folder with any static server (for example VS Code Live Server), open `index.html` and choose **Continue as Guest**. Without the server, sign-in uses a browser-only demo fallback and Pulse AI shows offline samples.

## The server (`server/`)

| File | What it does |
|---|---|
| `server.js` | Starts Express, serves the website, mounts the API, blocks access to server files |
| `auth.js` | Account routes under `/api/auth` |
| `ai.js` | Pulse AI routes under `/api/ai` (Gemini) |
| `db.js` | Reads and writes the JSON database |
| `data/db.json` | Accounts, sign-in sessions, reset tokens (created on first start) |
| `data/documents/` | Uploaded lecture text for Pulse AI |
| `.env` | Secrets and settings: **never commit or share it** (it is in `.gitignore`) |

**Accounts** (`/api/auth`): `register`, `login`, `logout`, `me`, `forgot-password`, `reset-password`, `verify-email`, `resend-verification`.

- Passwords are stored as salted scrypt hashes; sign-in uses an HttpOnly session cookie (7 days) and a CSRF token; repeated failed sign-ins are slowed down.
- There is no email service: new accounts are active immediately, and a password reset link (valid 30 minutes) is **printed in the server terminal** instead of being emailed.

**Pulse AI** (`/api/ai`): `chat` (streamed answers with conversation memory; Tutor, Lecture and Combined modes), `upload` (TXT, Markdown, JSON, CSV, DOCX and PDF up to 10 MB; PDFs are read by Gemini), and `generate` (summaries, 5-question quizzes, 8 flashcards).

- The Gemini key stays on the server and is never sent to the browser.
- `GEMINI_MODEL` is the main model; if it is busy or unavailable, `GEMINI_FALLBACK_MODELS` are tried in order.
- If the server is running but Gemini fails, Pulse AI shows the real error. Built-in sample answers appear only when there is no AI server, and they are labelled as samples.

## Where data lives

- **Accounts** are in `server/data/db.json`.
- **Study data** (courses, sessions, tasks, notes, planner, groups, badges) stays in the browser's `localStorage`, keyed by account, so it does not sync between devices. Signing up or signing in from a guest workspace moves the guest's data, including study groups, to the account.
- Use **Export my data** (Settings or Profile) for a backup of the signed-in account's data only.

An optional Supabase client and template exist in `js/supabase.js` and `js/config.example.js`, but the pages do not load them; configuring those values alone does not enable Supabase. If you wire it in, use only a publishable/anon key in the browser, never a service-role key.

## Deployment

GitHub Pages publishes the static frontend only and cannot run the server. To put accounts and Pulse AI online, deploy the `server` folder to a Node.js host (for example Render or Railway), set `GEMINI_API_KEY` in the host's environment settings, and use HTTPS. A JSON file is fine for a course project but not for many users; a real deployment would move to a managed database with backups.


### Deploy to Render (step by step)

1. Push this folder to a GitHub repo (`server/.env` and `server/data/` are git-ignored).
2. On render.com choose **New > Blueprint** (uses `render.yaml`) or **New > Web Service**: build `npm install`, start `npm start`.
3. Set `GEMINI_API_KEY` in the Render dashboard (never in the repo).
4. Free-tier disks are ephemeral: accounts and uploaded lectures reset on redeploy. Add a persistent disk mounted at `server/data`, or move accounts to a managed database.
