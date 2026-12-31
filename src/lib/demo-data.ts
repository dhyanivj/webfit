import type { DailyHealthSnapshot } from "./types";
import { getTodayDateString } from "./utils";

function shiftDate(baseDate: string, deltaDays: number): string {
  const d = new Date(`${baseDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

export function getDemoSnapshots(days = 30): DailyHealthSnapshot[] {
  const today = getTodayDateString();
  const snapshots: DailyHealthSnapshot[] = [];

  for (let i = days - 1; i >= 0; i--) {
    const date = shiftDate(today, -i);
    const seed = (i * 17 + 7) % 13;
    const isToday = i === 0;

    const sleepMinutes = isToday ? 462 : 395 + seed * 9;
    const sleepDeepMinutes = Math.round(sleepMinutes * 0.21);
    const sleepRemMinutes = Math.round(sleepMinutes * 0.24);
    const sleepAwakeMinutes = Math.round(sleepMinutes * 0.06);
    const sleepLightMinutes =
      sleepMinutes - sleepDeepMinutes - sleepRemMinutes - sleepAwakeMinutes;

    const steps = isToday ? 8420 : 6200 + seed * 610;
    const distanceMeters = Math.round(steps * 0.74);
    const caloriesActive = Math.round(steps * 0.052 + seed * 18);
    const caloriesTotal = 1720 + caloriesActive;

    const workouts =
      i % 2 === 0
        ? [
            {
              id: `demo-w-${date}`,
              type: i % 4 === 0 ? "Running" : "Strength Training",
              startTime: `${date}T07:15:00Z`,
              durationMinutes: i % 4 === 0 ? 38 : 50,
              calories: i % 4 === 0 ? 410 : 320,
              avgHeartRate: i % 4 === 0 ? 152 : 124,
              distanceMeters: i % 4 === 0 ? 6100 : null,
            },
          ]
        : [];

    snapshots.push({
      date,
      sleepMinutes,
      sleepScore: isToday ? 84 : 74 + (seed % 18),
      sleepDeepMinutes,
      sleepLightMinutes,
      sleepRemMinutes,
      sleepAwakeMinutes,
      sleepStart: `${shiftDate(date, -1)}T23:18:00Z`,
      sleepEnd: `${date}T07:00:00Z`,
      steps,
      distanceMeters,
      caloriesTotal,
      caloriesActive,
      activeZoneMinutes: isToday ? 42 : 22 + seed * 4,
      restingHeartRate: 56 + (seed % 6),
      hrvMs: 44 + (seed % 19),
      spo2Percent: Number((96.8 + (seed % 3) * 0.6).toFixed(1)),
      respiratoryRate: Number((14.2 + (seed % 4) * 0.3).toFixed(1)),
      weightKg: Number((72.4 - (days - i) * 0.02).toFixed(1)),
      bodyFatPercent: 16.4,
      workouts,
      hourlySteps: Array.from({ length: 24 }, (_, h) =>
        h < 7 || h >= 23 ? 0 : [4, 5, 6, 8, 12, 13, 17, 18].includes(h) ? 600 + ((h * 97 + seed * 31) % 700) : 80 + ((h * 53) % 260),
      ),
      syncedAt: new Date(Date.now() - 8 * 60 * 1000).toISOString(),
    });
  }

  return snapshots;
}
