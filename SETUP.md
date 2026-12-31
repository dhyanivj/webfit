# WebFit Setup Guide (Google Health API + Vercel + Postgres)

Since Google retired the legacy `api.fitbit.com` endpoints, WebFit connects to your Fitbit data through the **Google Health API** (`health.googleapis.com/v4`).

## 1. Create a Google Cloud OAuth Client
1. Go to [Google Cloud Console](https://console.cloud.google.com/) and create (or select) a project.
2. Enable the **Google Health API** (`health.googleapis.com`) in **APIs & Services → Library**.
3. Configure **Google Auth Platform / OAuth consent screen**:
   - Choose **External** (or Internal if Workspace) and keep it in **Testing** mode.
   - Under **Test users**, add your own Google account email (the one linked to your Fitbit).
   - Add scopes:
     - `https://www.googleapis.com/auth/googlehealth.sleep.readonly`
     - `https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly`
     - `https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly`
4. Under **Clients → Create Client → Web application**:
   - Add Authorized redirect URIs:
     - `http://localhost:3000/api/auth/google/callback` (for local testing)
     - `https://your-app.vercel.app/api/auth/google/callback` (for production)
   - Copy the **Client ID** and **Client Secret**.

## 2. Provision Postgres
1. Create a free Postgres database on **Neon** (via Vercel Marketplace Storage) or **Supabase**.
2. Copy the `DATABASE_URL` connection string. Tables (`oauth_tokens`, `daily_health_snapshots`, `sync_logs`) are created automatically on first run.

## 3. Configure Environment Variables
Copy `.env.example` to `.env.local` for local dev (and add the same variables in **Vercel → Project Settings → Environment Variables**):
- `DATABASE_URL`
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `ADMIN_PASSWORD`
- `CRON_SECRET` (generate with `openssl rand -hex 24`)
- `TOKEN_ENCRYPTION_KEY` (generate with `openssl rand -hex 32`)
- `OWNER_TIMEZONE` (e.g. `Asia/Kolkata`, `America/New_York`, `UTC`)
- `NEXT_PUBLIC_OWNER_NAME` (e.g. `Vijay` or `My`)

## 4. Connect Your Account
1. Start the app (`pnpm dev`) or deploy to Vercel.
2. Visit `/connect`, unlock with `ADMIN_PASSWORD`, and click **Connect Google Health**.
3. Approve the permissions. WebFit will encrypt and store your refresh token in Postgres and backfill the last 30 days.

## 5. Enable Automatic 20-Minute Syncing
In your GitHub repository **Settings → Secrets and variables → Actions**, add:
- `WEBFIT_URL`: `https://your-app.vercel.app` (no trailing slash)
- `CRON_SECRET`: the same `CRON_SECRET` you set in Vercel

The included `.github/workflows/sync.yml` will now keep your dashboard updated every 20 minutes.
