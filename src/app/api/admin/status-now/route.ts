import { NextResponse } from "next/server";
import { clearServerCache } from "@/lib/health-service";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { addStatusBlocks, endNowBlocks } from "@/lib/db";
import { PRESET_MAP } from "@/lib/presets";

/** One-tap status: applies right now for the chosen number of minutes. */
export async function POST(request: Request) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = (await request.json().catch(() => ({}))) as {
    preset?: string;
    label?: string;
    minutes?: number;
  };
  if (!body.preset || !PRESET_MAP[body.preset]) {
    return NextResponse.json({ error: "Unknown status" }, { status: 400 });
  }
  const minutes = Math.min(Math.max(Math.round(Number(body.minutes) || 120), 5), 24 * 60);
  const label = body.label?.trim().slice(0, 40) || null;

  await endNowBlocks();
  const start = new Date();
  const end = new Date(start.getTime() + minutes * 60_000);
  await addStatusBlocks("now", body.preset, label, [{ start, end }]);
  clearServerCache();
  return NextResponse.json({ ok: true });
}

/** Back to automatic / scheduled status. */
export async function DELETE() {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  await endNowBlocks();
  clearServerCache();
  return NextResponse.json({ ok: true });
}
