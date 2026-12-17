import type { SelectColor } from "@repo/shared";
import { cn } from "@/lib/utils";

/** Static class names per colour (Tailwind needs literal strings). Contrast ≥ 4.5:1. */
export const SELECT_COLOR_CLASSES: Record<SelectColor, string> = {
  default: "bg-muted text-foreground",
  gray: "bg-zinc-200 text-zinc-800 dark:bg-zinc-700 dark:text-zinc-100",
  brown: "bg-stone-200 text-stone-800 dark:bg-stone-700 dark:text-stone-100",
  orange: "bg-orange-100 text-orange-900 dark:bg-orange-900/60 dark:text-orange-100",
  yellow: "bg-yellow-100 text-yellow-900 dark:bg-yellow-900/60 dark:text-yellow-100",
  green: "bg-green-100 text-green-900 dark:bg-green-900/60 dark:text-green-100",
  blue: "bg-blue-100 text-blue-900 dark:bg-blue-900/60 dark:text-blue-100",
  purple: "bg-purple-100 text-purple-900 dark:bg-purple-900/60 dark:text-purple-100",
  pink: "bg-pink-100 text-pink-900 dark:bg-pink-900/60 dark:text-pink-100",
  red: "bg-red-100 text-red-900 dark:bg-red-900/60 dark:text-red-100",
};

export function SelectBadge({
  name,
  color,
  className,
}: {
  name: string;
  color: SelectColor;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center truncate rounded px-1.5 py-0.5 text-xs leading-4 font-medium",
        SELECT_COLOR_CLASSES[color],
        className,
      )}
    >
      {name}
    </span>
  );
}
