import { decryptSecret, encryptSecret } from "./crypto";
import {
  getOAuthTokenRow,
  recordActivityPulse,
  recordSyncLog,
  saveOAuthTokens,
  updateAccessToken,
  upsertHealthSnapshots,
} from "./db";
import type { DailyHealthSnapshot, WorkoutSummary } from "./types";
import { addDays, zonedToUtc } from "./tz";
import { getOwnerTimezone, getTodayDateString } from "./utils";

const GOOGLE_OAUTH_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_OAUTH_TOKEN_URL = "https://oauth2.googleapis.com/token";
const HEALTH_API_BASE = "https://health.googleapis.com/v4";

export const GOOGLE_HEALTH_SCOPES = [
  "https://www.googleapis.com/auth/googlehealth.sleep.readonly",
  "https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly",
  "https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly",
];

export function isGoogleOAuthConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

export function getGoogleAuthUrl(redirectUri: string, state: string): string {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) {
    throw new Error("GOOGLE_CLIENT_ID is not configured");
  }

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: GOOGLE_HEALTH_SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });

  return `${GOOGLE_OAUTH_AUTH_URL}?${params.toString()}`;
}

export async function exchangeCodeForTokens(
  code: string,
  redirectUri: string,
): Promise<void> {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error("Google OAuth client credentials are missing");
  }

  const res = await fetch(GOOGLE_OAUTH_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Token exchange failed (${res.status}): ${errText}`);
  }

  const data = (await res.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
  };

  if (!data.refresh_token) {
    throw new Error(
      "Google did not return a refresh_token. Revoke app access in your Google Account and reconnect with prompt=consent.",
    );
  }

  const expiresAt = data.expires_in
    ? new Date(Date.now() + data.expires_in * 1000).toISOString()
    : null;

  await saveOAuthTokens({
    provider: "google_health",
    encryptedRefreshToken: encryptSecret(data.refresh_token),
    accessToken: data.access_token,
    accessTokenExpiresAt: expiresAt,
    scope: data.scope ?? GOOGLE_HEALTH_SCOPES.join(" "),
  });
}

export async function getValidAccessToken(): Promise<string> {
  const row = await getOAuthTokenRow("google_health");
  if (!row) {
    throw new Error("Google Health is not connected yet. Visit /connect to authorize.");
  }

  const nowPlusBuffer = Date.now() + 60_000;
  if (
    row.access_token &&
    row.access_token_expires_at &&
    row.access_token_expires_at.getTime() > nowPlusBuffer
  ) {
    return row.access_token;
  }

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error("Google OAuth client credentials are missing");
  }

  const refreshToken = decryptSecret(row.encrypted_refresh_token);
  const res = await fetch(GOOGLE_OAUTH_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Failed to refresh Google access token (${res.status}): ${errText}`);
  }

  const data = (await res.json()) as {
    access_token: string;
    expires_in?: number;
  };

  const expiresAt = new Date(Date.now() + (data.expires_in ?? 3600) * 1000).toISOString();
  await updateAccessToken({
    provider: "google_health",
    accessToken: data.access_token,
    accessTokenExpiresAt: expiresAt,
  });

  return data.access_token;
}


// ---------------------------------------------------------------------------
// Google Health API data fetching + tolerant parsing
// ---------------------------------------------------------------------------

type Json = Record<string, unknown>;

