import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { clearStatusOverride, setStatusOverride } from "@/lib/db";
import { STATUS_STATES, type StatusState } from "@/lib/status";

export async function POST(request: Request) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = (await request.json().catch(() => ({}))) as {
    state?: string;
    label?: string;
    minutes?: number;
  };
  if (!body.state || !STATUS_STATES.includes(body.state as StatusState)) {
    return NextResponse.json({ error: "Invalid state" }, { status: 400 });
  }
  const minutes = Math.min(Math.max(Math.round(Number(body.minutes) || 120), 5), 24 * 60);
  const label = body.label?.trim().slice(0, 40) || null;
  await setStatusOverride({ state: body.state as StatusState, label, minutes });
  return NextResponse.json({ ok: true });
}

export async function DELETE() {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  await clearStatusOverride();
  return NextResponse.json({ ok: true });
}
