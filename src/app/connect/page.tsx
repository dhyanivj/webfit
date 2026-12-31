"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  Lock,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import type { SyncLogEntry } from "@/lib/types";

interface AdminStatus {
  authenticated: boolean;
  dbConfigured?: boolean;
  googleConfigured?: boolean;
  googleConnected?: boolean;
  connectedAt?: string | null;
  grantedScope?: string | null;
  cronConfigured?: boolean;
  logs?: SyncLogEntry[];
}

export default function ConnectPage() {
  const [status, setStatus] = useState<AdminStatus | null>(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadStatus = useCallback(async () => {
    const res = await fetch("/api/admin/status", { cache: "no-store" });
    const data = (await res.json()) as AdminStatus;
    setStatus(data);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      const params = new URLSearchParams(window.location.search);
      const err = params.get("error");
      const connected = params.get("connected");
      const res = await fetch("/api/admin/status", { cache: "no-store" });
      const data = (await res.json()) as AdminStatus;
      if (!active) return;
      setStatus(data);
      if (err) setError(err);
      if (connected === "1") {
        setSyncMsg("Google Health connected and initial 30-day sync completed.");
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? "Login failed");
        return;
      }
      setPassword("");
      await loadStatus();
    } finally {
      setBusy(false);
    }
  }

  async function handleSync(days: number) {
    setError(null);
    setSyncMsg(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/sync?days=${days}`, { method: "POST" });
      const data = (await res.json()) as {
        ok?: boolean;
        daysSynced?: number;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setError(data.error ?? "Sync failed");
      } else {
        setSyncMsg(`Synced ${data.daysSynced ?? 0} day(s) successfully.`);
      }
      await loadStatus();
    } finally {
      setBusy(false);
    }
  }

  const [ovState, setOvState] = useState("busy");
  const [ovLabel, setOvLabel] = useState("");
  const [ovMinutes, setOvMinutes] = useState(120);

  async function applyOverride() {
    setError(null);
    setSyncMsg(null);
    const res = await fetch("/api/admin/status-override", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ state: ovState, label: ovLabel, minutes: ovMinutes }),
    });
    if (res.ok) setSyncMsg("Status override applied. It now shows on the public dashboard.");
    else setError("Could not set the status override.");
  }

  async function clearOverride() {
    setError(null);
    const res = await fetch("/api/admin/status-override", { method: "DELETE" });
    if (res.ok) setSyncMsg("Override cleared. Status is automatic again.");
    else setError("Could not clear the override.");
  }

  async function handleLogout() {
    await fetch("/api/admin/logout", { method: "POST" });
    await loadStatus();
  }

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-10">
      <div className="mb-6 flex items-center justify-between">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm text-zinc-400 transition hover:text-zinc-100"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Dashboard
        </Link>
        {status?.authenticated && (
          <button
            type="button"
            onClick={handleLogout}
            className="text-xs text-zinc-400 hover:text-zinc-200"
          >
            Sign out
          </button>
        )}
      </div>

      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-6">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="h-5 w-5 text-indigo-400" />
          <h1 className="text-lg font-semibold text-zinc-50">
            Admin & Google Health Connection
          </h1>
        </div>
        <p className="mt-1 text-sm text-zinc-400">
          Authorize your Google Health account once. Your refresh token is encrypted with
          AES-256-GCM and stored in Postgres—never exposed publicly.
        </p>

        {error && (
          <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-200">
            {error}
          </div>
        )}
        {syncMsg && (
          <div className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-200">
            {syncMsg}
          </div>
        )}

        {!status ? (
          <div className="mt-6 h-24 animate-pulse rounded-xl bg-zinc-800/50" />
        ) : !status.authenticated ? (
          <form onSubmit={handleLogin} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-medium text-zinc-400">
                Admin Password (ADMIN_PASSWORD)
              </label>
              <div className="mt-1.5 flex gap-2">
                <div className="relative flex-1">
                  <Lock className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-zinc-500" />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter ADMIN_PASSWORD"
                    required
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 py-2 pr-3 pl-9 text-sm text-zinc-100 outline-none focus:border-indigo-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-500 disabled:opacity-50"
                >
                  Unlock
                </button>
              </div>
            </div>
          </form>
        ) : (
          <div className="mt-6 space-y-6">
            {/* Environment Checklist */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <StatusRow label="Postgres (DATABASE_URL)" ok={Boolean(status.dbConfigured)} />
              <StatusRow
                label="Google OAuth Env Vars"
                ok={Boolean(status.googleConfigured)}
              />
              <StatusRow
                label="Google Health Connected"
                ok={Boolean(status.googleConnected)}
              />
              <StatusRow label="Cron Secret Set" ok={Boolean(status.cronConfigured)} />
            </div>

            {/* Actions */}
            <div className="flex flex-wrap gap-3">
              <a
                href="/api/auth/google"
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-500"
              >
                {status.googleConnected ? "Reconnect Google Health" : "Connect Google Health"}
              </a>

              <button
                type="button"
                disabled={busy || !status.googleConnected}
                onClick={() => handleSync(3)}
                className="inline-flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 px-4 py-2 text-sm font-medium text-zinc-100 transition hover:bg-zinc-700 disabled:opacity-40"
              >
                <RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} />
                Sync Today (3d)
              </button>

              <button
                type="button"
                disabled={busy || !status.googleConnected}
                onClick={() => handleSync(30)}
                className="inline-flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 px-4 py-2 text-sm font-medium text-zinc-100 transition hover:bg-zinc-700 disabled:opacity-40"
              >
                Backfill 30 Days
              </button>
            </div>

            {/* Recent Sync Logs */}
            <div>
              <h2 className="mb-2 text-xs font-medium uppercase tracking-wider text-zinc-400">
                Live status override
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={ovState}
                  onChange={(e) => setOvState(e.target.value)}
                  className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                >
                  <option value="busy">Busy / working</option>
                  <option value="sleeping">Sleeping</option>
                  <option value="waking">Just woke up</option>
                  <option value="active">On the move</option>
                  <option value="workout">Working out</option>
                  <option value="resting">Chilling</option>
                </select>
                <input
                  value={ovLabel}
                  onChange={(e) => setOvLabel(e.target.value)}
                  placeholder="Custom text (optional)"
                  maxLength={40}
                  className="min-w-0 flex-1 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-indigo-500"
                />
                <select
                  value={ovMinutes}
                  onChange={(e) => setOvMinutes(Number(e.target.value))}
                  className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                >
                  <option value={30}>30 min</option>
                  <option value={60}>1 hour</option>
                  <option value={120}>2 hours</option>
                  <option value={240}>4 hours</option>
                  <option value={720}>12 hours</option>
                </select>
                <button
                  type="button"
                  onClick={applyOverride}
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-500"
                >
                  Set
                </button>
                <button
                  type="button"
                  onClick={clearOverride}
                  className="rounded-xl border border-zinc-700 bg-zinc-800 px-4 py-2 text-sm font-medium text-zinc-100 transition hover:bg-zinc-700"
                >
                  Back to auto
                </button>
              </div>
              <p className="mt-1.5 text-xs text-zinc-500">
                Overrides expire on their own, then the status goes back to automatic.
              </p>
            </div>

            <div>
              <h2 className="mb-2 text-xs font-medium uppercase tracking-wider text-zinc-400">
                Recent Sync Logs
              </h2>
              {!status.logs || status.logs.length === 0 ? (
                <p className="text-xs text-zinc-500">No sync runs recorded yet.</p>
              ) : (
                <div className="divide-y divide-zinc-800 rounded-xl border border-zinc-800 bg-zinc-950/60 text-xs">
                  {status.logs.map((log) => (
                    <div
                      key={log.id}
                      className="flex items-center justify-between gap-2 px-3 py-2"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className={
                            log.status === "success"
                              ? "text-emerald-400"
                              : "text-rose-400"
                          }
                        >
                          {log.status}
                        </span>
                        <span className="text-zinc-400">
                          {log.errorMessage ?? `${log.daysSynced} day(s)`}
                        </span>
                      </div>
                      <span className="font-mono text-zinc-500">
                        {new Date(log.createdAt).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function StatusRow({ label, ok }: { label: string; ok: boolean }) {
  return (
    <div className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950/60 px-3 py-2 text-xs">
      <span className="text-zinc-300">{label}</span>
      {ok ? (
        <CheckCircle2 className="h-4 w-4 text-emerald-400" />
      ) : (
        <XCircle className="h-4 w-4 text-zinc-600" />
      )}
    </div>
  );
}