function shiftDateStr(baseDate: string, deltaDays: number): string {
  const d = new Date(`${baseDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

function toOwnerDate(isoTimestamp: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(isoTimestamp));
}

function kebabToCamel(s: string): string {
  return s.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
}

function kebabToSnake(s: string): string {
  return s.replace(/-/g, "_");
}

function civilDateTime(dateStr: string) {
  const [year, month, day] = dateStr.split("-").map(Number);
  return { date: { year, month, day }, time: { hours: 0, minutes: 0, seconds: 0, nanos: 0 } };
}

export interface FetchResult {
  points: Json[];
  error: string | null;
}

/** Raw call used by sync and by the admin debug endpoint. */
export async function healthRequest(
  accessToken: string,
  path: string,
  init?: { method?: string; body?: unknown; query?: Record<string, string> },
): Promise<{ status: number; json: unknown; text: string }> {
  const url = new URL(`${HEALTH_API_BASE}${path}`);
  for (const [k, v] of Object.entries(init?.query ?? {})) url.searchParams.set(k, v);
  const res = await fetch(url.toString(), {
    method: init?.method ?? "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
    },
    body: init?.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
  const text = await res.text();
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, json, text };
}

/** Filter field per data type (interval types use start_time, daily types use date). */
function buildFilter(dataType: string, startDate: string, endDate: string): string | null {
  const snake = kebabToSnake(dataType);
  if (dataType === "sleep") {
    return `sleep.interval.civil_end_time >= "${startDate}T00:00:00" AND sleep.interval.civil_end_time < "${shiftDateStr(endDate, 1)}T00:00:00"`;
  }
  if (dataType.startsWith("daily-")) {
    return `${snake}.date >= "${startDate}" AND ${snake}.date <= "${endDate}"`;
  }
  return `${snake}.interval.civil_start_time >= "${startDate}T00:00:00" AND ${snake}.interval.civil_start_time < "${shiftDateStr(endDate, 1)}T00:00:00"`;
}

async function listPoints(
  accessToken: string,
  dataType: string,
  startDate: string,
  endDate: string,
): Promise<FetchResult> {
  const points: Json[] = [];
  let pageToken: string | undefined;
  let useFilter = true;

  for (let page = 0; page < 20; page++) {
    const query: Record<string, string> = { pageSize: "100" };
    if (useFilter) {
      const f = buildFilter(dataType, startDate, endDate);
      if (f) query.filter = f;
    }
    if (pageToken) query.pageToken = pageToken;

    const r = await healthRequest(accessToken, `/users/me/dataTypes/${dataType}/dataPoints`, { query });

    if (r.status === 400 && useFilter) {
      // Unknown filter syntax for this type: retry unfiltered and filter locally.
      useFilter = false;
      page--;
      continue;
    }
    if (r.status !== 200) {
      return { points, error: `${dataType}: HTTP ${r.status} ${r.text.slice(0, 160)}` };
    }
    const body = (r.json ?? {}) as { dataPoints?: Json[]; nextPageToken?: string };
    if (Array.isArray(body.dataPoints)) points.push(...body.dataPoints);
    if (!body.nextPageToken) break;
    pageToken = body.nextPageToken;
  }
  return { points, error: null };
}

async function dailyRollUp(
  accessToken: string,
  dataType: string,
  startDate: string,
  endDate: string,
): Promise<FetchResult> {
  const r = await healthRequest(accessToken, `/users/me/dataTypes/${dataType}/dataPoints:dailyRollUp`, {
    method: "POST",
    body: {
      range: {
        start: civilDateTime(startDate),
        end: civilDateTime(shiftDateStr(endDate, 1)),
      },
      windowSizeDays: 1,
    },
  });
  if (r.status !== 200) {
    return { points: [], error: `${dataType} rollup: HTTP ${r.status} ${r.text.slice(0, 160)}` };
  }
  const body = (r.json ?? {}) as { rollupDataPoints?: Json[] };
  return { points: body.rollupDataPoints ?? [], error: null };
}

const SKIP_KEYS = new Set(["year", "month", "day", "hours", "minutes", "seconds", "nanos"]);

function asNumber(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  return null;
}

/** Breadth-first search for a numeric value, preferring named keys. */
function findNumber(obj: unknown, preferred: string[] = []): number | null {
  if (obj == null) return null;
  const direct = asNumber(obj);
  if (direct != null) return direct;
  if (typeof obj !== "object") return null;

  const queue: unknown[] = [obj];
  const leaves: Array<[string, number]> = [];
  while (queue.length) {
    const cur = queue.shift();
    if (cur && typeof cur === "object" && !Array.isArray(cur)) {
      for (const [k, v] of Object.entries(cur as Json)) {
        if (SKIP_KEYS.has(k)) continue;
        const n = asNumber(v);
        if (n != null) leaves.push([k, n]);
        else if (v && typeof v === "object") queue.push(v);
      }
    }
  }
  for (const p of preferred) {
    const hit = leaves.find(([k]) => k.toLowerCase() === p.toLowerCase());
    if (hit) return hit[1];
  }
  return leaves.length ? leaves[0][1] : null;
}

function findValue(obj: unknown, keys: string[]): unknown {
  const queue: unknown[] = [obj];
  while (queue.length) {
    const cur = queue.shift();
    if (cur && typeof cur === "object" && !Array.isArray(cur)) {
      const rec = cur as Json;
      for (const k of keys) if (k in rec && rec[k] != null) return rec[k];
      for (const v of Object.values(rec)) if (v && typeof v === "object") queue.push(v);
    }
  }
  return null;
}

function civilToString(v: unknown): string | null {
  if (!v || typeof v !== "object") return null;
  const rec = v as Json;
  const d = (rec.date ?? rec) as Json;
  const y = asNumber(d.year);
  const m = asNumber(d.month);
  const day = asNumber(d.day);
  if (y && m && day) return `${y}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return null;
}

function valueToDate(v: unknown, tz: string): string | null {
  if (typeof v === "string") {
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
    if (/^\d{4}-\d{2}-\d{2}T/.test(v)) {
      return /(Z|[+-]\d{2}:?\d{2})$/.test(v) ? toOwnerDate(v, tz) : v.slice(0, 10);
    }
    return null;
  }
  return civilToString(v);
}

function itemDate(item: Json, tz: string, prefer: "start" | "end" = "start"): string | null {
  const startKeys = ["civilStartTime", "startTime", "date", "sampleTime", "civilTime", "physicalTime"];
  const endKeys = ["civilEndTime", "endTime"];
  const order = prefer === "end" ? [...endKeys, ...startKeys] : [...startKeys, ...endKeys];
  for (const k of order) {
    const found = findValue(item, [k]);
    const d = valueToDate(found, tz);
    if (d) return d;
  }
  return null;
}

function emptySnapshot(date: string): DailyHealthSnapshot {
  return {
    date,
    sleepMinutes: null,
    sleepScore: null,
    sleepDeepMinutes: null,
    sleepLightMinutes: null,
    sleepRemMinutes: null,
    sleepAwakeMinutes: null,
    sleepStart: null,
    sleepEnd: null,
    steps: null,
    distanceMeters: null,
    caloriesTotal: null,
    caloriesActive: null,
    activeZoneMinutes: null,
    restingHeartRate: null,
    hrvMs: null,
    spo2Percent: null,
    respiratoryRate: null,
    weightKg: null,
    bodyFatPercent: null,
    workouts: [],
    hourlySteps: null,
    syncedAt: new Date().toISOString(),
  };
}

function sub(item: Json, dataType: string): unknown {
  return item[kebabToCamel(dataType)] ?? item[kebabToSnake(dataType)] ?? item;
}

function minutesBetween(a?: unknown, b?: unknown): number | null {
  if (typeof a !== "string" || typeof b !== "string") return null;
  const ms = new Date(b).getTime() - new Date(a).getTime();
  return Number.isFinite(ms) ? Math.max(0, Math.round(ms / 60000)) : null;
}

/** First data type name that works wins, because exact names differ between API revisions. */
const CANDIDATES = {
  restingHr: ["daily-resting-heart-rate", "resting-heart-rate"],
  hrv: ["daily-heart-rate-variability", "heart-rate-variability"],
  spo2: ["daily-oxygen-saturation", "oxygen-saturation"],
  resp: ["daily-respiratory-rate", "respiratory-rate"],
  weight: ["weight"],
  bodyFat: ["body-fat"],
  distance: ["distance"],
  totalCal: ["total-calories"],
  activeMin: ["active-zone-minutes", "active-minutes"],
};

async function firstWorking(
  fn: (type: string) => Promise<FetchResult>,
  types: string[],
  errors: string[],
): Promise<{ type: string; points: Json[] }> {
  let lastError: string | null = null;
  for (const t of types) {
    const r = await fn(t);
    if (!r.error) return { type: t, points: r.points };
    lastError = r.error;
  }
  if (lastError) errors.push(lastError);
  return { type: types[0], points: [] };
}


/** Breadth-first search for a numeric leaf whose KEY matches `re` (never falls back to other fields). */
function findByKey(obj: unknown, re: RegExp): [string, number] | null {
  const queue: unknown[] = [obj];
  while (queue.length) {
    const cur = queue.shift();
    if (cur && typeof cur === "object" && !Array.isArray(cur)) {
      for (const [k, v] of Object.entries(cur as Json)) {
        const n = asNumber(v);
        if (n != null && re.test(k)) return [k, n];
        if (v && typeof v === "object") queue.push(v);
      }
    }
  }
  return null;
}

function caloriesOf(body: unknown): number | null {
  const hit = findByKey(body, /kcal|kilocalor|calorie/i);
  if (!hit) return null;
  const [key, v] = hit;
  const kcal = /milli/i.test(key) ? v / 1000 : v;
  return kcal >= 0 && kcal < 10000 ? Math.round(kcal) : null;
}

function distanceOf(body: unknown): number | null {
  const hit = findByKey(body, /distance/i);
  if (!hit) return null;
  const [key, v] = hit;
  if (/milli/i.test(key)) return Math.round(v / 1000);
  if (/kilo|km/i.test(key)) return Math.round(v * 1000);
  if (/centi/i.test(key)) return Math.round(v / 100);
  return Math.round(v);
}

function avgHeartRateOf(body: unknown): number | null {
  const hit = findByKey(body, /(avg|average).*(heart|bpm)|heart.*(avg|average)/i);
  return hit && hit[1] > 20 && hit[1] < 250 ? Math.round(hit[1]) : null;
}

/** Hour of day (in tz) for an item, only when it falls on `dateStr`. */
function itemHour(item: Json, dateStr: string, tz: string): number | null {
  const v = findValue(item, ["startTime", "civilStartTime", "sampleTime"]);
  if (typeof v === "string") {
    if (/^\d{4}-\d{2}-\d{2}T/.test(v)) {
      if (!/(Z|[+-]\d{2}:?\d{2})$/.test(v)) return v.slice(0, 10) === dateStr ? Number(v.slice(11, 13)) : null;
      const d = new Date(v);
      if (toOwnerDate(v, tz) !== dateStr) return null;
      return Number(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hour12: false }).format(d)) % 24;
    }
    return null;
  }
  if (v && typeof v === "object") {
    const date = civilToString(v);
    const t = (v as Json).time as Json | undefined;
    if (date === dateStr && t) return asNumber(t.hours) ?? 0;
  }
  return null;
}

