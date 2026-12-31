export interface WorkoutSummary {
  id: string;
  type: string;
  startTime: string;
  durationMinutes: number;
  calories: number | null;
  avgHeartRate: number | null;
  distanceMeters: number | null;
}

export interface DailyHealthSnapshot {
  date: string; // YYYY-MM-DD
  sleepMinutes: number | null;
  sleepScore: number | null;
  sleepDeepMinutes: number | null;
  sleepLightMinutes: number | null;
  sleepRemMinutes: number | null;
  sleepAwakeMinutes: number | null;
  sleepStart: string | null;
  sleepEnd: string | null;
  steps: number | null;
  distanceMeters: number | null;
  caloriesTotal: number | null;
  caloriesActive: number | null;
  activeZoneMinutes: number | null;
  restingHeartRate: number | null;
  hrvMs: number | null;
  spo2Percent: number | null;
  respiratoryRate: number | null;
  weightKg: number | null;
  bodyFatPercent: number | null;
  workouts: WorkoutSummary[];
  /** Steps per local hour (24 entries) when available. */
  hourlySteps: number[] | null;
  syncedAt: string;
}

export interface PublicHealthPayload {
  ownerName: string;
  timezone: string;
  isDemo: boolean;
  /** Set when live data could not be loaded: stale = showing last known values, unavailable = nothing to show. */
  notice: "stale-cache" | "unavailable" | null;
  /** Server time when this payload was built (ISO). */
  now: string;
  lastSyncedAt: string | null;
  today: DailyHealthSnapshot | null;
  history: DailyHealthSnapshot[];
  stats: {
    avgSleepMinutes7d: number | null;
    avgSteps7d: number | null;
    avgRestingHr7d: number | null;
    totalWorkouts30d: number;
  };
}

export interface SyncLogEntry {
  id: number;
  provider: string;
  status: string;
  daysSynced: number;
  errorMessage: string | null;
  createdAt: string;
}
