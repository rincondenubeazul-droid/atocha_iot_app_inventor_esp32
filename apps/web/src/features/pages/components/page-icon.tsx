import { DatabaseIcon, FileTextIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** Emoji icon chosen by the user, or a neutral glyph. Always decorative. */
export function PageIcon({
  icon,
  kind = "page",
  className,
}: {
  icon: string | null;
  kind?: "page" | "database";
  className?: string;
}) {
  if (icon && !/^https?:/.test(icon)) {
    return (
      <span
        aria-hidden
        className={cn(
          "inline-flex size-4 shrink-0 items-center justify-center text-sm leading-none",
          className,
        )}
      >
        {icon}
      </span>
    );
  }
  const Icon = kind === "database" ? DatabaseIcon : FileTextIcon;
  return <Icon aria-hidden className={cn("size-4 shrink-0 text-muted-foreground", className)} />;
}
