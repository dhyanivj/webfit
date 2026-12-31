import { NextResponse } from "next/server";
import { clearServerCache } from "@/lib/health-service";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { addStatusBlocks, getStatusBlocks } from "@/lib/db";
import { PRESET_MAP } from "@/lib/presets";
import { addDays, dateInTz, zonedToUtc } from "@/lib/tz";
import { getOwnerTimezone } from "@/lib/utils";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export async function GET() {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const timezone = getOwnerTimezone();
  const now = new Date();
  const today = dateInTz(now, timezone);
  // Window: from the start of today to the end of day +6 (7 days).
  const from = zonedToUtc(today, "00:00", timezone);
  const to = zonedToUtc(addDays(today, 7), "00:00", timezone);
  const blocks = await getStatusBlocks(from.toISOString(), to.toISOString());
  return NextResponse.json({ timezone, today, now: now.toISOString(), blocks });
}

/** Schedule the same time range on one or more of the next 7 days. */
export async function POST(request: Request) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = (await request.json().catch(() => ({}))) as {
    preset?: string;
    label?: string;
    dates?: string[];
    startTime?: string;
    endTime?: string;
  };

  if (!body.preset || !PRESET_MAP[body.preset]) {
    return NextResponse.json({ error: "Unknown status" }, { status: 400 });
  }
  if (!body.startTime || !TIME_RE.test(body.startTime) || !body.endTime || !TIME_RE.test(body.endTime)) {
    return NextResponse.json({ error: "Start and end time must be HH:MM" }, { status: 400 });
  }
  const dates = (body.dates ?? []).filter((d) => DATE_RE.test(d));
  if (dates.length === 0 || dates.length > 8) {
    return NextResponse.json({ error: "Pick at least one day" }, { status: 400 });
  }

  const timezone = getOwnerTimezone();
  const today = dateInTz(new Date(), timezone);
  const lastAllowed = addDays(today, 7);
  const label = body.label?.trim().slice(0, 40) || null;
  const overnight = body.endTime <= body.startTime; // e.g. 23:00 to 07:00 ends the next day

  const ranges: Array<{ start: Date; end: Date }> = [];
  for (const date of dates) {
    if (date < today || date > lastAllowed) {
      return NextResponse.json({ error: `${date} is outside the next 7 days` }, { status: 400 });
    }
    const start = zonedToUtc(date, body.startTime, timezone);
    const end = zonedToUtc(overnight ? addDays(date, 1) : date, body.endTime, timezone);
    ranges.push({ start, end });
  }

  const created = await addStatusBlocks("scheduled", body.preset, label, ranges);
  clearServerCache();
  return NextResponse.json({ ok: true, created });
}
