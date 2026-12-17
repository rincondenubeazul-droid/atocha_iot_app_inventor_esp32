"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { SubmitButton } from "@/components/forms/submit-button";
import { useMessage } from "@/components/forms/use-message";
import { Checkbox } from "@/components/ui/checkbox";
import { FormMessage } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { acceptLegalAction } from "@/features/auth/actions";
import { LegalLinks } from "@/features/auth/components/legal-links";
import { idleState } from "@/lib/action-state";

export function AcceptLegalForm({ next }: { next: string }) {
  const t = useTranslations("legalGate");
  const message = useMessage();
  const [state, action] = useActionState(acceptLegalAction, idleState);
  const errors = state.status === "error" ? state.fieldErrors : undefined;
  const formError = state.status === "error" && !errors ? message(state.message) : undefined;

  return (
    <form action={action} className="grid gap-4" noValidate>
      <FormMessage>{formError}</FormMessage>
      <input type="hidden" name="next" value={next} />
      <div className="grid gap-2">
        <div className="flex items-start gap-3">
          <Checkbox
            id="accept"
            name="accept"
            required
            aria-invalid={errors?.accept ? true : undefined}
            aria-describedby={errors?.accept ? "accept-error" : undefined}
            className="mt-0.5"
          />
          <Label htmlFor="accept" className="leading-snug font-normal">
            <LegalLinks messageKey="legalGate.accept" />
          </Label>
        </div>
        {errors?.accept ? (
          <p id="accept-error" role="alert" className="text-sm text-destructive">
            {message(errors.accept)}
          </p>
        ) : null}
      </div>
      <SubmitButton className="w-full">{t("submit")}</SubmitButton>
    </form>
  );
}