/** Steps for each local hour of `dateStr`, via hourly roll-up with a raw-points fallback. */
async function fetchHourlySteps(
  token: string,
  dateStr: string,
  tz: string,
): Promise<{ hours: number[] | null; error: string | null }> {
  const hours = Array<number>(24).fill(0);
  const start = zonedToUtc(dateStr, "00:00", tz);
  const end = zonedToUtc(addDays(dateStr, 1), "00:00", tz);

  const r = await healthRequest(token, "/users/me/dataTypes/steps/dataPoints:rollUp", {
    method: "POST",
    body: { range: { startTime: start.toISOString(), endTime: end.toISOString() }, windowSize: "3600s" },
  });
  if (r.status === 200) {
    const pts = ((r.json ?? {}) as { rollupDataPoints?: Json[] }).rollupDataPoints ?? [];
    let any = false;
    for (const p of pts) {
      const h = itemHour(p, dateStr, tz);
      const n = findNumber(sub(p, "steps"), ["countSum", "count"]);
      if (h != null && n != null) {
        hours[h] += Math.round(n);
        any = true;
      }
    }
    if (any || pts.length === 0) return { hours, error: null };
  }

  const raw = await listPoints(token, "steps", dateStr, dateStr);
  if (raw.error) return { hours: null, error: `hourly steps: ${(r.status !== 200 ? `rollUp HTTP ${r.status}; ` : "") + raw.error}` };
  for (const p of raw.points) {
    const h = itemHour(p, dateStr, tz);
    const n = findNumber(sub(p, "steps"), ["count", "countSum"]);
    if (h != null && n != null) hours[h] += Math.round(n);
  }
  return { hours, error: null };
}

