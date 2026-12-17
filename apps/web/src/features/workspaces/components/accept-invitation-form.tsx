"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { SubmitButton } from "@/components/forms/submit-button";
import { useMessage } from "@/components/forms/use-message";
import { FormMessage } from "@/components/ui/field";
import { acceptInvitationAction } from "@/features/workspaces/actions";
import { idleState } from "@/lib/action-state";

export function AcceptInvitationForm({ token }: { token: string }) {
  const t = useTranslations("invitation");
  const message = useMessage();
  const [state, action] = useActionState(acceptInvitationAction, idleState);
  return (
    <form action={action} className="grid gap-4">
      <FormMessage>{state.status === "error" ? message(state.message) : undefined}</FormMessage>
      <input type="hidden" name="token" value={token} />
      <SubmitButton className="w-full">{t("accept")}</SubmitButton>
    </form>
  );
}
