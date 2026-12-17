"use client";

import type { BillingInterval } from "@repo/shared";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useTransition } from "react";
import { toast } from "sonner";
import { useMessage } from "@/components/forms/use-message";
import { Button } from "@/components/ui/button";
import { openPortalAction, startCheckoutAction } from "../actions";

type Props = { workspaceId: string } & (
  | { kind: "checkout"; interval: BillingInterval; label: string; recommended?: boolean }
  | { kind: "portal"; label: string }
);

/** Starts Stripe Checkout or opens the customer portal, then leaves the app. */
export function BillingButton(props: Props) {
  const t = useTranslations("billing");
  const message = useMessage();
  const [pending, startTransition] = useTransition();

  const go = () =>
    startTransition(async () => {
      const result =
        props.kind === "checkout"
          ? await startCheckoutAction({ workspaceId: props.workspaceId, interval: props.interval })
          : await openPortalAction({ workspaceId: props.workspaceId });
      if (result.ok) window.location.assign(result.data.url);
      else toast.error(message(result.error));
    });

  return (
    <Button
      type="button"
      onClick={go}
      disabled={pending}
      aria-busy={pending}
      variant={props.kind === "checkout" && !props.recommended ? "outline" : "default"}
    >
      {props.label}
      {pending ? <span className="sr-only"> ({t("redirecting")})</span> : null}
    </Button>
  );
}

/**
 * After returning from Checkout the webhook may still be on its way: refresh the
 * server-rendered status a few times until the plan changes.
 */
export function AwaitPlanChange({ active }: { active: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    let tries = 0;
    const timer = window.setInterval(() => {
      tries += 1;
      router.refresh();
      if (tries >= 10) window.clearInterval(timer);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [active, router]);
  return null;
}
