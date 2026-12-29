# NEXORA AI

NEXORA AI is a Gemini-powered executive AI chat workspace featuring a **Graphite & Gold** interface, streaming server-side Gemini integration, persistent SQLite conversation history, custom system instructions, structured JSON output mode, usage tracking, and TXT/JSON export.

---

## Features

- **Genuine Gemini Integration**: Server-side streaming powered by the official `@google/genai` SDK (`ai.interactions.create`) with multi-turn context replay and genuine Stop/abort cancellation.
- **Persistent SQLite History**: Uses Node's built-in `node:sqlite` (`DatabaseSync`) in WAL mode with foreign keys enabled and parameterized queries. Zero native C++ build steps required on Windows.
- **Conversation Management**: Create, search (by title or message content), inline rename, delete (with confirmation dialog), and export conversations as `.txt` or `.json`.
- **Configurable Workspace Settings**:
  - Supported Gemini models (`gemini-helium`, `gemini-3.5-flash-lite`, `gemini-4-hydrogen`).
  - Custom system instructions.
  - Response format toggle (`Normal Text` or validated `JSON Output`).
  - Model-bounded `max_output_tokens` and `thinking_level` (`minimal` / `low` / `medium` / `high`).
  - Optional user-supplied reference pricing rates (USD per 1M tokens).
- **Honest Usage Overview**: Tracks total conversations, messages, stopped/failed turns, and exact token metadata (`input`, `output`, `thought`) returned by the Gemini API. Never fabricates token counts or hardcoded pricing rates.
- **Reliability & Safeguards**:
  - `GEMINI_API_KEY` stays strictly on the server (never bundled or sent to the browser).
  - Zod request validation and control-character sanitization.
  - Sliding-window per-IP rate limiting on generation routes.
  - Unique `clientRequestId` protection against accidental double submissions.
  - Safe Markdown rendering without raw HTML injection.

---

## Architecture

- **Frontend**: React 19 + TypeScript + Vite + Tailwind CSS v4 (`src/`).
- **Backend**: Express + TypeScript (`server.ts` + `server/`) serving `/api/*` REST and Server-Sent Events (SSE) endpoints.
- **AI Provider**: Google Gemini via `@google/genai` Interactions API (`store: false`, stateless history replay from SQLite).
- **Database**: Local SQLite database (`./data/nexora.db` by default) created and migrated automatically on startup.

```text
/
├── .env.example                 # Template environment variables
├── .gitignore                   # Ignores node_modules, dist, .env*, data/*.db
├── index.html                   # App metadata and Google Fonts
├── metadata.json                # Workspace metadata
├── package.json                 # Scripts and dependencies
├── server.ts                    # Express entry point (dev & prod)
├── server/
│   ├── config.ts                # Env loading and supported model allowlist
│   ├── db.ts                    # SQLite schema, migrations, parameterized queries
│   ├── gemini.ts                # Official @google/genai streaming service
│   ├── rateLimit.ts             # In-memory sliding-window rate limiter
│   ├── routes.ts                # REST & SSE API routes
│   └── validation.ts            # Zod schemas, sanitization, error classification
├── src/
│   ├── App.tsx                  # Workspace shell, SSE client orchestration
│   ├── index.css                # Graphite & Gold tokens, Markdown prose styles
│   ├── main.tsx                 # React entry point
│   ├── components/
│   │   ├── ChatMessageItem.tsx  # Markdown/JSON message view, copy, retry, tokens
│   │   ├── Composer.tsx         # Auto-growing prompt box, Send / Stop button
│   │   ├── ConfirmDialog.tsx    # Accessible delete confirmation modal
│   │   ├── NexoraLogo.tsx       # Custom geometric gold emblem and wordmark
│   │   ├── SettingsPanel.tsx    # Persistent model, instructions, JSON, pricing UI
│   │   ├── Sidebar.tsx          # Search, history, rename, delete, navigation
│   │   ├── UsageDashboard.tsx   # Real token stats and optional cost estimate
│   │   └── WelcomeScreen.tsx    # Branded welcome view and prompt cards
│   ├── lib/
│   │   ├── api.ts               # Typed fetch and SSE streaming helpers
│   │   ├── format.ts            # Timestamps, numbers, cost estimator, JSON utils
│   │   └── prompts.ts           # Suggested executive prompt cards
│   └── types/
│       └── api.ts               # Shared frontend API interfaces
└── tests/
    ├── db.test.ts               # SQLite CRUD, search, duplicate & usage tests
    ├── format.test.ts           # Cost calculator & formatting unit tests
    └── validation.test.ts       # Validation, model limits & error mapper tests
```

