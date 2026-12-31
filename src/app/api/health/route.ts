import { NextResponse } from "next/server";
import { getPublicHealthPayload } from "@/lib/health-service";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const rawDays = Number(searchParams.get("days") ?? "30");
  const days = Number.isFinite(rawDays)
    ? Math.min(Math.max(Math.round(rawDays), 1), 90)
    : 30;

  const payload = await getPublicHealthPayload(days);
  return NextResponse.json(payload, {
    headers: {
      "Cache-Control": "public, s-maxage=300, stale-while-revalidate=300",
    },
  });
}
