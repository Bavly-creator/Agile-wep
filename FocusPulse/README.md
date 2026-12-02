# FocusPulse

FocusPulse is a student-first workspace for managing courses, assignments, study plans, focus sessions, notes, and academic progress. The frontend uses HTML, CSS, and vanilla JavaScript. Pulse AI is an optional tool.

**Live frontend:** [https://bavly-creator.github.io/Agile-wep/](https://bavly-creator.github.io/Agile-wep/)

> GitHub Pages serves the static frontend only. Account and AI features need the Node.js server and its external services deployed separately; they are not provided by the Pages site itself.

## Features

- Dashboard with schedule, tasks, deadlines, course overview, study activity, and meaningful empty states.
- Course creation and management, course details, task editing and completion, and a daily, weekly, and monthly planner.
- Availability-based study suggestions using open tasks, deadlines, and exam topics. Suggested sessions can be reviewed and edited before study; replacing suggestions requires confirmation.
- Editorial digital focus timer with course and objective association, short and long breaks, reset, session history, timestamp-based countdown, and refresh recovery.
- Notes with search, course organization, tags, pinning, and a study journal that can link to courses and completed sessions.
- Progress, achievements, study groups, sound preferences, and a local data export.
- Forest, Sage, and Cream light and dark themes, responsive layouts, gentle background motion, and reduced-motion support.
- Optional Pulse AI using the existing Gemini server integration.

## Run locally

### Guest workspace

1. Serve the `FocusPulse` folder using a local static server, such as the VS Code Live Server extension.
2. Open `index.html` from that server and choose **Continue as Guest**.

Guest academic data is stored in this browser only. It does not sync automatically and may be lost if browser data is cleared.

### Account and AI services

The backend is **not included in this checkout**: there is no `package.json`, Node server entry point, `.env.example`, or server data directory. Consequently, `npm install` and `npm start` cannot be run from this folder, and the account and AI endpoints are unavailable unless you pair this frontend with a separately deployed compatible backend.

The frontend expects same-origin API routes under `/api`:

- Account: `/api/auth/register`, `/login`, `/logout`, `/me`, `/forgot-password`, `/reset-password`, `/verify-email`, and `/resend-verification`.
- Pulse AI: `/api/ai/chat`, `/upload`, and `/generate`.

When you have the matching backend, configure it outside the frontend with `APP_BASE_URL=http://localhost:3000`, a Resend `RESEND_API_KEY` and verified `EMAIL_FROM` for email flows, and `GEMINI_API_KEY` (optionally `GEMINI_MODEL`) for AI. Keep these values in the backend environment, never in browser code. Serve or proxy the frontend and API on the same origin, or add an explicit frontend API base URL before using a separate origin.

The frontend can also use its local demo account fallback when the account API is unavailable. That local account is stored only in this browser; it does not send verification email, sync data, or substitute for production authentication. Password recovery and email verification require the real backend and do not report success when it is unavailable.

## Account data and optional Supabase

Academic records remain in browser `localStorage`, including for registered users. Local account registration and sign-in preserve guest-owned records on the same device, but the application does not sync academic data to the account server. Study groups are also local records and do not support cross-device collaboration.

Existing local records are retained. A new workspace starts without fabricated student activity so progress and statistics reflect actual use.

An optional Supabase client and template exist in `js/supabase.js` and `js/config.example.js`, but the inspected HTML pages do not load that client or `config.local.js`; configuring those values alone does not enable Supabase authentication. If you wire it in, use only a publishable/anon key in the browser—never a service-role key. Production account deployment also needs HTTPS, managed persistent storage, backups, monitoring, and a security review.

## Pulse AI and document support

Pulse AI is a frontend integration for the `/api/ai` server routes; the server implementation and Gemini credentials are not present in this checkout. Keep provider credentials in backend environment variables, never in frontend code. The frontend currently accepts TXT, Markdown, PDF, DOCX, JSON, and CSV files, but without the corresponding server parser/provider these requests cannot be verified here. Do not treat a successful local interface interaction as a successful AI response.

## Deployment

The repository’s GitHub Pages workflow publishes the static frontend. GitHub Pages cannot run the account or AI APIs. To enable registration, email verification, password recovery, or Pulse AI on a public deployment, obtain/deploy the compatible backend separately and configure its URL, environment variables, HTTPS, and frontend API routing.
