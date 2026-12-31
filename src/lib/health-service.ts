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

  if (isDatabaseConfigured()) {
    try {
      history = await getHealthSnapshots(days);
    } catch {
      history = [];
    }
  }

  if (history.length === 0) {
    history = getDemoSnapshots(days);
    isDemo = true;
  }

  const todayDate = getTodayDateString(timezone);
  const today =
    history.find((s) => s.date === todayDate) ??
    history[history.length - 1] ??
    null;

  const last7 = history.slice(-7);
  const lastSyncedAt =
    history
      .map((h) => h.syncedAt)
      .sort()
      .at(-1) ?? null;

  const totalWorkouts30d = history.reduce(
    (sum, day) => sum + (day.workouts?.length ?? 0),
    0,
  );

  return {
    ownerName,
    timezone,
    isDemo,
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

declare global {
  var __webfitLastAutoSync: number | undefined;
}

/**
 * Self-healing sync: if the stored data is older than 10 minutes, refresh it in the
 * background after the response is sent. Backs up the scheduled GitHub Action.
 */
function triggerBackgroundSync(lastSyncedAt: string | null, isDemo: boolean) {
  if (isDemo || !isDatabaseConfigured()) return;
  const age = lastSyncedAt ? Date.now() - Date.parse(lastSyncedAt) : Infinity;
  if (age < 10 * 60_000) return;
  const last = globalThis.__webfitLastAutoSync ?? 0;
  if (Date.now() - last < 60_000) return; // at most one attempt per minute per instance
  globalThis.__webfitLastAutoSync = Date.now();
  after(async () => {
    try {
      await syncGoogleHealthData(2);
    } catch {
      // errors are recorded in sync_logs by the sync itself
    }
  });
}

export async function getLiveStatus(payload?: PublicHealthPayload): Promise<LiveStatus> {
  const data = payload ?? (await getPublicHealthPayload(3));
  triggerBackgroundSync(data.lastSyncedAt, data.isDemo);
  let pulses: Awaited<ReturnType<typeof getRecentPulses>> = [];
  let active: Awaited<ReturnType<typeof getActiveStatusBlock>> = null;
  let nextBlock: Awaited<ReturnType<typeof getNextStatusBlock>> = null;

  if (isDatabaseConfigured()) {
    try {
      [pulses, active, nextBlock] = await Promise.all([
        getRecentPulses(8),
        getActiveStatusBlock(),
        getNextStatusBlock(48),
      ]);
    } catch {
      // Falls back to sleep/time-of-day inference if the tables are unreachable.
    }
  }

  const preset = active ? PRESET_MAP[active.preset] : null;
  return computeStatus({
    now: new Date(),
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
