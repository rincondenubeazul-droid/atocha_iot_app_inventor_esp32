import { APP_NAME } from "@/lib/env";
import { cn } from "@/lib/utils";

/** The brand mark: a page with an orbit around it. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={cn("size-7", className)}>
      <rect x="9" y="7" width="14" height="18" rx="3" className="fill-primary" />
      <path
        d="M13 13h6M13 17h6M13 21h3.5"
        className="stroke-primary-foreground"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <ellipse
        cx="16"
        cy="16"
        rx="14"
        ry="6"
        transform="rotate(-24 16 16)"
        fill="none"
        className="stroke-primary/60"
        strokeWidth="1.6"
      />
      <circle cx="28.2" cy="9.8" r="2.2" className="fill-primary" />
    </svg>
  );
}

export function Logo({ className, withName = true }: { className?: string; withName?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-semibold", className)}>
      <LogoMark />
      {withName ? <span>{APP_NAME}</span> : <span className="sr-only">{APP_NAME}</span>}
    </span>
  );
}