export async function syncGoogleHealthData(days = 7): Promise<{
  daysSynced: number;
  dates: string[];
  warnings: string[];
}> {
  const clampedDays = Math.min(Math.max(days, 1), 30);
  const tz = getOwnerTimezone();
  const endDate = getTodayDateString(tz);
  const startDate = shiftDateStr(endDate, -(clampedDays - 1));
  const warnings: string[] = [];

  try {
    const token = await getValidAccessToken();
    const roll = (t: string) => dailyRollUp(token, t, startDate, endDate);
    const list = (t: string) => listPoints(token, t, startDate, endDate);
    // Look back one extra day for sleep that started the previous evening.
    const listWide = (t: string) => listPoints(token, t, shiftDateStr(startDate, -1), endDate);

    const [steps, sleep, exercise, restingHr, hrv, spo2, resp, weight, bodyFat, distance, totalCal, activeMin] =
      await Promise.all([
        roll("steps"),
        listWide("sleep"),
        list("exercise"),
        firstWorking(list, CANDIDATES.restingHr, warnings),
        firstWorking(list, CANDIDATES.hrv, warnings),
        firstWorking(list, CANDIDATES.spo2, warnings),
        firstWorking(list, CANDIDATES.resp, warnings),
        firstWorking(listWide, CANDIDATES.weight, warnings),
        firstWorking(listWide, CANDIDATES.bodyFat, warnings),
        firstWorking(roll, CANDIDATES.distance, warnings),
        firstWorking(roll, CANDIDATES.totalCal, warnings),
        firstWorking(roll, CANDIDATES.activeMin, warnings),
      ]);

    if (steps.error) warnings.push(steps.error);
    if (sleep.error) warnings.push(sleep.error);
    if (exercise.error) warnings.push(exercise.error);

    const byDate = new Map<string, DailyHealthSnapshot>();
    for (let i = 0; i < clampedDays; i++) {
      const d = shiftDateStr(startDate, i);
      byDate.set(d, emptySnapshot(d));
    }
    const snapFor = (d: string | null) => (d ? (byDate.get(d) ?? null) : null);

    // Daily roll-ups (steps etc.) -------------------------------------------------
    const applyRollup = (
      pts: Json[],
      type: string,
      preferred: string[],
      assign: (s: DailyHealthSnapshot, n: number) => void,
    ) => {
      for (const p of pts) {
        const s = snapFor(itemDate(p, tz));
        const n = findNumber(sub(p, type), preferred);
        if (s && n != null) assign(s, n);
      }
    };
    applyRollup(steps.points, "steps", ["countSum", "count"], (s, n) => (s.steps = Math.round(n)));
    applyRollup(distance.points, distance.type, ["distanceMetersSum", "metersSum", "meters", "millimetersSum"], (s, n) => {
      s.distanceMeters = Math.round(n > 1_000_000 ? n / 1000 : n);
    });
    applyRollup(totalCal.points, totalCal.type, ["kcalSum", "caloriesSum", "kilocaloriesSum"], (s, n) => (s.caloriesTotal = Math.round(n)));
    applyRollup(activeMin.points, activeMin.type, ["minutesSum", "activeMinutesSum", "countSum"], (s, n) => (s.activeZoneMinutes = Math.round(n)));

    // Point metrics --------------------------------------------------------------
    const applyPoints = (
      pts: Json[],
      type: string,
      preferred: string[],
      assign: (s: DailyHealthSnapshot, n: number) => void,
    ) => {
      for (const p of pts) {
        const s = snapFor(itemDate(p, tz));
        const n = findNumber(sub(p, type), preferred);
        if (s && n != null) assign(s, n);
      }
    };
    applyPoints(restingHr.points, restingHr.type, ["beatsPerMinute", "restingHeartRate", "value"], (s, n) => (s.restingHeartRate = Math.round(n)));
    applyPoints(hrv.points, hrv.type, ["averageHeartRateVariabilityMilliseconds", "rmssd", "milliseconds", "value"], (s, n) => (s.hrvMs = Number(n.toFixed(1))));
    applyPoints(spo2.points, spo2.type, ["averagePercentage", "percentage", "value"], (s, n) => (s.spo2Percent = Number(n.toFixed(1))));
    applyPoints(resp.points, resp.type, ["breathsPerMinute", "fullSleepBreathsPerMinute", "value"], (s, n) => (s.respiratoryRate = Number(n.toFixed(1))));
    applyPoints(weight.points, weight.type, ["weightGrams", "kilograms", "value"], (s, n) => (s.weightKg = Number((n > 1000 ? n / 1000 : n).toFixed(1))));
    applyPoints(bodyFat.points, bodyFat.type, ["percentage", "value"], (s, n) => (s.bodyFatPercent = Number(n.toFixed(1))));

    // Sleep ----------------------------------------------------------------------
    for (const p of sleep.points) {
      const body = sub(p, "sleep") as Json;
      const wakeDate = itemDate(p, tz, "end");
      const s = snapFor(wakeDate);
      if (!s) continue;

      const start = findValue(body, ["startTime"]);
      const end = findValue(body, ["endTime"]);
      if (typeof start === "string") s.sleepStart = start;
      if (typeof end === "string") s.sleepEnd = end;

      let deep = 0, light = 0, rem = 0, awake = 0;
      const stages = (findValue(body, ["stages"]) as Json[] | null) ?? [];
      if (Array.isArray(stages)) {
        for (const st of stages) {
          const mins =
            minutesBetween(findValue(st, ["startTime"]), findValue(st, ["endTime"])) ??
            Math.round((findNumber(st, ["durationMinutes"]) ?? 0));
          const type = String(findValue(st, ["type", "stageType", "stage"]) ?? "").toUpperCase();
          if (type.includes("DEEP")) deep += mins;
          else if (type.includes("REM")) rem += mins;
          else if (type.includes("AWAKE") || type.includes("WAKE")) awake += mins;
          else if (type.includes("LIGHT") || type.includes("ASLEEP")) light += mins;
        }
      }

      const summary = findValue(body, ["summary"]);
      const asleepFromSummary = summary ? findNumber(summary, ["minutesAsleep", "asleepMinutes"]) : null;
      const total = minutesBetween(start, end);
      const asleep = deep + light + rem;

      s.sleepMinutes =
        asleep > 0 ? asleep : asleepFromSummary != null ? Math.round(asleepFromSummary) : total != null ? Math.max(0, total - awake) : s.sleepMinutes;
      if (deep) s.sleepDeepMinutes = (s.sleepDeepMinutes ?? 0) + deep;
      if (light) s.sleepLightMinutes = (s.sleepLightMinutes ?? 0) + light;
      if (rem) s.sleepRemMinutes = (s.sleepRemMinutes ?? 0) + rem;
      if (awake) s.sleepAwakeMinutes = (s.sleepAwakeMinutes ?? 0) + awake;
    }

    // Workouts -------------------------------------------------------------------
    for (const p of exercise.points) {
      const body = sub(p, "exercise") as Json;
      const s = snapFor(itemDate(p, tz));
      if (!s) continue;
      const start = findValue(body, ["startTime"]);
      const end = findValue(body, ["endTime"]);
      const duration = minutesBetween(start, end) ?? Math.round(findNumber(body, ["durationMinutes"]) ?? 0);
      const rawType = String(findValue(body, ["exerciseType", "activityType", "type", "displayName"]) ?? "Workout");
      const workout: WorkoutSummary = {
        id: String(p.name ?? `${s.date}-${s.workouts.length}`),
        type: rawType.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()),
        startTime: typeof start === "string" ? start : `${s.date}T00:00:00Z`,
        durationMinutes: duration,
        calories: caloriesOf(body),
        avgHeartRate: avgHeartRateOf(body),
        distanceMeters: distanceOf(body),
      };
      s.workouts.push(workout);
    }

    for (const d of [endDate, shiftDateStr(endDate, -1)]) {
      const snap = byDate.get(d);
      if (!snap) continue;
      const hs = await fetchHourlySteps(token, d, tz);
      if (hs.hours) snap.hourlySteps = hs.hours;
      else if (hs.error) warnings.push(hs.error);
    }

    const snapshots = Array.from(byDate.values());
    const hasAnyData = snapshots.some(
      (s) => s.steps != null || s.sleepMinutes != null || s.restingHeartRate != null || s.workouts.length > 0,
    );
    if (!hasAnyData && warnings.length === 0) {
      warnings.push("API calls succeeded but no values could be parsed. Open /api/admin/debug to inspect raw responses.");
    }

    await upsertHealthSnapshots(snapshots);
    const todaySteps = byDate.get(endDate)?.steps;
    if (todaySteps != null) await recordActivityPulse(todaySteps);
    await recordSyncLog({
      provider: "google_health",
      status: warnings.length && !hasAnyData ? "error" : "success",
      daysSynced: snapshots.length,
      errorMessage: warnings.length ? warnings.join(" | ").slice(0, 900) : null,
    });

    return { daysSynced: snapshots.length, dates: snapshots.map((s) => s.date), warnings };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown sync error";
    await recordSyncLog({ provider: "google_health", status: "error", daysSynced: 0, errorMessage: message.slice(0, 900) });
    throw err;
  }
}

/** Admin debug helper: probe candidate data types and return truncated raw responses. */
export async function probeGoogleHealth(): Promise<Record<string, unknown>> {
  const token = await getValidAccessToken();
  const tz = getOwnerTimezone();
  const end = getTodayDateString(tz);
  const start = shiftDateStr(end, -3);
  const types = [
    "steps", "distance", "floors", "total-calories", "active-calories", "active-minutes", "active-zone-minutes",
    "sleep", "exercise", "heart-rate", "resting-heart-rate", "daily-resting-heart-rate",
    "heart-rate-variability", "daily-heart-rate-variability", "oxygen-saturation", "daily-oxygen-saturation",
    "respiratory-rate", "daily-respiratory-rate", "weight", "body-fat",
  ];
  const out: Record<string, unknown> = {};
  await Promise.all(
    types.map(async (t) => {
      const r = await healthRequest(token, `/users/me/dataTypes/${t}/dataPoints`, { query: { pageSize: "2" } });
      out[`list:${t}`] = { status: r.status, body: r.text.slice(0, 1200) };
    }),
  );
  const rr = await dailyRollUp(token, "steps", start, end);
  out["rollup:steps"] = rr.error ?? rr.points.slice(0, 3);
  return out;
}
