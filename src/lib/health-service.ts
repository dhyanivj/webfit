import { getHealthSnapshots, isDatabaseConfigured } from "./db";
import { getDemoSnapshots } from "./demo-data";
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
