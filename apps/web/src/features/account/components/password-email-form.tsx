"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { SubmitButton } from "@/components/forms/submit-button";
import { useMessage } from "@/components/forms/use-message";
import { FormMessage } from "@/components/ui/field";
import { sendPasswordEmailAction } from "@/features/account/actions";
import { idleState } from "@/lib/action-state";

export function PasswordEmailForm() {
  const t = useTranslations("account");
  const message = useMessage();
  const [state, action] = useActionState(sendPasswordEmailAction, idleState);
  return (
    <form action={action} className="grid gap-3">
      {state.status !== "idle" ? (
        <FormMessage tone={state.status === "success" ? "success" : "error"}>
          {message(state.message)}
        </FormMessage>
      ) : null}
      <div>
        <SubmitButton variant="outline">{t("changePassword")}</SubmitButton>
      </div>
    </form>
  );
}
