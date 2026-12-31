import { NextResponse } from "next/server";
import { clearServerCache } from "@/lib/health-service";
import {
  isAdminAuthenticated,
  isCronOrAdminAuthorized,
} from "@/lib/admin-auth";
import { syncGoogleHealthData } from "@/lib/google-health";

async function handleSync(request: Request) {
  const cronOk = isCronOrAdminAuthorized(request);
  const adminOk = await isAdminAuthenticated();

  if (!cronOk && !adminOk) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const rawDays = Number(searchParams.get("days") ?? "3");
  const days = Number.isFinite(rawDays) ? rawDays : 3;

  try {
    const result = await syncGoogleHealthData(days);
    clearServerCache();
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Sync failed";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  return handleSync(request);
}

export async function GET(request: Request) {
  return handleSync(request);
}
