import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { probeGoogleHealth } from "@/lib/google-health";

// Admin-only: shows raw (truncated) Google Health API responses for debugging.
export async function GET() {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized. Log in at /connect first." }, { status: 401 });
  }
  try {
    const result = await probeGoogleHealth();
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Probe failed" },
      { status: 500 },
    );
  }
}
