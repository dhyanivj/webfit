import { NextResponse } from "next/server";
import { getLiveStatus } from "@/lib/health-service";

export async function GET() {
  const status = await getLiveStatus();
  return NextResponse.json(status, {
    headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=300" },
  });
}
