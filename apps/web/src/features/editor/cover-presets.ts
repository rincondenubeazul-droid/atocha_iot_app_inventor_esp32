import type { CoverPreset } from "@repo/editor-schema";

/** Own gradients for the preset covers (`preset:<name>` in `pages.cover_url`). */
export const COVER_PRESET_CLASSES: Record<CoverPreset, string> = {
  aurora: "bg-linear-to-br from-teal-300 via-cyan-400 to-indigo-500",
  dusk: "bg-linear-to-br from-orange-300 via-rose-400 to-purple-600",
  ocean: "bg-linear-to-br from-sky-300 via-blue-500 to-indigo-700",
  meadow: "bg-linear-to-br from-lime-200 via-emerald-400 to-teal-600",
  sand: "bg-linear-to-br from-amber-100 via-orange-200 to-amber-400",
  graphite: "bg-linear-to-br from-zinc-400 via-zinc-600 to-zinc-800",
};
