import type { DailyHealthSnapshot } from "./types";
import { formatDuration } from "./utils";

export type StatusState = "sleeping" | "waking" | "active" | "workout" | "resting" | "busy";

export const STATUS_STATES: StatusState[] = [
  "sleeping",
  "waking",
  "active",
  "workout",
  "resting",
  "busy",
];

export type StatusSource = "manual" | "sleep-session" | "inferred" | "workout" | "steps" | "default";

export interface LiveStatus {
  state: StatusState;
  label: string;
  detail: string | null;
  since: string | null;
  source: StatusSource;
  updatedAt: string;
  /** True when the last Fitbit sync is older than ~90 minutes. */
  stale: boolean;
  /** The next scheduled block, if any (shown as "Up next"). */
  next: { label: string; startsAt: string } | null;
}

export interface StatusOverride {
  state: StatusState;
  label: string | null;
  expiresAt: string;
  setAt: string;
}

export interface ActivityPulse {
  ts: string;
  steps: number;
}

export const DEFAULT_LABELS: Record<StatusState, string> = {
  sleeping: "Sleeping",
  waking: "Just woke up",
  active: "On the move",
  workout: "Working out",
  resting: "Awake & chilling",
  busy: "Busy",
};

function localHour(date: Date, timeZone: string): number {
  const h = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    hour12: false,
  }).format(date);
  return Number(h) % 24;
}

function clock(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

interface ComputeInput {
  now: Date;
  timeZone: string;
  history: DailyHealthSnapshot[];
  /** Newest first. */
  pulses: ActivityPulse[];
  override: StatusOverride | null;
  lastSyncedAt: string | null;
  next?: { label: string; startsAt: string } | null;
}

export function computeStatus(input: ComputeInput): LiveStatus {
  const { now, timeZone, history, pulses, override, lastSyncedAt } = input;
  const next = input.next ?? null;
  const nowMs = now.getTime();
  const lastSyncMs = lastSyncedAt ? Date.parse(lastSyncedAt) : null;
  const stale = lastSyncMs == null || nowMs - lastSyncMs > 90 * 60_000;
  const common = { updatedAt: now.toISOString(), stale, next };

  // 1. Manual override always wins until it expires.
  if (override && Date.parse(override.expiresAt) > nowMs) {
    return {
      ...common,
      state: override.state,
      label: override.label?.trim() || DEFAULT_LABELS[override.state],
      detail: `Until ${clock(override.expiresAt, timeZone)}`,
      since: override.setAt,
      source: "manual",
    };
  }

  // 2. Sleep sessions recorded by the watch.
  const sessions = history
    .filter((d) => d.sleepStart && d.sleepEnd)
    .map((d) => ({
      start: Date.parse(d.sleepStart as string),
      end: Date.parse(d.sleepEnd as string),
      minutes: d.sleepMinutes,
      startIso: d.sleepStart as string,
      endIso: d.sleepEnd as string,
    }))
    .filter((s) => Number.isFinite(s.start) && Number.isFinite(s.end))
    .sort((a, b) => b.end - a.end);
  const latest = sessions[0];

  if (latest && latest.start <= nowMs && nowMs <= latest.end) {
    return {
      ...common,
      state: "sleeping",
      label: DEFAULT_LABELS.sleeping,
      detail: `Asleep since ${clock(latest.startIso, timeZone)}`,
      since: latest.startIso,
      source: "sleep-session",
    };
  }

  if (latest && nowMs > latest.end && nowMs - latest.end < 90 * 60_000) {
    return {
      ...common,
      state: "waking",
      label: DEFAULT_LABELS.waking,
      detail: `Woke at ${clock(latest.endIso, timeZone)}${
        latest.minutes ? ` after ${formatDuration(latest.minutes)} of sleep` : ""
      }`,
      since: latest.endIso,
      source: "sleep-session",
    };
  }

  // 3. A workout in progress (or one that just ended).
  const recentDays = history.slice(-2);
  for (const day of recentDays) {
    for (const w of day.workouts ?? []) {
      const start = Date.parse(w.startTime);
      if (!Number.isFinite(start)) continue;
      const end = start + w.durationMinutes * 60_000;
      if (start <= nowMs && nowMs <= end + 10 * 60_000) {
        return {
          ...common,
          state: "workout",
          label: DEFAULT_LABELS.workout,
          detail: `${w.type} · ${w.durationMinutes} min`,
          since: w.startTime,
          source: "workout",
        };
      }
    }
  }

  // 4. Recent movement, from step counts recorded on each sync.
  const newest = pulses[0];
  let moving = false;
  let movedSteps = 0;
  if (newest && nowMs - Date.parse(newest.ts) <= 45 * 60_000) {
    const baseline = pulses.slice(1).find((p) => Date.parse(p.ts) <= Date.parse(newest.ts) - 5 * 60_000);
    if (baseline && newest.steps >= baseline.steps) {
      movedSteps = newest.steps - baseline.steps;
      moving = movedSteps >= 50;
    }
  }
  if (moving && newest) {
    return {
      ...common,
      state: "active",
      label: DEFAULT_LABELS.active,
      detail: `+${movedSteps.toLocaleString()} steps since the last check`,
      since: newest.ts,
      source: "steps",
    };
  }

  // 5. Night time with no movement: probably asleep before the watch has synced.
  const hour = localHour(now, timeZone);
  if (hour >= 22 || hour < 6) {
    return {
      ...common,
      state: "sleeping",
      label: DEFAULT_LABELS.sleeping,
      detail: "Probably asleep (night time, no movement)",
      since: null,
      source: "inferred",
    };
  }

  const today = history[history.length - 1];
  return {
    ...common,
    state: "resting",
    label: DEFAULT_LABELS.resting,
    detail: today?.steps != null ? `${today.steps.toLocaleString()} steps so far today` : null,
    since: null,
    source: "default",
  };
}
