# FocusPulse

**A calm, student-first workspace for planning coursework, building focus, and tracking real progress.**

[Open FocusPulse](https://bavly-creator.github.io/Agile-wep/) · [Frontend guide](./FocusPulse/README.md)

FocusPulse brings courses, assignments, study planning, focus sessions, notes, and academic progress into one responsive workspace. The frontend is built with HTML, CSS, and vanilla JavaScript. An optional Node.js and Express backend provides account and Pulse AI endpoints.

## Features

- **Dashboard:** today's plan, upcoming deadlines, courses, study activity, and useful empty states.
- **Courses and tasks:** organize classes and assignments, track priorities and due dates, and manage course details.
- **Study planner:** plan daily, weekly, and monthly work; create editable study suggestions from availability, open tasks, and exam topics.
- **Focus timer:** focus and break modes, course and task context, session history, and recovery after refresh.
- **Notes and reflection:** searchable, tagged notes and a study journal linked to courses and sessions.
- **Progress:** insights, streaks, achievements, and locally stored study groups.
- **Personalization:** light and dark themes, responsive layouts, and reduced-motion support.
- **Pulse AI (optional):** server-backed study help and supported text-document workflows.

## Screenshots

<p align="center">
  <img src="docs/screenshots/landing.png" alt="FocusPulse landing page in the light theme" width="800">
</p>

<p align="center">
  <img src="docs/screenshots/dashboard.png" alt="Empty guest dashboard in the dark theme" width="800">
</p>

## Run the application

### Full application

From the repository root, install the dependencies and create a private environment file:

```powershell
npm install
Copy-Item .env.example .env
```

Set the values you need in `.env`, then start the server:

```powershell
npm start
```

Open [http://localhost:3000](http://localhost:3000). For development with automatic server restarts, use `npm run dev`.

The server reads `PORT` (default `3000`), `APP_BASE_URL`, `RESEND_API_KEY`, `EMAIL_FROM`, `GEMINI_API_KEY`, and optionally `GEMINI_MODEL`. Email verification and password recovery require a Resend API key and verified sender. Pulse AI requires a Gemini API key. Keep all credentials in the server environment; never put them in frontend files or commit `.env`.

### Automated checks

Run the unit tests and JavaScript lint checks from the repository root:

```powershell
npm test
npm run lint
```

### Guest mode with VS Code Live Server

Open the `FocusPulse/` folder in VS Code, right-click `index.html`, and choose **Open with Live Server**. The app can also be opened from the repository root at:

```text
http://127.0.0.1:5500/FocusPulse/index.html
```

Guest mode uses this browser's local storage. Live Server is a static frontend server, so server-backed account and AI features require the Node.js application above.

## Data and service limitations

- Academic records are stored in browser `localStorage`; they do not automatically sync between devices or to the account service.
- Account records use a local JSON development store. Server sessions are held in memory and are revoked when the server restarts.
- Study groups are local to the browser and do not provide cross-device collaboration.
- GitHub Pages hosts only the static frontend. It cannot run the account or AI APIs.
- The backend is a development implementation, not a production-ready account platform. Production use requires managed data and session storage, HTTPS, backups, monitoring, and a security review.
- The backend currently extracts text from TXT, Markdown, JSON, and CSV files. PDF, DOCX, PPTX, and image extraction are not configured.

See the [frontend and backend guide](./FocusPulse/README.md) for API routes, service configuration, storage details, and deployment notes.

## Repository layout

```text
.
|-- FocusPulse/              Static frontend and frontend documentation
|-- server/                  Account API routes
|-- server.js                Express server, static hosting, and AI routes
|-- .env.example             Environment variable template (no live credentials)
|-- .github/workflows/       GitHub Pages deployment workflow
`-- docs/                    Project documentation
```

## Deployment

The GitHub Pages workflow publishes the static site from the `master` branch. The public frontend is [bavly-creator.github.io/Agile-wep](https://bavly-creator.github.io/Agile-wep/). To enable account or AI services online, deploy the Node.js backend separately and configure its URL, secrets, HTTPS, and frontend API routing.

## Quality status

The frontend has received a broad manual and browser-based audit, including route loading, theme and responsive checks, and representative storage and study workflows. Automated tests cover streak calculation, weekly group totals, and study-plan generation. Not every control has been exhaustively tested, and the hosted account and AI integrations require separate backend verification.

## License

This project is distributed under the MIT License. See [LICENSE](./LICENSE).
