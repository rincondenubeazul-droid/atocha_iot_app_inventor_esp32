"use client";

import { FlagIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { type FormEvent, useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { useMessage } from "@/components/forms/use-message";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { reportContentAction } from "@/features/reports/actions";
import { REPORT_REASONS, type ReportReason, type ReportTarget } from "@/features/reports/schemas";
import { cn } from "@/lib/utils";

type Props = {
  target: ReportTarget;
  /** Trigger look: a small text link (published page) or a ghost button (AI answers). */
  variant?: "link" | "button";
  className?: string;
};

/** "Report" button and dialog: reason, optional details, sent with `reportContentAction`. */
export function ReportDialog({ target, variant = "button", className }: Props) {
  const t = useTranslations("report");
  const toMessage = useMessage();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const detailsId = useId();
  const errorId = useId();
  const kind = target.kind === "published_page" ? "page" : "ai";

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const reason = data.get("reason") as ReportReason | null;
    if (!reason) {
      setError(t("reasonRequired"));
      return;
    }
    const details = String(data.get("details") ?? "");
    startTransition(async () => {
      const result = await reportContentAction({ ...target, reason, details });
      if (!result.ok) {
        setError(toMessage(result.error) ?? null);
        return;
      }
      setOpen(false);
      toast.success(t("sent"));
    });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setError(null);
      }}
    >
      <DialogTrigger asChild>
        {variant === "link" ? (
          <button
            type="button"
            className={cn(
              "inline-flex items-center gap-1 underline-offset-4 hover:text-foreground hover:underline",
              className,
            )}
          >
            <FlagIcon aria-hidden className="size-3.5" />
            {t(`${kind}.trigger`)}
          </button>
        ) : (
          <Button size="sm" variant="ghost" className={cn("text-muted-foreground", className)}>
            <FlagIcon aria-hidden />
            {t(`${kind}.trigger`)}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent closeLabel={t("cancel")}>
        <DialogHeader>
          <DialogTitle>{t(`${kind}.title`)}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={submit}
          className="grid gap-4"
          aria-describedby={error ? errorId : undefined}
        >
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-medium">{t("reasonLegend")}</legend>
            {REPORT_REASONS.map((reason) => (
              <label key={reason} className="flex min-h-6 items-center gap-2 text-sm">
                <input type="radio" name="reason" value={reason} className="accent-primary" />
                {t(`reasons.${reason}`)}
              </label>
            ))}
          </fieldset>
          <div className="grid gap-1.5">
            <label htmlFor={detailsId} className="text-sm font-medium">
              {t("detailsLabel")}
            </label>
            <textarea
              id={detailsId}
              name="details"
              rows={3}
              maxLength={2000}
              className="w-full resize-y rounded-md border bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
            />
          </div>
          {error ? (
            <p id={errorId} role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {t("submit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
