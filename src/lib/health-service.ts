import {
  getActiveStatusBlock,
  getHealthSnapshots,
  getNextStatusBlock,
  getRecentPulses,
  isDatabaseConfigured,
} from "./db";
import { PRESET_MAP, blockDisplayLabel } from "./presets";
import { getDemoSnapshots } from "./demo-data";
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

export async function getLiveStatus(payload?: PublicHealthPayload): Promise<LiveStatus> {
  const data = payload ?? (await getPublicHealthPayload(3));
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
