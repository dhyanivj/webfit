"use client";

import { useEffect, useState } from "react";
import { Clock, RefreshCw, UserCog } from "lucide-react";
import type { LiveStatus, StatusState } from "@/lib/status";
import { cn, formatRelativeTime } from "@/lib/utils";
import { PixelCharacter } from "./pixel-character";

const POLL_MS = 10 * 60_000;

const SCENES: Record<StatusState, { bg: string; ring: string; chip: string }> = {
  sleeping: {
    bg: "from-[#0b1026] via-[#141b3d] to-[#1d2552]",
    ring: "ring-indigo-500/30",
    chip: "bg-indigo-500/15 text-indigo-300",
  },
  waking: {
    bg: "from-[#3a2a4d] via-[#c0627a] to-[#ffb36b]",
    ring: "ring-orange-400/30",
    chip: "bg-orange-400/15 text-orange-200",
  },
  active: {
    bg: "from-[#1d4f7a] via-[#3b8fc4] to-[#9bd5f0]",
    ring: "ring-emerald-400/30",
    chip: "bg-emerald-400/15 text-emerald-200",
  },
  workout: {
    bg: "from-[#2a1212] via-[#4a1d1d] to-[#2a1a22]",
    ring: "ring-rose-400/30",
    chip: "bg-rose-400/15 text-rose-200",
  },
  resting: {
    bg: "from-[#10302f] via-[#17504c] to-[#1f6b62]",
    ring: "ring-teal-400/30",
    chip: "bg-teal-400/15 text-teal-200",
  },
  busy: {
    bg: "from-[#17142b] via-[#262049] to-[#332a63]",
    ring: "ring-violet-400/30",
    chip: "bg-violet-400/15 text-violet-200",
  },
};

const SOURCE_TEXT: Record<LiveStatus["source"], string> = {
  manual: "Set by me",
  "sleep-session": "From Fitbit sleep data",
  inferred: "Auto-detected",
  workout: "From Fitbit workout",
  steps: "From Fitbit steps",
  default: "Auto-detected",
};

function clock(iso: string | null, timeZone: string): string | null {
  if (!iso) return null;
  return new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" }).format(
    new Date(iso),
  );
}

function whenLabel(iso: string, timeZone: string): string {
  const d = new Date(iso);
  const day = (x: Date) =>
    new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(x);
  const time = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" }).format(d);
  if (day(d) === day(new Date())) return `today ${time}`;
  const weekday = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short" }).format(d);
  return `${weekday} ${time}`;
}

function Scenery({ state }: { state: StatusState }) {
  if (state === "sleeping") {
    return (
      <>
        {[
          ["12%", "14%", "0s"],
          ["30%", "30%", "0.7s"],
          ["68%", "12%", "1.3s"],
          ["84%", "34%", "0.3s"],
          ["52%", "22%", "1.9s"],
        ].map(([l, t, d], i) => (
          <span
            key={i}
            className="absolute h-1 w-1 bg-white"
            style={{ left: l, top: t, animation: `twinkle 2.4s ${d} ease-in-out infinite` }}
          />
        ))}
        <span className="absolute top-3 right-4 h-7 w-7 rounded-full bg-[#f6efc9] shadow-[0_0_24px_#f6efc9aa]" />
        <span className="absolute top-3 right-[22px] h-6 w-6 rounded-full bg-[#141b3d]" />
        {["Z", "z", "Z"].map((z, i) => (
          <span
            key={i}
            className="absolute font-mono text-xl font-black text-indigo-100 drop-shadow-[0_0_6px_#818cf8]"
            style={{
              left: "60%",
              top: "30%",
              animation: `zzz 3.6s ${i * 1.2}s ease-out infinite`,
            }}
          >
            {z}
          </span>
        ))}
      </>
    );
  }
  if (state === "waking") {
    return (
      <>
        <span
          className="absolute bottom-14 left-1/2 h-14 w-14 -ml-7 rounded-full bg-[#ffd26b] shadow-[0_0_50px_#ffd26b]"
          style={{ animation: "sunrise 4s ease-out infinite alternate" }}
        />
        {[["6%", "30%"], ["90%", "42%"], ["8%", "58%"], ["88%", "64%"]].map(([l, t], i) => (
          <span
            key={i}
            className="absolute text-2xl text-yellow-100"
            style={{ left: l, top: t, animation: `twinkle 1.6s ${i * 0.4}s infinite` }}
          >
            ✦
          </span>
        ))}
      </>
    );
  }
  if (state === "active") {
    return (
      <>
        {[["10%", "16%", "26s"], ["46%", "30%", "34s"]].map(([l, t, dur], i) => (
          <span
            key={i}
            className="absolute h-3 w-12 rounded-full bg-white/70"
            style={{ left: l, top: t, animation: `drift ${dur} linear infinite` }}
          />
        ))}
        <span
          className="absolute right-0 bottom-0 left-0 h-6 bg-[#3d7a45]"
          style={{
            backgroundImage:
              "repeating-linear-gradient(90deg, #2f6a39 0 8px, #3d7a45 8px 16px)",
            animation: "scroll-ground 0.6s linear infinite",
          }}
        />
      </>
    );
  }
  if (state === "workout") {
    return (
      <>
        {[["30%", "22%", "0s"], ["66%", "26%", "0.5s"], ["22%", "36%", "0.9s"], ["74%", "38%", "1.2s"]].map(([l, t, d], i) => (
          <span
            key={i}
            className="absolute h-2.5 w-1.5 rounded-full bg-sky-300"
            style={{ left: l, top: t, animation: `sweat 1.4s ${d} ease-in infinite` }}
          />
        ))}
        <span className="absolute right-0 bottom-0 left-0 h-5 bg-[#1c1315]" />
      </>
    );
  }
  if (state === "busy") {
    return (
      <span
        className="absolute right-5 bottom-10 h-16 w-16 rounded-full bg-[#7fe3ff]/20 blur-xl"
        style={{ animation: "twinkle 3s ease-in-out infinite" }}
      />
    );
  }
  return (
    <span className="absolute right-0 bottom-0 left-0 h-5 bg-[#0e3a37]" />
  );
}

