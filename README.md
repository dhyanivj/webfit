# WebFit — a public Fitbit / Google Health dashboard

A personal website that shows **what I'm doing right now and how my body is doing**, straight from my Fitbit watch: a pixel-art character that sleeps, wakes up, walks, works out, drinks coffee or types at a laptop, plus sleep, steps, heart rate, workouts and an hour-by-hour log of today. A private `/admin` panel lets me override the status with one tap ("In office", "With family", "Out of station"…) or schedule it for the next 7 days.

**Live:** https://webfit-dhyanivjs-projects.vercel.app

---

## Features

| Area | What it does |
| --- | --- |
| **Live status hero** | Animated 48×48 pixel-art character with six scenes: sleeping, just woke up, on the move, working out, awake & chilling, busy. Refreshes itself every minute. |
| **Automatic status** | Inferred from Fitbit sleep sessions, workouts, recent step changes and time of day. |
| **Manual status** | One-tap presets (Free, Busy, In a meeting, In office, Deep focus, With family, Out of station, Commuting, Working out, Eating, Sleeping) with a duration, or a custom label. |
| **7-day scheduler** | Plan blocks ahead ("In office 10:00–18:00 on weekdays", "Sleeping 23:00–07:00"). Overnight ranges supported. Shows "Up next" publicly. |
| **Today, hour by hour** | One row per hour: Sleeping / workout name / Active / Light activity / Resting, with steps or minutes. |
| **Today's metrics** | Sleep duration, score and stages, steps, distance, active minutes, calories, resting HR, HRV, SpO₂, respiratory rate. |
| **Trends** | 7-day and 30-day charts for sleep stages, steps, and resting HR / HRV. |
| **Workouts** | Recent sessions with duration, distance, calories and average heart rate. |
| **Auto sync** | GitHub Action every 30 min **and** a self-healing background sync when someone visits data older than 40 min. |
| **Demo mode** | Until a database and Google account are connected, the site renders realistic sample data. |
| **Public JSON API** | `/api/health` and `/api/status`. |

---

## Architecture

```mermaid
flowchart LR
    W[Fitbit watch] --> G[Google Health API<br/>health.googleapis.com/v4]
    GH[GitHub Action<br/>every 30 min] -->|POST /api/sync + Bearer| S
    V[Visitor loads page] -.->|stale > 40 min| S
    S[/api/sync<br/>Next.js route/] -->|OAuth refresh token| G
    S -->|upsert| DB[(Postgres / Neon)]
    DB --> P[Server components<br/>health-service.ts]
    P --> UI[Dashboard + status hero]
    A[/admin panel/] -->|status blocks| DB
```

Key ideas:

- **Visitors never touch Google.** A backend job pulls data with a private OAuth refresh token and stores daily snapshots in Postgres. The public site only reads that cache.
- **The refresh token never leaves the server.** It is stored AES-256-GCM encrypted.
- **Status is computed on read**, from the cached data plus any manual/scheduled blocks.

---

## Tech stack

- **Framework:** Next.js 16 (App Router, React 19, Cache Components + partial prefetching, Turbopack)
- **Language:** TypeScript (strict)
- **UI:** Tailwind CSS v4, lucide-react icons, Recharts
- **Database:** PostgreSQL via `pg` (raw SQL, no ORM), Neon in production
- **Auth:** Google OAuth 2.0 (offline access) for Fitbit data; password + signed cookie for the admin panel; bearer secret for cron
- **Hosting:** Vercel; scheduled sync via GitHub Actions
- **Package manager:** pnpm

---

## Project structure

```
src/
├── app/
│   ├── page.tsx                  # public dashboard (server component, streams live data)
│   ├── admin/page.tsx            # status buttons, scheduler, week view  (password protected)
│   ├── connect/page.tsx          # Google connection, manual sync, sync logs (password protected)
│   ├── preview/page.tsx          # gallery of all six character scenes
│   └── api/
│       ├── health/               # public: dashboard data as JSON
│       ├── status/               # public: live status as JSON
│       ├── sync/                 # cron/admin: pull from Google Health into Postgres
│       ├── auth/google/          # OAuth start + callback
│       └── admin/                # login, logout, status, status-now, schedule, debug
├── components/
│   ├── dashboard-client.tsx      # metrics, charts, timeline, workouts
│   ├── status-hero.tsx           # animated scene + status text, polls /api/status
│   ├── pixel-character.tsx       # renders a sprite frame as SVG
│   └── pixel-sprites.ts          # procedural 48×48 pixel-art drawing toolkit + poses
└── lib/
    ├── google-health.ts          # OAuth, API calls, tolerant response parsing, sync
    ├── db.ts                     # schema bootstrap + all SQL
    ├── health-service.ts         # builds the public payload, live status, background sync
    ├── status.ts                 # status inference (pure function)
    ├── presets.ts                # manual status presets
    ├── timeline.ts               # hour-by-hour classification (pure function)
    ├── tz.ts                     # timezone helpers (wall-clock ↔ UTC)
    ├── crypto.ts                 # AES-GCM token encryption, HMAC session tokens
    ├── admin-auth.ts             # admin cookie + cron bearer checks
    ├── demo-data.ts              # sample data for demo mode
    ├── types.ts, utils.ts
.github/workflows/sync.yml        # scheduled sync trigger
```

