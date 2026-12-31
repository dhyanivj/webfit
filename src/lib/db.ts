import { Pool } from "pg";
import type { DailyHealthSnapshot, SyncLogEntry, WorkoutSummary } from "./types";
import type { StatusBlock } from "./presets";
import type { ActivityPulse, StatusOverride, StatusState } from "./status";

declare global {
  var __webfitPool: Pool | undefined;
  var __webfitSchemaReady: Promise<void> | undefined;
}

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

export function getPool(): Pool | null {
  if (!process.env.DATABASE_URL) return null;

  if (!globalThis.__webfitPool) {
    globalThis.__webfitPool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 5,
      connectionTimeoutMillis: 10_000,
      idleTimeoutMillis: 10_000,
      ssl:
        process.env.DATABASE_URL.includes("localhost") ||
        process.env.DATABASE_URL.includes("127.0.0.1")
          ? false
          : { rejectUnauthorized: false },
    });
  }
  return globalThis.__webfitPool;
}

export async function ensureSchema(): Promise<void> {
  const pool = getPool();
  if (!pool) return;

  if (!globalThis.__webfitSchemaReady) {
    globalThis.__webfitSchemaReady = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS oauth_tokens (
          provider TEXT PRIMARY KEY,
          encrypted_refresh_token TEXT NOT NULL,
          access_token TEXT,
          access_token_expires_at TIMESTAMPTZ,
          scope TEXT,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS daily_health_snapshots (
          date DATE PRIMARY KEY,
          sleep_minutes INTEGER,
          sleep_score INTEGER,
          sleep_deep_minutes INTEGER,
          sleep_light_minutes INTEGER,
          sleep_rem_minutes INTEGER,
          sleep_awake_minutes INTEGER,
          sleep_start TIMESTAMPTZ,
          sleep_end TIMESTAMPTZ,
          steps INTEGER,
          distance_meters INTEGER,
          calories_total INTEGER,
          calories_active INTEGER,
          active_zone_minutes INTEGER,
          resting_heart_rate INTEGER,
          hrv_ms REAL,
          spo2_percent REAL,
          respiratory_rate REAL,
          weight_kg REAL,
          body_fat_percent REAL,
          workouts JSONB NOT NULL DEFAULT '[]'::jsonb,
          raw_metrics JSONB NOT NULL DEFAULT '{}'::jsonb,
          synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS status_override (
          id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
          state TEXT NOT NULL,
          label TEXT,
          expires_at TIMESTAMPTZ NOT NULL,
          set_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS status_blocks (
          id SERIAL PRIMARY KEY,
          kind TEXT NOT NULL DEFAULT 'scheduled',
          preset TEXT NOT NULL,
          label TEXT,
          start_at TIMESTAMPTZ NOT NULL,
          end_at TIMESTAMPTZ NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS activity_pulses (
          id SERIAL PRIMARY KEY,
          ts TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          steps INTEGER NOT NULL
        );

        ALTER TABLE daily_health_snapshots ADD COLUMN IF NOT EXISTS hourly_steps JSONB;

        CREATE TABLE IF NOT EXISTS sync_logs (
          id SERIAL PRIMARY KEY,
          provider TEXT NOT NULL,
          status TEXT NOT NULL,
          days_synced INTEGER NOT NULL DEFAULT 0,
          error_message TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
    })();
  }

  return globalThis.__webfitSchemaReady;
}

interface SnapshotRow {
  date: Date | string;
  sleep_minutes: number | null;
  sleep_score: number | null;
  sleep_deep_minutes: number | null;
  sleep_light_minutes: number | null;
  sleep_rem_minutes: number | null;
  sleep_awake_minutes: number | null;
  sleep_start: Date | string | null;
  sleep_end: Date | string | null;
  steps: number | null;
  distance_meters: number | null;
  calories_total: number | null;
  calories_active: number | null;
  active_zone_minutes: number | null;
  resting_heart_rate: number | null;
  hrv_ms: number | null;
  spo2_percent: number | null;
  respiratory_rate: number | null;
  weight_kg: number | null;
  body_fat_percent: number | null;
  workouts: WorkoutSummary[] | null;
  hourly_steps: number[] | null;
  synced_at: Date | string;
}

function toIsoOrNull(val: Date | string | null): string | null {
  if (!val) return null;
  return val instanceof Date ? val.toISOString() : new Date(val).toISOString();
}

function mapSnapshotRow(row: SnapshotRow): DailyHealthSnapshot {
  const dateStr =
    row.date instanceof Date
      ? row.date.toISOString().slice(0, 10)
      : String(row.date).slice(0, 10);

  return {
    date: dateStr,
    sleepMinutes: row.sleep_minutes,
    sleepScore: row.sleep_score,
    sleepDeepMinutes: row.sleep_deep_minutes,
    sleepLightMinutes: row.sleep_light_minutes,
    sleepRemMinutes: row.sleep_rem_minutes,
    sleepAwakeMinutes: row.sleep_awake_minutes,
    sleepStart: toIsoOrNull(row.sleep_start),
    sleepEnd: toIsoOrNull(row.sleep_end),
    steps: row.steps,
    distanceMeters: row.distance_meters,
    caloriesTotal: row.calories_total,
    caloriesActive: row.calories_active,
    activeZoneMinutes: row.active_zone_minutes,
    restingHeartRate: row.resting_heart_rate,
    hrvMs: row.hrv_ms,
    spo2Percent: row.spo2_percent,
    respiratoryRate: row.respiratory_rate,
    weightKg: row.weight_kg,
    bodyFatPercent: row.body_fat_percent,
    workouts: Array.isArray(row.workouts) ? row.workouts : [],
    hourlySteps: Array.isArray(row.hourly_steps) ? row.hourly_steps : null,
    syncedAt: toIsoOrNull(row.synced_at) ?? new Date().toISOString(),
  };
}

export async function getHealthSnapshots(days = 30): Promise<DailyHealthSnapshot[]> {
  const pool = getPool();
  if (!pool) return [];
  await ensureSchema();

  const res = await pool.query<SnapshotRow>(
    `
      SELECT *
      FROM daily_health_snapshots
      WHERE date >= CURRENT_DATE - ($1::int - 1)
      ORDER BY date ASC
    `,
    [days],
  );
  return res.rows.map(mapSnapshotRow);
}

export async function upsertHealthSnapshots(
  snapshots: DailyHealthSnapshot[],
): Promise<number> {
  const pool = getPool();
  if (!pool || snapshots.length === 0) return 0;
  await ensureSchema();

  for (const s of snapshots) {
    await pool.query(
      `
        INSERT INTO daily_health_snapshots (
          date, sleep_minutes, sleep_score, sleep_deep_minutes, sleep_light_minutes,
          sleep_rem_minutes, sleep_awake_minutes, sleep_start, sleep_end,
          steps, distance_meters, calories_total, calories_active, active_zone_minutes,
          resting_heart_rate, hrv_ms, spo2_percent, respiratory_rate,
          weight_kg, body_fat_percent, workouts, hourly_steps, synced_at
        )
        VALUES (
          $1, $2, $3, $4, $5,
          $6, $7, $8, $9,
          $10, $11, $12, $13, $14,
          $15, $16, $17, $18,
          $19, $20, $21::jsonb, $22::jsonb, NOW()
        )
        ON CONFLICT (date) DO UPDATE SET
          sleep_minutes = COALESCE(EXCLUDED.sleep_minutes, daily_health_snapshots.sleep_minutes),
          sleep_score = COALESCE(EXCLUDED.sleep_score, daily_health_snapshots.sleep_score),
          sleep_deep_minutes = COALESCE(EXCLUDED.sleep_deep_minutes, daily_health_snapshots.sleep_deep_minutes),
          sleep_light_minutes = COALESCE(EXCLUDED.sleep_light_minutes, daily_health_snapshots.sleep_light_minutes),
          sleep_rem_minutes = COALESCE(EXCLUDED.sleep_rem_minutes, daily_health_snapshots.sleep_rem_minutes),
          sleep_awake_minutes = COALESCE(EXCLUDED.sleep_awake_minutes, daily_health_snapshots.sleep_awake_minutes),
          sleep_start = COALESCE(EXCLUDED.sleep_start, daily_health_snapshots.sleep_start),
          sleep_end = COALESCE(EXCLUDED.sleep_end, daily_health_snapshots.sleep_end),
          steps = COALESCE(EXCLUDED.steps, daily_health_snapshots.steps),
          distance_meters = COALESCE(EXCLUDED.distance_meters, daily_health_snapshots.distance_meters),
          calories_total = COALESCE(EXCLUDED.calories_total, daily_health_snapshots.calories_total),
          calories_active = COALESCE(EXCLUDED.calories_active, daily_health_snapshots.calories_active),
          active_zone_minutes = COALESCE(EXCLUDED.active_zone_minutes, daily_health_snapshots.active_zone_minutes),
          resting_heart_rate = COALESCE(EXCLUDED.resting_heart_rate, daily_health_snapshots.resting_heart_rate),
          hrv_ms = COALESCE(EXCLUDED.hrv_ms, daily_health_snapshots.hrv_ms),
          spo2_percent = COALESCE(EXCLUDED.spo2_percent, daily_health_snapshots.spo2_percent),
          respiratory_rate = COALESCE(EXCLUDED.respiratory_rate, daily_health_snapshots.respiratory_rate),
          weight_kg = COALESCE(EXCLUDED.weight_kg, daily_health_snapshots.weight_kg),
          body_fat_percent = COALESCE(EXCLUDED.body_fat_percent, daily_health_snapshots.body_fat_percent),
          workouts = CASE
            WHEN jsonb_array_length(EXCLUDED.workouts) > 0 THEN EXCLUDED.workouts
            ELSE daily_health_snapshots.workouts
          END,
          hourly_steps = COALESCE(EXCLUDED.hourly_steps, daily_health_snapshots.hourly_steps),
          synced_at = NOW()
      `,
      [
        s.date,
        s.sleepMinutes,
        s.sleepScore,
        s.sleepDeepMinutes,
        s.sleepLightMinutes,
        s.sleepRemMinutes,
        s.sleepAwakeMinutes,
        s.sleepStart,
        s.sleepEnd,
        s.steps,
        s.distanceMeters,
        s.caloriesTotal,
        s.caloriesActive,
        s.activeZoneMinutes,
        s.restingHeartRate,
        s.hrvMs,
        s.spo2Percent,
        s.respiratoryRate,
        s.weightKg,
        s.bodyFatPercent,
        JSON.stringify(s.workouts),
        s.hourlySteps ? JSON.stringify(s.hourlySteps) : null,
      ],
    );
  }
  return snapshots.length;
}

export async function saveOAuthTokens(params: {
  provider: string;
  encryptedRefreshToken: string;
  accessToken: string | null;
  accessTokenExpiresAt: string | null;
  scope: string | null;
}): Promise<void> {
  const pool = getPool();
  if (!pool) throw new Error("DATABASE_URL is not configured");
  await ensureSchema();

  await pool.query(
    `
      INSERT INTO oauth_tokens (
        provider, encrypted_refresh_token, access_token, access_token_expires_at, scope, updated_at
      )
      VALUES ($1, $2, $3, $4, $5, NOW())
      ON CONFLICT (provider) DO UPDATE SET
        encrypted_refresh_token = EXCLUDED.encrypted_refresh_token,
        access_token = EXCLUDED.access_token,
        access_token_expires_at = EXCLUDED.access_token_expires_at,
        scope = EXCLUDED.scope,
        updated_at = NOW()
    `,
    [
      params.provider,
      params.encryptedRefreshToken,
      params.accessToken,
      params.accessTokenExpiresAt,
      params.scope,
    ],
  );
}

export async function getOAuthTokenRow(provider = "google_health"): Promise<{
  encrypted_refresh_token: string;
  access_token: string | null;
  access_token_expires_at: Date | null;
  scope: string | null;
  updated_at: Date;
} | null> {
  const pool = getPool();
  if (!pool) return null;
  await ensureSchema();

  const res = await pool.query(
    `SELECT encrypted_refresh_token, access_token, access_token_expires_at, scope, updated_at
     FROM oauth_tokens WHERE provider = $1`,
    [provider],
  );
  return res.rows[0] ?? null;
}

export async function updateAccessToken(params: {
  provider: string;
  accessToken: string;
  accessTokenExpiresAt: string;
}): Promise<void> {
  const pool = getPool();
  if (!pool) return;
  await pool.query(
    `UPDATE oauth_tokens
     SET access_token = $2, access_token_expires_at = $3, updated_at = NOW()
     WHERE provider = $1`,
    [params.provider, params.accessToken, params.accessTokenExpiresAt],
  );
}

export async function recordSyncLog(params: {
  provider: string;
  status: "success" | "error";
  daysSynced: number;
  errorMessage?: string | null;
}): Promise<void> {
  const pool = getPool();
  if (!pool) return;
  await ensureSchema();

  await pool.query(
    `INSERT INTO sync_logs (provider, status, days_synced, error_message)
     VALUES ($1, $2, $3, $4)`,
    [params.provider, params.status, params.daysSynced, params.errorMessage ?? null],
  );
}

export async function getRecentSyncLogs(limit = 5): Promise<SyncLogEntry[]> {
  const pool = getPool();
  if (!pool) return [];
  await ensureSchema();

  const res = await pool.query<{
    id: number;
    provider: string;
    status: string;
    days_synced: number;
    error_message: string | null;
    created_at: Date;
  }>(
    `SELECT id, provider, status, days_synced, error_message, created_at
     FROM sync_logs ORDER BY created_at DESC LIMIT $1`,
    [limit],
  );
  return res.rows.map((r) => ({
    id: r.id,
    provider: r.provider,
    status: r.status,
    daysSynced: r.days_synced,
    errorMessage: r.error_message,
    createdAt: r.created_at.toISOString(),
  }));
}

// ---------------------------------------------------------------------------
// Live status: manual override + step "pulses" recorded on each sync
// ---------------------------------------------------------------------------

export async function getStatusOverride(): Promise<StatusOverride | null> {
  const pool = getPool();
  if (!pool) return null;
  await ensureSchema();
  const res = await pool.query<{
    state: StatusState;
    label: string | null;
    expires_at: Date;
    set_at: Date;
  }>(`SELECT state, label, expires_at, set_at FROM status_override WHERE id = 1`);
  const row = res.rows[0];
  if (!row) return null;
  return {
    state: row.state,
    label: row.label,
    expiresAt: row.expires_at.toISOString(),
    setAt: row.set_at.toISOString(),
  };
}

export async function setStatusOverride(params: {
  state: StatusState;
  label: string | null;
  minutes: number;
}): Promise<void> {
  const pool = getPool();
  if (!pool) throw new Error("DATABASE_URL is not configured");
  await ensureSchema();
  await pool.query(
    `INSERT INTO status_override (id, state, label, expires_at, set_at)
     VALUES (1, $1, $2, NOW() + ($3::int * INTERVAL '1 minute'), NOW())
     ON CONFLICT (id) DO UPDATE SET
       state = EXCLUDED.state,
       label = EXCLUDED.label,
       expires_at = EXCLUDED.expires_at,
       set_at = NOW()`,
    [params.state, params.label, params.minutes],
  );
}

export async function clearStatusOverride(): Promise<void> {
  const pool = getPool();
  if (!pool) return;
  await ensureSchema();
  await pool.query(`DELETE FROM status_override WHERE id = 1`);
}

export async function recordActivityPulse(steps: number): Promise<void> {
  const pool = getPool();
  if (!pool) return;
  await ensureSchema();
  await pool.query(`INSERT INTO activity_pulses (steps) VALUES ($1)`, [steps]);
  await pool.query(`DELETE FROM activity_pulses WHERE ts < NOW() - INTERVAL '3 days'`);
}

export async function getRecentPulses(limit = 8): Promise<ActivityPulse[]> {
  const pool = getPool();
  if (!pool) return [];
  await ensureSchema();
  const res = await pool.query<{ ts: Date; steps: number }>(
    `SELECT ts, steps FROM activity_pulses ORDER BY ts DESC LIMIT $1`,
    [limit],
  );
  return res.rows.map((r) => ({ ts: r.ts.toISOString(), steps: r.steps }));
}

// ---------------------------------------------------------------------------
// Status blocks: quick "now" taps and scheduled blocks for the coming week
// ---------------------------------------------------------------------------

interface BlockRow {
  id: number;
  kind: "now" | "scheduled";
  preset: string;
  label: string | null;
  start_at: Date;
  end_at: Date;
}

const mapBlock = (r: BlockRow): StatusBlock => ({
  id: r.id,
  kind: r.kind,
  preset: r.preset,
  label: r.label,
  startAt: r.start_at.toISOString(),
  endAt: r.end_at.toISOString(),
});

export async function addStatusBlocks(
  kind: "now" | "scheduled",
  preset: string,
  label: string | null,
  ranges: Array<{ start: Date; end: Date }>,
): Promise<number> {
  const pool = getPool();
  if (!pool) throw new Error("DATABASE_URL is not configured");
  await ensureSchema();
  for (const r of ranges) {
    await pool.query(
      `INSERT INTO status_blocks (kind, preset, label, start_at, end_at) VALUES ($1, $2, $3, $4, $5)`,
      [kind, preset, label, r.start.toISOString(), r.end.toISOString()],
    );
  }
  // Housekeeping: drop blocks that ended more than 2 days ago.
  await pool.query(`DELETE FROM status_blocks WHERE end_at < NOW() - INTERVAL '2 days'`);
  return ranges.length;
}

/** Ends any quick "now" status immediately (back to scheduled / automatic). */
export async function endNowBlocks(): Promise<void> {
  const pool = getPool();
  if (!pool) return;
  await ensureSchema();
  await pool.query(
    `UPDATE status_blocks SET end_at = NOW() WHERE kind = 'now' AND start_at <= NOW() AND end_at > NOW()`,
  );
}

export async function deleteStatusBlock(id: number): Promise<void> {
  const pool = getPool();
  if (!pool) return;
  await ensureSchema();
  await pool.query(`DELETE FROM status_blocks WHERE id = $1`, [id]);
}

export async function getStatusBlocks(fromIso: string, toIso: string): Promise<StatusBlock[]> {
  const pool = getPool();
  if (!pool) return [];
  await ensureSchema();
  const res = await pool.query<BlockRow>(
    `SELECT id, kind, preset, label, start_at, end_at FROM status_blocks
     WHERE end_at > $1 AND start_at < $2 ORDER BY start_at ASC, id ASC`,
    [fromIso, toIso],
  );
  return res.rows.map(mapBlock);
}

/** The block that applies right now. Quick taps beat the schedule; newest wins. */
export async function getActiveStatusBlock(): Promise<StatusBlock | null> {
  const pool = getPool();
  if (!pool) return null;
  await ensureSchema();
  const res = await pool.query<BlockRow>(
    `SELECT id, kind, preset, label, start_at, end_at FROM status_blocks
     WHERE start_at <= NOW() AND end_at > NOW()
     ORDER BY (kind = 'now') DESC, created_at DESC, id DESC LIMIT 1`,
  );
  return res.rows[0] ? mapBlock(res.rows[0]) : null;
}

export async function getNextStatusBlock(withinHours = 48): Promise<StatusBlock | null> {
  const pool = getPool();
  if (!pool) return null;
  await ensureSchema();
  const res = await pool.query<BlockRow>(
    `SELECT id, kind, preset, label, start_at, end_at FROM status_blocks
     WHERE start_at > NOW() AND start_at < NOW() + ($1::int * INTERVAL '1 hour')
     ORDER BY start_at ASC, id ASC LIMIT 1`,
    [withinHours],
  );
  return res.rows[0] ? mapBlock(res.rows[0]) : null;
}
