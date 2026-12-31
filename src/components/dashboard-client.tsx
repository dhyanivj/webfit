"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Activity,
  BedDouble,
  Code2,
  Dumbbell,
  Flame,
  Footprints,
  HeartPulse,
  Moon,
  Clock3,
  Settings2,
  Sparkles,
  Wind,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { PublicHealthPayload } from "@/lib/types";
import type { LiveStatus } from "@/lib/status";
import { StatusHero } from "./status-hero";
import { KIND_COLOR, buildTimeline, hourLabel } from "@/lib/timeline";
import { cn, formatDuration, formatRelativeTime } from "@/lib/utils";

interface DashboardClientProps {
  initialData: PublicHealthPayload;
  initialStatus: LiveStatus;
}

function formatShortDate(dateStr: string): string {
  const [, month, day] = dateStr.split("-").map(Number);
  const d = new Date(Date.UTC(2026, (month ?? 1) - 1, day ?? 1));
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function formatClockTime(iso: string | null | undefined, tz: string): string {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return "—";
  }
}

const emptySubscribe = () => () => { };

export function DashboardClient({ initialData, initialStatus }: DashboardClientProps) {
  const router = useRouter();
  const [range, setRange] = useState<"7d" | "30d">("7d");

  // Re-fetch the page data every 15 minutes (only while visible) to keep numbers and the badge current.
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 15 * 60_000);
    return () => clearInterval(id);
  }, [router]);
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const { today, history, stats, isDemo, notice, lastSyncedAt, ownerName, timezone } =
    initialData;

  const slicedHistory = useMemo(
    () => (range === "7d" ? history.slice(-7) : history.slice(-30)),
    [history, range],
  );

  const chartData = useMemo(
    () =>
      slicedHistory.map((d) => ({
        date: formatShortDate(d.date),
        sleepHours:
          d.sleepMinutes != null ? Number((d.sleepMinutes / 60).toFixed(1)) : null,
        deepHours:
          d.sleepDeepMinutes != null
            ? Number((d.sleepDeepMinutes / 60).toFixed(2))
            : 0,
        remHours:
          d.sleepRemMinutes != null
            ? Number((d.sleepRemMinutes / 60).toFixed(2))
            : 0,
        lightHours:
          d.sleepLightMinutes != null
            ? Number((d.sleepLightMinutes / 60).toFixed(2))
            : 0,
        steps: d.steps ?? 0,
        activeMinutes: d.activeZoneMinutes ?? 0,
        restingHr: d.restingHeartRate,
        hrv: d.hrvMs,
      })),
    [slicedHistory],
  );

  const recentWorkouts = useMemo(() => {
    return [...history]
      .reverse()
      .flatMap((d) =>
        (d.workouts ?? []).map((w) => ({
          ...w,
          date: d.date,
        })),
      )
      .slice(0, 20);
  }, [history]);

  const timeline = useMemo(
    () =>
      today
        ? buildTimeline(history, timezone, today.date, new Date(initialData.now))
          .slice()
          .reverse()
        : [],
    [history, timezone, today, initialData.now],
  );

  const stepGoal = 10000;
  const todaySteps = today?.steps ?? 0;
  const stepPct = Math.min(100, Math.round((todaySteps / stepGoal) * 100));

  const sleepTotalStages =
    (today?.sleepDeepMinutes ?? 0) +
    (today?.sleepRemMinutes ?? 0) +
    (today?.sleepLightMinutes ?? 0) +
    (today?.sleepAwakeMinutes ?? 0);

  const stagePct = (mins: number | null | undefined) => {
    if (!mins || sleepTotalStages === 0) return 0;
    return Math.max(4, Math.round((mins / sleepTotalStages) * 100));
  };

  const titlePrefix =
    ownerName === "My" ? "Live Fitbit & Health" : `${ownerName}'s Fitbit & Health`;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Header */}
      <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-400 ring-1 ring-indigo-500/30">
              <Activity className="h-4 w-4" />
            </span>
            <h1 className="text-xl font-semibold tracking-tight text-zinc-50 sm:text-2xl">
              {titlePrefix}
            </h1>
          </div>

        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-2 rounded-full border border-zinc-800 bg-zinc-900/80 px-3 py-1.5 text-xs text-zinc-300">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
            <span>Synced {formatRelativeTime(lastSyncedAt)}</span>
          </div>

          <Link
            href="/api/health"
            className="inline-flex items-center gap-1.5 rounded-full border border-zinc-800 bg-zinc-900/80 px-3 py-1.5 text-xs text-zinc-300 transition hover:border-zinc-700 hover:text-zinc-100"
          >
            <Code2 className="h-3.5 w-3.5 text-zinc-400" />
            JSON API
          </Link>

          <Link
            href="/connect"
            title="Admin & Sync Setup"
            className="inline-flex items-center gap-1.5 rounded-full border border-zinc-800 bg-zinc-900/80 px-3 py-1.5 text-xs text-zinc-400 transition hover:border-zinc-700 hover:text-zinc-100"
          >
            <Settings2 className="h-3.5 w-3.5" />
            Setup
          </Link>
        </div>
      </header>

      {/* Demo Banner */}
      {notice && (
        <div className="mb-6 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
          {notice === "stale-cache"
            ? "Live data is temporarily unavailable. Showing the last known values."
            : "Data is temporarily unavailable. Please check back soon."}
        </div>
      )}

      {isDemo && (
        <div className="mb-6 flex flex-col gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 shrink-0 text-amber-400" />
            <span>
              <strong>Preview Mode:</strong> Showing sample Fitbit data. Connect Postgres
              and your Google Health account in{" "}
              <Link href="/connect" className="underline underline-offset-2">
                /connect
              </Link>{" "}
              to display your live stats.
            </span>
          </div>
        </div>
      )}

      {/* Today Hero Bento Grid */}
      <StatusHero initial={initialStatus} timezone={timezone} />

      <section aria-label="Today's Metrics" className="grid grid-cols-1 gap-4 md:grid-cols-12">
        {/* Sleep Hero Card */}
        <div className="flex flex-col justify-between rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-5 md:col-span-5">
          <div>
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-indigo-400">
                <BedDouble className="h-3.5 w-3.5" />
                Slept Today
              </span>
              {today?.sleepScore != null && (
                <span className="rounded-full bg-indigo-500/15 px-2.5 py-0.5 text-xs font-medium text-indigo-300 ring-1 ring-indigo-500/30">
                  Score {today.sleepScore}
                </span>
              )}
            </div>

            <div className="mt-3 flex items-baseline gap-3">
              <span className="text-4xl font-bold tracking-tight text-zinc-50">
                {formatDuration(today?.sleepMinutes)}
              </span>
              {stats.avgSleepMinutes7d != null && (
                <span className="text-xs text-zinc-400">
                  7d avg {formatDuration(stats.avgSleepMinutes7d)}
                </span>
              )}
            </div>

            <div className="mt-1.5 flex items-center gap-2 text-xs text-zinc-400">
              <Moon className="h-3.5 w-3.5 text-zinc-500" />
              <span>
                {formatClockTime(today?.sleepStart, timezone)} →{" "}
                {formatClockTime(today?.sleepEnd, timezone)}
              </span>
            </div>
          </div>

          {/* Sleep Stages Stacked Bar */}
          <div className="mt-5">
            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-zinc-800">
              {sleepTotalStages > 0 ? (
                <>
                  <div
                    style={{ width: `${stagePct(today?.sleepDeepMinutes)}%` }}
                    className="bg-indigo-500"
                    title={`Deep: ${formatDuration(today?.sleepDeepMinutes)}`}
                  />
                  <div
                    style={{ width: `${stagePct(today?.sleepRemMinutes)}%` }}
                    className="bg-violet-400"
                    title={`REM: ${formatDuration(today?.sleepRemMinutes)}`}
                  />
                  <div
                    style={{ width: `${stagePct(today?.sleepLightMinutes)}%` }}
                    className="bg-sky-400/80"
                    title={`Light: ${formatDuration(today?.sleepLightMinutes)}`}
                  />
                  <div
                    style={{ width: `${stagePct(today?.sleepAwakeMinutes)}%` }}
                    className="bg-zinc-600"
                    title={`Awake: ${formatDuration(today?.sleepAwakeMinutes)}`}
                  />
                </>
              ) : (
                <div className="w-full bg-zinc-800" />
              )}
            </div>

            <div className="mt-3 grid grid-cols-4 gap-2 text-xs">
              <div>
                <div className="flex items-center gap-1 text-zinc-400">
                  <span className="h-2 w-2 rounded-full bg-indigo-500" /> Deep
                </div>
                <div className="mt-0.5 font-mono text-zinc-200">
                  {formatDuration(today?.sleepDeepMinutes)}
                </div>
              </div>
              <div>
                <div className="flex items-center gap-1 text-zinc-400">
                  <span className="h-2 w-2 rounded-full bg-violet-400" /> REM
                </div>
                <div className="mt-0.5 font-mono text-zinc-200">
                  {formatDuration(today?.sleepRemMinutes)}
                </div>
              </div>
              <div>
                <div className="flex items-center gap-1 text-zinc-400">
                  <span className="h-2 w-2 rounded-full bg-sky-400/80" /> Light
                </div>
                <div className="mt-0.5 font-mono text-zinc-200">
                  {formatDuration(today?.sleepLightMinutes)}
                </div>
              </div>
              <div>
                <div className="flex items-center gap-1 text-zinc-400">
                  <span className="h-2 w-2 rounded-full bg-zinc-600" /> Awake
                </div>
                <div className="mt-0.5 font-mono text-zinc-200">
                  {formatDuration(today?.sleepAwakeMinutes)}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Activity Card */}
        <div className="flex flex-col justify-between rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-5 md:col-span-4">
          <div>
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-emerald-400">
                <Footprints className="h-3.5 w-3.5" />
                Activity Today
              </span>
              <span className="text-xs font-mono text-zinc-400">{stepPct}% of 10k</span>
            </div>

            <div className="mt-3 flex items-baseline gap-2.5">
              <span className="text-4xl font-bold tracking-tight text-zinc-50">
                {today?.steps != null ? today.steps.toLocaleString() : "—"}
              </span>
              <span className="text-sm text-zinc-400">steps</span>
            </div>

            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-zinc-800">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all"
                style={{ width: `${stepPct}%` }}
              />
            </div>
          </div>

          <div className="mt-5 grid grid-cols-3 gap-3 border-t border-zinc-800/80 pt-4 text-xs">
            <div>
              <span className="text-zinc-400">Distance</span>
              <div className="mt-0.5 font-mono text-sm font-medium text-zinc-100">
                {today?.distanceMeters != null
                  ? `${(today.distanceMeters / 1000).toFixed(1)} km`
                  : "—"}
              </div>
            </div>
            <div>
              <span className="text-zinc-400">Active Min</span>
              <div className="mt-0.5 font-mono text-sm font-medium text-zinc-100">
                {today?.activeZoneMinutes != null
                  ? `${today.activeZoneMinutes}m`
                  : "—"}
              </div>
            </div>
            <div>
              <span className="flex items-center gap-1 text-zinc-400">
                <Flame className="h-3 w-3 text-amber-400" /> Burned
              </span>
              <div className="mt-0.5 font-mono text-sm font-medium text-zinc-100">
                {today?.caloriesTotal != null
                  ? `${today.caloriesTotal.toLocaleString()}`
                  : "—"}
              </div>
            </div>
          </div>
        </div>

        {/* Heart & Recovery Card */}
        <div className="flex flex-col justify-between rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-5 md:col-span-3">
          <div>
            <span className="inline-flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-rose-400">
              <HeartPulse className="h-3.5 w-3.5" />
              Heart & Recovery
            </span>

            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-4xl font-bold tracking-tight text-zinc-50">
                {today?.restingHeartRate ?? "—"}
              </span>
              <span className="text-sm text-zinc-400">bpm RHR</span>
            </div>
            {stats.avgRestingHr7d != null && (
              <p className="mt-1 text-xs text-zinc-400">
                7d avg {stats.avgRestingHr7d} bpm
              </p>
            )}
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 border-t border-zinc-800/80 pt-4 text-xs">
            <div>
              <span className="text-zinc-400">HRV</span>
              <div className="mt-0.5 font-mono text-sm font-medium text-zinc-100">
                {today?.hrvMs != null ? `${today.hrvMs} ms` : "—"}
              </div>
            </div>
            <div>
              <span className="text-zinc-400">SpO2</span>
              <div className="mt-0.5 font-mono text-sm font-medium text-zinc-100">
                {today?.spo2Percent != null ? `${today.spo2Percent}%` : "—"}
              </div>
            </div>
            <div className="col-span-2 flex items-center justify-between text-zinc-400">
              <span className="inline-flex items-center gap-1">
                <Wind className="h-3 w-3 text-sky-400" /> Resp. Rate
              </span>
              <span className="font-mono text-zinc-200">
                {today?.respiratoryRate != null ? `${today.respiratoryRate} br/m` : "—"}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Trends Header + Range Toggle */}
      <div className="mt-8 mb-4 flex items-center justify-between">
        <h2 className="text-base font-semibold text-zinc-100">Trends & History</h2>
        <div className="inline-flex rounded-lg border border-zinc-800 bg-zinc-900/80 p-0.5 text-xs">
          {(["7d", "30d"] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              className={cn(
                "rounded-md px-3 py-1 font-medium transition",
                range === r
                  ? "bg-zinc-800 text-zinc-50"
                  : "text-zinc-400 hover:text-zinc-200",
              )}
            >
              {r === "7d" ? "7 Days" : "30 Days"}
            </button>
          ))}
        </div>
      </div>

      {/* Charts Bento Grid */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Sleep Stages Chart */}
        <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-medium text-zinc-200">Sleep Duration (hrs)</h3>
            <span className="text-xs text-zinc-400">Deep / REM / Light</span>
          </div>
          <div className="h-52 w-full">
            {mounted ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                  <XAxis dataKey="date" stroke="#71717a" fontSize={11} tickLine={false} />
                  <YAxis stroke="#71717a" fontSize={11} tickLine={false} width={28} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#18181b",
                      borderColor: "#27272a",
                      borderRadius: "0.75rem",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="deepHours" stackId="s" fill="#6366f1" name="Deep (h)" />
                  <Bar dataKey="remHours" stackId="s" fill="#a78bfa" name="REM (h)" />
                  <Bar
                    dataKey="lightHours"
                    stackId="s"
                    fill="#38bdf8"
                    radius={[4, 4, 0, 0]}
                    name="Light (h)"
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full w-full animate-pulse rounded-xl bg-zinc-800/40" />
            )}
          </div>
        </div>

        {/* Steps Chart */}
        <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-medium text-zinc-200">Daily Steps</h3>
            <span className="text-xs text-zinc-400">
              7d avg {stats.avgSteps7d?.toLocaleString() ?? "—"}
            </span>
          </div>
          <div className="h-52 w-full">
            {mounted ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData}>
                  <defs>
                    <linearGradient id="stepsGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                  <XAxis dataKey="date" stroke="#71717a" fontSize={11} tickLine={false} />
                  <YAxis stroke="#71717a" fontSize={11} tickLine={false} width={38} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#18181b",
                      borderColor: "#27272a",
                      borderRadius: "0.75rem",
                      fontSize: "12px",
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="steps"
                    stroke="#10b981"
                    strokeWidth={2}
                    fill="url(#stepsGrad)"
                    name="Steps"
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full w-full animate-pulse rounded-xl bg-zinc-800/40" />
            )}
          </div>
        </div>

        {/* Resting HR & HRV Chart */}
        <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-medium text-zinc-200">Resting HR & HRV</h3>
            <span className="text-xs text-zinc-400">bpm / ms</span>
          </div>
          <div className="h-52 w-full">
            {mounted ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                  <XAxis dataKey="date" stroke="#71717a" fontSize={11} tickLine={false} />
                  <YAxis stroke="#71717a" fontSize={11} tickLine={false} width={28} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#18181b",
                      borderColor: "#27272a",
                      borderRadius: "0.75rem",
                      fontSize: "12px",
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="restingHr"
                    stroke="#fb7185"
                    strokeWidth={2}
                    dot={false}
                    name="RHR (bpm)"
                  />
                  <Line
                    type="monotone"
                    dataKey="hrv"
                    stroke="#38bdf8"
                    strokeWidth={2}
                    dot={false}
                    name="HRV (ms)"
                  />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full w-full animate-pulse rounded-xl bg-zinc-800/40" />
            )}
          </div>
        </div>
      </section>

      {/* Bottom Row: Workouts & Body */}
      <section className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-5">
          <div className="mb-3 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-sm font-medium text-zinc-200">
              <Clock3 className="h-4 w-4 text-indigo-400" />
              Today, hour by hour
            </span>
            <span className="text-xs text-zinc-400">from Fitbit data</span>
          </div>

          {timeline.length === 0 ? (
            <p className="py-6 text-center text-sm text-zinc-500">No data for today yet.</p>
          ) : (
            <div className="max-h-[22rem] divide-y divide-zinc-800/70 overflow-y-auto pr-1">
              {timeline.map((r) => (
                <div
                  key={r.hour}
                  className={cn(
                    "flex items-center justify-between gap-2 py-2 text-sm",
                    r.current && "rounded-lg bg-zinc-800/40 px-2",
                  )}
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ background: KIND_COLOR[r.kind] }}
                    />
                    <span className="w-12 shrink-0 font-mono text-xs text-zinc-500">
                      {hourLabel(r.hour)}
                    </span>
                    <span className={cn("font-medium", r.kind === "nodata" ? "text-zinc-500" : "text-zinc-100")}>
                      {r.label}
                    </span>
                    {r.current && (
                      <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                        now
                      </span>
                    )}
                  </div>
                  <span className="font-mono text-xs text-zinc-300">{r.detail ?? ""}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-5">
          <div className="mb-3 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-sm font-medium text-zinc-200">
              <Dumbbell className="h-4 w-4 text-amber-400" />
              Recent Workouts
            </span>
            <span className="text-xs text-zinc-400">
              {stats.totalWorkouts30d} sessions in 30d
            </span>
          </div>

          {recentWorkouts.length === 0 ? (
            <p className="py-6 text-center text-sm text-zinc-500">
              No workouts logged in the last 30 days.
            </p>
          ) : (
            <div className="max-h-[22rem] divide-y divide-zinc-800/70 overflow-y-auto pr-1">
              {recentWorkouts.map((w) => (
                <div
                  key={w.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
                >
                  <div>
                    <span className="font-medium text-zinc-100">{w.type}</span>
                    <span className="ml-2 text-xs text-zinc-500">{formatShortDate(w.date)}</span>
                  </div>
                  <div className="flex items-center gap-4 font-mono text-xs text-zinc-300">
                    <span>{w.durationMinutes}m</span>
                    {w.distanceMeters != null && w.distanceMeters >= 100 && (
                      <span>{(w.distanceMeters / 1000).toFixed(1)} km</span>
                    )}
                    {w.calories != null && <span>{Math.round(w.calories)} kcal</span>}
                    {w.avgHeartRate != null && (
                      <span className="text-rose-400">{Math.round(w.avgHeartRate)} bpm</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <p className="mt-6 text-center text-xs text-zinc-600">
        Timezone <span className="font-mono">{timezone}</span>
      </p>
    </div>
  );
}
