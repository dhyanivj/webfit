"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CalendarClock, Lock, LogOut, RotateCcw, Trash2, Zap } from "lucide-react";
import { StatusHero } from "@/components/status-hero";
import { PRESETS, PRESET_MAP, blockDisplayLabel, type StatusBlock } from "@/lib/presets";
import type { LiveStatus } from "@/lib/status";
import { addDays, minutesOfDayRange, monthDay, weekdayShort, zonedToUtc } from "@/lib/tz";
import { cn } from "@/lib/utils";

interface ScheduleData {
  timezone: string;
  today: string;
  now: string;
  blocks: StatusBlock[];
}

const DURATIONS = [
  { label: "30 min", minutes: 30 },
  { label: "1 hour", minutes: 60 },
  { label: "2 hours", minutes: 120 },
  { label: "4 hours", minutes: 240 },
  { label: "Until I change it (24h)", minutes: 1440 },
];

function fmtTime(iso: string, timeZone: string) {
  return new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}

export default function AdminPage() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [data, setData] = useState<ScheduleData | null>(null);
  const [status, setStatus] = useState<LiveStatus | null>(null);
  const [heroKey, setHeroKey] = useState(0);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // quick set
  const [minutes, setMinutes] = useState(120);
  const [quickLabel, setQuickLabel] = useState("");

  // schedule form
  const [preset, setPreset] = useState("office");
  const [schedLabel, setSchedLabel] = useState("");
  const [startTime, setStartTime] = useState("10:00");
  const [endTime, setEndTime] = useState("18:00");
  const [days, setDays] = useState<string[]>([]);

  const load = useCallback(async () => {
    const st = await fetch("/api/admin/status", { cache: "no-store" }).then((r) => r.json());
    if (!st.authenticated) {
      setAuthed(false);
      return;
    }
    setAuthed(true);
    const [sched, live] = await Promise.all([
      fetch("/api/admin/schedule", { cache: "no-store" }).then((r) => r.json()),
      fetch("/api/status", { cache: "no-store" }).then((r) => r.json()),
    ]);
    setData(sched as ScheduleData);
    setStatus(live as LiveStatus);
    setHeroKey((k) => k + 1);
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      const st = await fetch("/api/admin/status", { cache: "no-store" }).then((r) => r.json());
      if (!alive) return;
      if (!st.authenticated) {
        setAuthed(false);
        return;
      }
      const [sched, live] = await Promise.all([
        fetch("/api/admin/schedule", { cache: "no-store" }).then((r) => r.json()),
        fetch("/api/status", { cache: "no-store" }).then((r) => r.json()),
      ]);
      if (!alive) return;
      setAuthed(true);
      setData(sched as ScheduleData);
      setStatus(live as LiveStatus);
    })();
    return () => {
      alive = false;
    };
  }, []);

  async function call(url: string, init: RequestInit, okText: string) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(url, init);
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) setMsg({ type: "err", text: body.error ?? "Something went wrong" });
      else {
        setMsg({ type: "ok", text: okText });
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  const json = (body: unknown): RequestInit => ({
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  async function login(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/admin/login", json({ password }));
      if (!res.ok) {
        setMsg({ type: "err", text: "Wrong password" });
        return;
      }
      setPassword("");
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    await fetch("/api/admin/logout", { method: "POST" });
    setAuthed(false);
    setData(null);
  }

  const dayList = useMemo(
    () => (data ? Array.from({ length: 7 }, (_, i) => addDays(data.today, i)) : []),
    [data],
  );

  function toggleDay(d: string) {
    setDays((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d]));
  }

  const nowIso = data?.now;

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-8">
      <div className="mb-6 flex items-center justify-between">
        <div className="flex items-center gap-4 text-sm">
          <Link href="/" className="text-zinc-400 transition hover:text-zinc-100">
            ← Dashboard
          </Link>
          <Link href="/connect" className="text-zinc-500 transition hover:text-zinc-300">
            Google connection
          </Link>
        </div>
        {authed && (
          <button type="button" onClick={logout} className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-200">
            <LogOut className="h-3.5 w-3.5" /> Sign out
          </button>
        )}
      </div>

      <h1 className="mb-1 text-2xl font-bold tracking-tight text-zinc-50">Status & schedule</h1>
      <p className="mb-5 text-sm text-zinc-400">
        Tap a status to show it on the public dashboard right now, or plan the week ahead.
      </p>

      {msg && (
        <div
          className={cn(
            "mb-4 rounded-xl border px-4 py-2.5 text-sm",
            msg.type === "ok"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
              : "border-rose-500/30 bg-rose-500/10 text-rose-200",
          )}
        >
          {msg.text}
        </div>
      )}

      {authed === null && <div className="h-40 animate-pulse rounded-2xl bg-zinc-900/60" />}

      {authed === false && (
        <form onSubmit={login} className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-6">
          <label className="block text-xs font-medium text-zinc-400">Admin password</label>
          <div className="mt-1.5 flex gap-2">
            <div className="relative flex-1">
              <Lock className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-zinc-500" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 py-2 pr-3 pl-9 text-sm text-zinc-100 outline-none focus:border-indigo-500"
              />
            </div>
            <button disabled={busy} className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50">
              Unlock
            </button>
          </div>
        </form>
      )}

      {authed && data && status && (
        <div className="space-y-6">
          <StatusHero key={heroKey} initial={status} timezone={data.timezone} />

          {/* Quick set */}
          <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="inline-flex items-center gap-2 text-sm font-semibold text-zinc-100">
                <Zap className="h-4 w-4 text-amber-400" /> Quick status
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={minutes}
                  onChange={(e) => setMinutes(Number(e.target.value))}
                  className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200"
                >
                  {DURATIONS.map((d) => (
                    <option key={d.minutes} value={d.minutes}>
                      For {d.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => call("/api/admin/status-now", { method: "DELETE" }, "Back to automatic status.")}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-zinc-700 disabled:opacity-50"
                >
                  <RotateCcw className="h-3 w-3" /> Back to auto
                </button>
              </div>
            </div>

            <input
              value={quickLabel}
              onChange={(e) => setQuickLabel(e.target.value)}
              maxLength={40}
              placeholder="Optional custom text, e.g. “At the dentist”"
              className="mb-3 w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-indigo-500"
            />

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
              {PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    call(
                      "/api/admin/status-now",
                      json({ preset: p.id, label: quickLabel, minutes }),
                      `Status set: ${quickLabel.trim() || p.label}.`,
                    )
                  }
                  className="flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-950/70 px-3 py-3 text-left text-sm text-zinc-100 transition hover:border-zinc-600 hover:bg-zinc-800/70 active:scale-[0.98] disabled:opacity-50"
                  style={{ borderLeft: `3px solid ${p.color}` }}
                >
                  <span className="text-lg">{p.emoji}</span>
                  <span className="font-medium">{p.label}</span>
                </button>
              ))}
            </div>
          </section>

          {/* Schedule form */}
          <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
            <h2 className="mb-3 inline-flex items-center gap-2 text-sm font-semibold text-zinc-100">
              <CalendarClock className="h-4 w-4 text-indigo-400" /> Plan ahead (next 7 days)
            </h2>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-zinc-400">Status</label>
                <select
                  value={preset}
                  onChange={(e) => setPreset(e.target.value)}
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                >
                  {PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.emoji} {p.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-400">Custom text (optional)</label>
                <input
                  value={schedLabel}
                  onChange={(e) => setSchedLabel(e.target.value)}
                  maxLength={40}
                  placeholder="e.g. Client visit"
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-400">From</label>
                <input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-400">
                  To {endTime <= startTime && <span className="text-zinc-500">(ends next day)</span>}
                </label>
                <input
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                />
              </div>
            </div>

            <div className="mt-3">
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs text-zinc-400">On these days</label>
                <div className="flex gap-3 text-xs text-indigo-400">
                  <button type="button" onClick={() => setDays(dayList)}>All</button>
                  <button
                    type="button"
                    onClick={() => setDays(dayList.filter((d) => !["Sat", "Sun"].includes(weekdayShort(d))))}
                  >
                    Weekdays
                  </button>
                  <button type="button" onClick={() => setDays([])}>None</button>
                </div>
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {dayList.map((d) => {
                  const on = days.includes(d);
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => toggleDay(d)}
                      className={cn(
                        "rounded-lg border px-1 py-2 text-center text-xs transition",
                        on
                          ? "border-indigo-500 bg-indigo-500/20 text-indigo-100"
                          : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-600",
                      )}
                    >
                      <div className="font-semibold">{weekdayShort(d)}</div>
                      <div className="text-[11px] opacity-70">{monthDay(d)}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              disabled={busy || days.length === 0}
              onClick={() =>
                call(
                  "/api/admin/schedule",
                  json({ preset, label: schedLabel, dates: days, startTime, endTime }),
                  `Scheduled ${days.length} block${days.length > 1 ? "s" : ""}.`,
                )
              }
              className="mt-4 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-indigo-500 disabled:opacity-40"
            >
              Add to schedule
            </button>
          </section>

          {/* Week view */}
          <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
            <h2 className="mb-3 text-sm font-semibold text-zinc-100">This week</h2>

            <div className="mb-1 ml-14 flex justify-between text-[10px] text-zinc-600">
              {["12a", "6a", "12p", "6p", "12a"].map((t, i) => (
                <span key={i}>{t}</span>
              ))}
            </div>
            <div className="space-y-1.5">
              {dayList.map((d) => {
                const dayStart = zonedToUtc(d, "00:00", data.timezone);
                const dayEnd = zonedToUtc(addDays(d, 1), "00:00", data.timezone);
                const segs = data.blocks
                  .map((b) => ({ b, r: minutesOfDayRange(b.startAt, b.endAt, dayStart, dayEnd) }))
                  .filter((x) => x.r);
                const nowPct =
                  nowIso && d === data.today
                    ? ((new Date(nowIso).getTime() - dayStart.getTime()) / (dayEnd.getTime() - dayStart.getTime())) * 100
                    : null;
                return (
                  <div key={d} className="flex items-center gap-2">
                    <div className="w-12 shrink-0 text-right text-[11px] text-zinc-400">
                      {weekdayShort(d)} <span className="text-zinc-600">{monthDay(d).split(" ")[1]}</span>
                    </div>
                    <div className="relative h-6 flex-1 overflow-hidden rounded-md bg-zinc-950">
                      {segs.map(({ b, r }) => (
                        <div
                          key={b.id}
                          title={`${blockDisplayLabel(b)} · ${fmtTime(b.startAt, data.timezone)}–${fmtTime(b.endAt, data.timezone)}`}
                          className="absolute top-0.5 bottom-0.5 rounded-sm opacity-90"
                          style={{
                            left: `${(r!.startMin / 1440) * 100}%`,
                            width: `${Math.max(((r!.endMin - r!.startMin) / 1440) * 100, 0.8)}%`,
                            background: PRESET_MAP[b.preset]?.color ?? "#71717a",
                          }}
                        />
                      ))}
                      {nowPct != null && (
                        <div className="absolute top-0 bottom-0 w-px bg-white/80" style={{ left: `${nowPct}%` }} />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-5 divide-y divide-zinc-800/70">
              {data.blocks.length === 0 && (
                <p className="py-3 text-sm text-zinc-500">Nothing scheduled yet.</p>
              )}
              {data.blocks.map((b) => {
                const p = PRESET_MAP[b.preset];
                const sameDay =
                  new Date(b.startAt).toLocaleDateString("en-CA", { timeZone: data.timezone }) ===
                  new Date(b.endAt).toLocaleDateString("en-CA", { timeZone: data.timezone });
                const dateLabel = new Intl.DateTimeFormat("en-US", {
                  timeZone: data.timezone,
                  weekday: "short",
                  month: "short",
                  day: "numeric",
                }).format(new Date(b.startAt));
                return (
                  <div key={b.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="text-lg">{p?.emoji}</span>
                      <div className="min-w-0">
                        <div className="truncate font-medium text-zinc-100">
                          {blockDisplayLabel(b)}
                          {b.kind === "now" && (
                            <span className="ml-2 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                              quick
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-zinc-500">
                          {dateLabel} · {fmtTime(b.startAt, data.timezone)} – {fmtTime(b.endAt, data.timezone)}
                          {!sameDay && " (next day)"}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label="Delete"
                      disabled={busy}
                      onClick={() => call(`/api/admin/schedule/${b.id}`, { method: "DELETE" }, "Removed.")}
                      className="rounded-lg p-2 text-zinc-500 transition hover:bg-zinc-800 hover:text-rose-400 disabled:opacity-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
