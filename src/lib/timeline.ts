import type { DailyHealthSnapshot } from "./types";
import { addDays, zonedToUtc } from "./tz";

export type TimelineKind = "sleep" | "workout" | "active" | "light" | "rest" | "nodata";

export interface TimelineRow {
  hour: number;
  kind: TimelineKind;
  label: string;
  detail: string | null;
  current: boolean;
}

export const KIND_COLOR: Record<TimelineKind, string> = {
  sleep: "#6366f1",
  workout: "#fb7185",
  active: "#34d399",
  light: "#2dd4bf",
  rest: "#71717a",
  nodata: "#3f3f46",
};

const HOUR = 3_600_000;

function overlapMinutes(aStart: number, aEnd: number, bStart: number, bEnd: number): number {
  return Math.max(0, Math.min(aEnd, bEnd) - Math.max(aStart, bStart)) / 60_000;
}

function localHour(date: Date, timeZone: string): number {
  return Number(new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", hour12: false }).format(date)) % 24;
}

export function hourLabel(h: number): string {
  const suffix = h < 12 ? "AM" : "PM";
  return `${h % 12 || 12} ${suffix}`;
}

/** One row per hour of today (up to the current hour), classified from Fitbit data. */
export function buildTimeline(
  history: DailyHealthSnapshot[],
  timeZone: string,
  todayDate: string,
  now: Date,
): TimelineRow[] {
  const today = history.find((d) => d.date === todayDate);
  const yesterday = history.find((d) => d.date === addDays(todayDate, -1));
  const sleeps = [today, yesterday]
    .filter((d): d is DailyHealthSnapshot => !!d && !!d.sleepStart && !!d.sleepEnd)
    .map((d) => ({ s: Date.parse(d.sleepStart as string), e: Date.parse(d.sleepEnd as string) }))
    .filter((x) => Number.isFinite(x.s) && Number.isFinite(x.e));
  const workouts = (today?.workouts ?? []).map((w) => ({
    type: w.type,
    s: Date.parse(w.startTime),
    e: Date.parse(w.startTime) + w.durationMinutes * 60_000,
  }));

  const current = localHour(now, timeZone);
  const rows: TimelineRow[] = [];

  for (let h = 0; h <= current; h++) {
    const hs = zonedToUtc(todayDate, `${String(h).padStart(2, "0")}:00`, timeZone).getTime();
    const he = hs + HOUR;
    const isCurrent = h === current;
    const steps = today?.hourlySteps?.[h] ?? null;

    const asleep = Math.round(sleeps.reduce((m, x) => m + overlapMinutes(hs, he, x.s, x.e), 0));
    if (asleep >= 30) {
      rows.push({ hour: h, kind: "sleep", label: "Sleeping", detail: asleep >= 55 ? "all hour" : `${asleep} min`, current: isCurrent });
      continue;
    }

    let best: { type: string; mins: number } | null = null;
    for (const w of workouts) {
      const mins = Math.round(overlapMinutes(hs, he, w.s, w.e));
      if (mins >= 8 && (!best || mins > best.mins)) best = { type: w.type, mins };
    }
    if (best) {
      rows.push({ hour: h, kind: "workout", label: best.type, detail: `${best.mins} min`, current: isCurrent });
      continue;
    }

    if (steps == null) {
      rows.push({ hour: h, kind: "nodata", label: asleep > 0 ? "Winding down" : "No data", detail: null, current: isCurrent });
    } else if (steps >= 600) {
      rows.push({ hour: h, kind: "active", label: "Active", detail: `${steps.toLocaleString()} steps`, current: isCurrent });
    } else if (steps >= 100) {
      rows.push({ hour: h, kind: "light", label: "Light activity", detail: `${steps.toLocaleString()} steps`, current: isCurrent });
    } else {
      rows.push({ hour: h, kind: "rest", label: "Resting", detail: steps > 0 ? `${steps} steps` : null, current: isCurrent });
    }
  }
  return rows;
}
