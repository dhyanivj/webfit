import {
  getActiveStatusBlock,
  getHealthSnapshots,
  getNextStatusBlock,
  getRecentPulses,
  isDatabaseConfigured,
} from "./db";
import { PRESET_MAP, blockDisplayLabel } from "./presets";
import { getDemoSnapshots } from "./demo-data";
import { after } from "next/server";
import { syncGoogleHealthData } from "./google-health";
import { computeStatus, type LiveStatus } from "./status";
import type { DailyHealthSnapshot, PublicHealthPayload } from "./types";
import { getOwnerTimezone, getTodayDateString } from "./utils";

// ---------------------------------------------------------------------------
// Small per-instance cache. It does two jobs:
//  1. fewer database wake-ups (Neon's free plan bills compute while awake), and
//  2. keeps the "last known data" so a database error never turns into fake data.
// ---------------------------------------------------------------------------
interface CacheEntry {
  at: number;
  value: unknown;
}

declare global {
  var __webfitCache: Map<string, CacheEntry> | undefined;
  var __webfitLastAutoSync: number | undefined;
}

const store = (globalThis.__webfitCache ??= new Map<string, CacheEntry>());

async function cached<T>(
  key: string,
  ttlMs: number,
  fn: () => Promise<T>,
): Promise<{ value: T; stale: boolean }> {
  const hit = store.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return { value: hit.value as T, stale: false };
  try {
    const value = await fn();
    store.set(key, { at: Date.now(), value });
    return { value, stale: false };
  } catch (err) {
    if (hit) return { value: hit.value as T, stale: true }; // last known data
    throw err;
  }
}

/** Mark cached data as expired (kept as a fallback). Call after any write. */
export function clearServerCache() {
  for (const e of store.values()) e.at = 0;
}

const HISTORY_TTL = 2 * 60_000;
const STATUS_TTL = 30_000;
const HISTORY_DAYS = 90;

function average(nums: Array<number | null | undefined>): number | null {
  const valid = nums.filter((n): n is number => n != null && Number.isFinite(n));
  if (valid.length === 0) return null;
  return Math.round(valid.reduce((a, b) => a + b, 0) / valid.length);
}

export async function getPublicHealthPayload(days = 30): Promise<PublicHealthPayload> {
  const ownerName = process.env.NEXT_PUBLIC_OWNER_NAME || "My";
  const timezone = getOwnerTimezone();

  let history: DailyHealthSnapshot[] = [];
  let isDemo = false;
  let notice: PublicHealthPayload["notice"] = null;

  if (!isDatabaseConfigured()) {
    // No database at all: this is a fresh checkout, show sample data.
    history = getDemoSnapshots(days);
    isDemo = true;
  } else {
    try {
      const res = await cached("history", HISTORY_TTL, () => getHealthSnapshots(HISTORY_DAYS));
      history = res.value.slice(-days);
      if (res.stale) notice = "stale-cache";
    } catch {
      // Database unreachable and nothing cached: never invent numbers.
      history = [];
      notice = "unavailable";
    }
  }

  const todayDate = getTodayDateString(timezone);
  const today =
    history.find((s) => s.date === todayDate) ?? history[history.length - 1] ?? null;

  const last7 = history.slice(-7);
  const lastSyncedAt =
    history
      .map((h) => h.syncedAt)
      .sort()
      .at(-1) ?? null;

  const totalWorkouts30d = history
    .slice(-30)
    .reduce((sum, day) => sum + (day.workouts?.length ?? 0), 0);

  return {
    ownerName,
    timezone,
    isDemo,
    notice,
    now: new Date().toISOString(),
    lastSyncedAt,
    today,
    history,
    stats: {
      avgSleepMinutes7d: average(last7.map((d) => d.sleepMinutes)),
      avgSteps7d: average(last7.map((d) => d.steps)),
      avgRestingHr7d: average(last7.map((d) => d.restingHeartRate)),
      totalWorkouts30d,
    },
  };
}

// The GitHub Action syncs every 30 minutes. This is only a safety net for when it
// is late or failing, so it waits well past that before kicking in.
const AUTO_SYNC_AFTER_MS = 40 * 60_000;

function triggerBackgroundSync(lastSyncedAt: string | null, payload: PublicHealthPayload) {
  if (payload.isDemo || payload.notice === "unavailable" || !isDatabaseConfigured()) return;
  const age = lastSyncedAt ? Date.now() - Date.parse(lastSyncedAt) : Infinity;
  if (age < AUTO_SYNC_AFTER_MS) return;
  const last = globalThis.__webfitLastAutoSync ?? 0;
  if (Date.now() - last < 5 * 60_000) return; // at most one attempt per 5 min per instance
  globalThis.__webfitLastAutoSync = Date.now();
  after(async () => {
    try {
      await syncGoogleHealthData(2);
      clearServerCache();
    } catch {
      // errors are recorded in sync_logs by the sync itself
    }
  });
}

export async function getLiveStatus(payload?: PublicHealthPayload): Promise<LiveStatus> {
  const data = payload ?? (await getPublicHealthPayload(3));
  const now = new Date();

  if (data.notice === "unavailable") {
    return {
      state: "resting",
      label: "Status unavailable",
      detail: "Data is temporarily unavailable. Please check back soon.",
      since: null,
      source: "default",
      updatedAt: now.toISOString(),
      stale: true,
      next: null,
    };
  }

  triggerBackgroundSync(data.lastSyncedAt, data);

  let pulses: Awaited<ReturnType<typeof getRecentPulses>> = [];
  let active: Awaited<ReturnType<typeof getActiveStatusBlock>> = null;
  let nextBlock: Awaited<ReturnType<typeof getNextStatusBlock>> = null;

  if (isDatabaseConfigured()) {
    try {
      const res = await cached("status-inputs", STATUS_TTL, () =>
        Promise.all([getRecentPulses(8), getActiveStatusBlock(), getNextStatusBlock(48)]),
      );
      [pulses, active, nextBlock] = res.value;
      // A cached block may have ended since it was fetched.
      if (active && Date.parse(active.endAt) <= now.getTime()) active = null;
      if (nextBlock && Date.parse(nextBlock.startAt) <= now.getTime()) nextBlock = null;
    } catch {
      // Falls back to sleep/time-of-day inference if the tables are unreachable.
    }
  }

  const preset = active ? PRESET_MAP[active.preset] : null;
  return computeStatus({
    now,
    timeZone: data.timezone,
    history: data.history,
    pulses,
    override:
      active && preset
        ? {
            state: preset.state,
            label: blockDisplayLabel(active),
            expiresAt: active.endAt,
            setAt: active.startAt,
          }
        : null,
    lastSyncedAt: data.isDemo ? null : data.lastSyncedAt,
    next: nextBlock ? { label: blockDisplayLabel(nextBlock), startsAt: nextBlock.startAt } : null,
  });
}