---

## Getting started

### Prerequisites

- Node.js 20+ and pnpm
- A Fitbit / Google Health account with a device
- A Postgres database (free [Neon](https://neon.tech) works well)
- A Google Cloud project

### 1. Google Cloud (free, no paid plan needed)

Fitbit's old Web API has been replaced by the **Google Health API**.

1. Create a project in the [Google Cloud Console](https://console.cloud.google.com/) and enable the **Google Health API**.
2. Configure the **OAuth consent screen** (Google Auth Platform → Audience). Keep it in **Testing** and add your own Google account under **Test users**. See the refresh-token note under [Troubleshooting](#troubleshooting).
3. Add these scopes (Data Access):
   - `https://www.googleapis.com/auth/googlehealth.sleep.readonly`
   - `https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly`
   - `https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly`
4. Create an **OAuth client ID → Web application** and add authorized redirect URIs:
   - `http://localhost:3000/api/auth/google/callback`
   - `https://YOUR-DOMAIN/api/auth/google/callback`
5. Copy the client ID and secret.

### 2. Environment variables

Copy `.env.example` to `.env.local`:

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | yes | Postgres connection string. Tables are created automatically on first use. |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | yes | OAuth client from step 1. |
| `ADMIN_PASSWORD` | yes | Password for `/admin` and `/connect`. Also signs the session cookie. |
| `CRON_SECRET` | yes | Bearer secret that authorizes `POST /api/sync` (GitHub Action, pingers). |
| `TOKEN_ENCRYPTION_KEY` | recommended | 64 hex chars (`openssl rand -hex 32`) to encrypt the stored refresh token. |
| `OWNER_TIMEZONE` | recommended | IANA timezone, e.g. `Asia/Kolkata`. Defines "today" and all schedules. Default `UTC`. |
| `NEXT_PUBLIC_OWNER_NAME` | optional | Name in the page title/header. Default "My". |
| `NEXT_PUBLIC_SITE_URL` | optional | Canonical origin used for the OAuth redirect URI behind a custom domain. |

### 3. Run it

```bash
pnpm install
pnpm dev            # http://localhost:3000
```

With no `DATABASE_URL` the site runs in **demo mode** with sample data.

### 4. Connect your Fitbit data

1. Open `/connect` and log in with `ADMIN_PASSWORD`.
2. Click **Connect Google Health** and approve the three scopes.
3. Click **Backfill 30 Days** (the callback also runs an initial 30-day sync).
4. Open `/admin` to set statuses and schedule your week.

---

## Deployment (Vercel)

1. Create a Vercel project from this repo (framework: Next.js).
2. Add the environment variables above (mark `DATABASE_URL`, `GOOGLE_CLIENT_SECRET`, `ADMIN_PASSWORD`, `CRON_SECRET`, `TOKEN_ENCRYPTION_KEY` as sensitive).
3. Turn off Deployment Protection for production so the dashboard is public.
4. Add the production callback URL to the Google OAuth client.
5. Connect the repo in Vercel (Settings → Git) so every push to `main` deploys.

### Automatic syncing

Three layers, so the data stays fresh:

1. **GitHub Action** (`.github/workflows/sync.yml`) calls `POST /api/sync?days=3` every 30 minutes. Add repository secrets `WEBFIT_URL` (no trailing slash) and `CRON_SECRET`. GitHub schedules are best-effort and can start late on new repos.
2. **Self-healing sync:** if a visitor (or the status poller) sees data older than 40 minutes, the server refreshes it in the background after responding (at most one attempt per 5 minutes per instance).
3. **Manual:** buttons on `/connect`, or `curl -X POST -H "Authorization: Bearer $CRON_SECRET" "$URL/api/sync?days=30"`.

---

## The admin panel (`/admin`)

- **Quick status:** pick a duration, optionally type custom text, tap a preset. It applies immediately. "Back to auto" returns to Fitbit-based detection.
- **Plan ahead:** choose a status, a time range and one or more of the next 7 days (All / Weekdays shortcuts). If the end time is earlier than the start it runs overnight.
- **This week:** 7 day-bars colored by status with a "now" marker, and a list of blocks you can delete.

Precedence when several things apply at once: **quick tap › scheduled block › Fitbit sleep session › workout in progress › recent steps › night-time guess › default**. Between blocks of the same kind, the newest wins.

---

## How the live status is decided

1. An active manual/scheduled block (mapped to a character scene by its preset).
2. Inside a recorded sleep session → **Sleeping**. Within 90 min after it → **Just woke up**.
3. A workout in progress (or ended <10 min ago) → **Working out**.
4. ≥ 50 steps gained since the previous sync (and data < 45 min old) → **On the move**. With a 30-minute sync this can lag by up to ~30 minutes.
5. Between 22:00 and 06:00 with no movement → **Sleeping** ("Probably asleep"), because the watch uploads sleep only after you wake.
6. Otherwise → **Awake & chilling**.

---

## API

| Endpoint | Auth | Description |
| --- | --- | --- |
| `GET /api/health?days=30` | public | Dashboard payload: today, history, averages. |
| `GET /api/status` | public | Live status (`state`, `label`, `detail`, `next`, `stale`…). |
| `POST /api/sync?days=3` | `Authorization: Bearer CRON_SECRET` or admin cookie | Pull from Google Health and upsert (1–30 days). |
| `GET /api/auth/google`, `/callback` | admin cookie | OAuth flow. |
| `POST /api/admin/login` · `/logout` | – | Admin session. |
| `POST` / `DELETE /api/admin/status-now` | admin | Quick status / back to auto. |
| `GET` / `POST /api/admin/schedule`, `DELETE /api/admin/schedule/[id]` | admin | 7-day scheduler. |
| `GET /api/admin/debug` | admin | Raw (truncated) Google Health responses for debugging. |

## Data model (Postgres)

| Table | Purpose |
| --- | --- |
| `oauth_tokens` | Encrypted refresh token, cached access token, granted scopes. |
| `daily_health_snapshots` | One row per day: sleep, steps, HR, HRV, SpO₂, workouts (JSONB), `hourly_steps` (JSONB, today/yesterday). |
| `status_blocks` | Quick (`now`) and scheduled status blocks. |
| `activity_pulses` | Step count recorded at each sync, used to detect movement. |
| `sync_logs` | Result and warnings of each sync. |

---

## Database limits (Neon free plan)

Storage (1 GB) is no concern: the app stores a few MB at most. The limit that matters is **100 compute-hours per month**: Neon bills while the database is awake and suspends it after 5 idle minutes. To stay well under it:

- sync runs every **30 minutes** (not more often);
- the status hero polls every **10 minutes and only while the tab is visible**; the page auto-refresh is every 15 minutes (visible only);
- the server keeps a short in-memory cache (2 min for history, 30 s for status inputs), and public API responses are edge-cached for 5 minutes.

If the database can't be reached, the site shows the **last known data** with a notice, or a plain "temporarily unavailable" message. It never falls back to fake data (sample data is only used when no `DATABASE_URL` is configured at all).

## Privacy & security

- The dashboard is **public by design**: it exposes your health metrics and current status. Don't connect it if you don't want that.
- Only aggregated snapshots are stored/served. No GPS routes, no raw heart-rate stream.
- The OAuth refresh token is AES-256-GCM encrypted at rest; secrets are only read server-side.
- Admin routes require a signed `httpOnly` cookie; `/api/sync` requires the bearer secret. There is no login rate-limiting, so use a long random `ADMIN_PASSWORD`.
- Never commit `.env.local`. The repo ignores `.env*` except `.env.example`.

---

## Troubleshooting

- **Dashboard is empty or shows "—":** open `/connect` → check the sync log, then `/api/admin/debug` (while logged in) to see raw API responses. The parser is tolerant but based on the documented v4 format.
- **Sync suddenly fails after ~7 days:** Google expires refresh tokens after 7 days while an external OAuth app is in **Testing**. Re-click **Connect Google Health**, or publish the OAuth app to **In production** (unverified is fine for personal use) so tokens stop expiring.
- **`redirect_uri_mismatch`:** the callback URL must exactly match one registered in Google Cloud (and `NEXT_PUBLIC_SITE_URL`, if set).
- **`access_denied`:** your account isn't listed as a test user.
- **"Synced Xm ago" is old:** the sync runs every 30 min, GitHub schedules can lag, and the self-healing sync only kicks in after 40 min on the next visit. Trigger manually with *Actions → Sync Fitbit Data → Run workflow*.
- **Walking workouts have no calories:** Google doesn't report calories for those; distance and duration are shown instead.

---

## Scripts

```bash
pnpm dev       # dev server
pnpm build     # production build
pnpm start     # run the build
pnpm lint      # eslint
```

## Roadmap

- Google Calendar integration for automatic "In a meeting"
- Intraday heart rate for better sleep/rest detection
- Recurring weekly rules in the scheduler
- Year heatmap, streaks and records
- Distinct characters for Busy / In office / In a meeting

## License

No license has been chosen yet; all rights reserved by the author.
