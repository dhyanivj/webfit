import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import {
  getOAuthTokenRow,
  getRecentSyncLogs,
  isDatabaseConfigured,
} from "@/lib/db";
import { isGoogleOAuthConfigured } from "@/lib/google-health";

export async function GET() {
  const authenticated = await isAdminAuthenticated();
  if (!authenticated) {
    return NextResponse.json({ authenticated: false });
  }

  const dbConfigured = isDatabaseConfigured();
  const googleConfigured = isGoogleOAuthConfigured();
  let googleConnected = false;
  let connectedAt: string | null = null;
  let grantedScope: string | null = null;
  let logs: Awaited<ReturnType<typeof getRecentSyncLogs>> = [];

  if (dbConfigured) {
    try {
      const tokenRow = await getOAuthTokenRow("google_health");
      googleConnected = Boolean(tokenRow);
      connectedAt = tokenRow?.updated_at.toISOString() ?? null;
      grantedScope = tokenRow?.scope ?? null;
      logs = await getRecentSyncLogs(8);
    } catch {
      // DB might not be reachable yet
    }
  }

  return NextResponse.json({
    authenticated: true,
    dbConfigured,
    googleConfigured,
    googleConnected,
    connectedAt,
    grantedScope,
    cronConfigured: Boolean(process.env.CRON_SECRET),
    logs,
  });
}
