/**
 * Cursor colors, dark enough for the white label text BlockNote draws on them
 * (contrast ≥ 4.5:1 against white).
 */
export const CURSOR_COLORS = [
  "#b91c1c",
  "#c2410c",
  "#a16207",
  "#15803d",
  "#0f766e",
  "#1d4ed8",
  "#6d28d9",
  "#be185d",
] as const;

/** Stable color for a user, so they keep it across pages and sessions. */
export function cursorColor(userId: string): string {
  let hash = 0;
  for (let i = 0; i < userId.length; i++) hash = (hash * 31 + userId.charCodeAt(i)) | 0;
  return CURSOR_COLORS[Math.abs(hash) % CURSOR_COLORS.length]!;
}
