import type { StatusState } from "./status";

export interface StatusPreset {
  id: string;
  label: string;
  emoji: string;
  /** Which animated character/scene to show on the public dashboard. */
  state: StatusState;
  /** Colour used on the admin week timeline. */
  color: string;
}

export const PRESETS: StatusPreset[] = [
  { id: "free", label: "Free", emoji: "🟢", state: "resting", color: "#34d399" },
  { id: "busy", label: "Busy", emoji: "🔴", state: "busy", color: "#f87171" },
  { id: "meeting", label: "In a meeting", emoji: "📅", state: "busy", color: "#a78bfa" },
  { id: "office", label: "In office", emoji: "🏢", state: "busy", color: "#60a5fa" },
  { id: "focus", label: "Deep focus", emoji: "🎧", state: "busy", color: "#818cf8" },
  { id: "family", label: "With family", emoji: "👨‍👩‍👧", state: "resting", color: "#fbbf24" },
  { id: "away", label: "Out of station", emoji: "✈️", state: "active", color: "#2dd4bf" },
  { id: "commute", label: "Commuting", emoji: "🚗", state: "active", color: "#38bdf8" },
  { id: "workout", label: "Working out", emoji: "🏋️", state: "workout", color: "#fb7185" },
  { id: "eating", label: "Eating", emoji: "🍽️", state: "resting", color: "#fb923c" },
  { id: "sleeping", label: "Sleeping", emoji: "😴", state: "sleeping", color: "#6366f1" },
];

export const PRESET_MAP: Record<string, StatusPreset> = Object.fromEntries(
  PRESETS.map((p) => [p.id, p]),
);

export interface StatusBlock {
  id: number;
  kind: "now" | "scheduled";
  preset: string;
  label: string | null;
  startAt: string;
  endAt: string;
}

export function blockDisplayLabel(b: Pick<StatusBlock, "preset" | "label">): string {
  return b.label?.trim() || PRESET_MAP[b.preset]?.label || b.preset;
}