---

## Prerequisites

- **Node.js `22.5` or newer** (required for built-in `node:sqlite`; Node `22 LTS` or `24 LTS` recommended).
- **npm** (bundled with Node.js).
- A valid **Google Gemini API key** from Google AI Studio.

Verify your Node version:
```powershell
node -v
```

---

## Local Setup (Windows PowerShell)

1. **Install dependencies**
   ```powershell
   npm install
   ```

2. **Create your `.env` file**
   ```powershell
   Copy-Item .env.example .env
   ```
   Open `.env` in a text editor and set your real `GEMINI_API_KEY` (all other settings already have safe built-in defaults):
   ```env
   GEMINI_API_KEY="your-real-gemini-api-key"
   ```
   Never commit `.env` to Git.

3. **Run in development mode**
   ```powershell
   npm run dev
   ```
   Open `http://localhost:3000` in your browser.

4. **Run the automated tests**
   ```powershell
   npm test
   ```

5. **Build and run for production**
   ```powershell
   npm run build
   $env:NODE_ENV="production"
   npm start
   ```

*(On macOS / Linux, replace `Copy-Item` with `cp` and use `NODE_ENV=production npm start`.)*

---

## Environment Variables

Only `GEMINI_API_KEY` is required. All optional configuration variables fall back to safe defaults inside `server/config.ts` and stay commented out in `.env.example` so hosting previews do not prompt for unnecessary values.

| Variable | Type | Required | Default | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `GEMINI_API_KEY` | string (secret) | Yes (for AI replies) | *(none)* | Server-only Google Gemini API key. |
| `GEMINI_MODEL` | string | No | `gemini-helium` | Default model (`gemini-helium`, `gemini-3.5-flash-lite`, or `gemini-4-hydrogen`). |
| `DB_PATH` | string (path) | No | `./data/nexora.db` | Path to the persistent SQLite database file. |
| `RATE_LIMIT_WINDOW_MS` | integer (ms, `>= 1000`) | No | `60000` | Sliding-window duration per client IP for generation requests. |
| `RATE_LIMIT_MAX_REQUESTS` | integer (`>= 1`) | No | `30` | Maximum generation requests per IP within the window. |
| `PORT` | integer (`1–65535`) | No | `3000` | Port for the Express server. |
| `NODE_ENV` | string | No | `development` | Set to `production` to serve the built `dist/` bundle. |
| `DISABLE_HMR` | `"true"` / `"false"` | No | `false` | Dev-tooling flag to disable Vite HMR/file watching. |

---

## Honest Limitations

- **Unencrypted Local Storage**: Conversations and settings are stored locally in plain-text SQLite (`./data/nexora.db`). Do not store regulated or highly sensitive secrets in chat history unless you encrypt the disk or database separately.
- **No Built-In Pricing Table**: NEXORA AI does not hardcode unverified token prices. The Usage Overview displays **Not configured** for estimated cost until you supply your own USD-per-1M-token rates in Settings.
- **Temperature Parameter**: `temperature` and `top_p` are deprecated on the supported Gemini 4 & Helium models in the Interactions API, so they are omitted from requests and replaced by `thinking_level` (Reasoning Depth) controls.
- **No User Login / Multi-Tenant Auth**: Designed as a single-user local or private team workspace.

---

## Troubleshooting

- **`ERR_UNKNOWN_BUILTIN_MODULE: node:sqlite`**: Upgrade Node.js to version `22.5` or newer.
- **`The server Gemini API key was rejected or lacks permission`**: Confirm `GEMINI_API_KEY` in `.env` has no stray spaces or quotes and restart the server.
- **`Gemini API rate limit or quota was reached`**: Wait briefly and click **Retry**, or switch to `gemini-3.5-flash-lite` in Settings.
- **Port 3000 already in use**: Set `PORT="3001"` in `.env` and restart.
- **Reset local database**: Stop the server and delete `./data/nexora.db` (plus `-wal`/`-shm` files). A fresh database is created automatically on next startup.
