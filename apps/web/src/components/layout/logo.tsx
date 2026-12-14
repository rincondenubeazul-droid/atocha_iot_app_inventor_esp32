import { APP_NAME } from "@/lib/env";
import { cn } from "@/lib/utils";

/** Provisional brand mark: a rounded square with the initial. Replace with the final logo. */
export function Logo({ className, withName = true }: { className?: string; withName?: boolean }) {
  const initial =
    APP_NAME.replace(/[^\p{L}\p{N}]/gu, "")
      .charAt(0)
      .toUpperCase() || "N";
  return (
    <span className={cn("inline-flex items-center gap-2 font-semibold", className)}>
      <span
        aria-hidden
        className="inline-flex size-7 items-center justify-center rounded-lg bg-primary text-sm text-primary-foreground"
      >
        {initial}
      </span>
      {withName ? <span>{APP_NAME}</span> : <span className="sr-only">{APP_NAME}</span>}
    </span>
  );
}