interface StatusHeroProps {
  initial: LiveStatus;
  timezone: string;
}

export function StatusHero({ initial, timezone }: StatusHeroProps) {
  const [status, setStatus] = useState<LiveStatus>(initial);
  const [, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    let lastFetch = Date.now();
    const refresh = async () => {
      lastFetch = Date.now();
      try {
        const res = await fetch("/api/status", { cache: "no-store" });
        if (res.ok && alive) setStatus((await res.json()) as LiveStatus);
      } catch {
        // keep showing the last known status
      }
    };
    // Poll rarely and only while the tab is visible: every poll can wake the database.
    const poll = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, POLL_MS);
    const tick = setInterval(() => setTick((t) => t + 1), 60_000);
    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - lastFetch > POLL_MS) void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      clearInterval(poll);
      clearInterval(tick);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  const scene = SCENES[status.state];
  const since = clock(status.since, timezone);

  return (
    <section
      aria-label="Live status"
      className={cn(
        "mb-4 flex flex-col overflow-hidden rounded-2xl border border-zinc-800/90 bg-zinc-900/60 ring-1 sm:flex-row",
        scene.ring,
      )}
    >
      <div
        className={cn(
          "relative flex h-52 w-full shrink-0 items-end justify-center overflow-hidden bg-gradient-to-b sm:h-auto sm:min-h-[210px] sm:w-64",
          scene.bg,
        )}
      >
        <Scenery state={status.state} />
        <div className="relative z-10 pt-4 pb-3">
          <PixelCharacter state={status.state} />
        </div>
      </div>

      <div className="flex flex-1 flex-col justify-center gap-3 p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium",
              scene.chip,
            )}
          >
            {status.source === "manual" ? (
              <UserCog className="h-3 w-3" />
            ) : (
              <RefreshCw className="h-3 w-3" />
            )}
            {SOURCE_TEXT[status.source]}
          </span>
          {status.stale && status.source !== "manual" && (
            <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-medium text-amber-300">
              Watch data is a bit old
            </span>
          )}
        </div>

        <h2 className="text-3xl font-bold tracking-tight text-zinc-50 sm:text-4xl">
          {status.label}
        </h2>
        {status.detail && <p className="text-sm text-zinc-300 sm:text-base">{status.detail}</p>}

        {status.next && (
          <p className="text-sm text-zinc-400">
            <span className="text-zinc-500">Up next:</span> {status.next.label}{" "}
            <span className="text-zinc-500">· {whenLabel(status.next.startsAt, timezone)}</span>
          </p>
        )}

        <p className="mt-1 flex items-center gap-1.5 text-xs text-zinc-500">
          <Clock className="h-3 w-3" />
          {since ? `Since ${since} · ` : ""}checked {formatRelativeTime(status.updatedAt)}
        </p>
      </div>
    </section>
  );
}
