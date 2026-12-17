"use client";

import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { SubmitButton } from "@/components/forms/submit-button";
import { useMessage } from "@/components/forms/use-message";
import { Field, fieldAria, FormMessage } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { idleState } from "@/lib/action-state";
import { deleteAccountAction } from "../actions";

/** Irreversible: asks for the account email before calling the server. */
export function DeleteAccountForm({ email }: { email: string }) {
  const t = useTranslations("account");
  const message = useMessage();
  const [state, action] = useActionState(deleteAccountAction, idleState);
  const [confirmation, setConfirmation] = useState("");
  const errors = state.status === "error" ? state.fieldErrors : undefined;
  const matches = confirmation.trim().toLowerCase() === email.toLowerCase();

  return (
    <form action={action} className="grid gap-4" noValidate>
      <ul className="grid list-disc gap-1 pl-5 text-sm text-muted-foreground">
        <li>{t("deleteWhatGoes")}</li>
        <li>{t("deleteWhatStays")}</li>
        <li>{t("deleteOwned")}</li>
      </ul>
      {state.status === "error" && !errors ? (
        <FormMessage>{message(state.message)}</FormMessage>
      ) : null}
      <Field
        id="delete-account-confirmation"
        label={t("deleteConfirmLabel", { email })}
        error={message(errors?.confirmation)}
      >
        <Input
          {...fieldAria("delete-account-confirmation", { error: errors?.confirmation })}
          name="confirmation"
          type="email"
          autoComplete="off"
          spellCheck={false}
          value={confirmation}
          onChange={(event) => setConfirmation(event.target.value)}
        />
      </Field>
      <div>
        <SubmitButton variant="destructive" disabled={!matches}>
          {t("deleteAccount")}
        </SubmitButton>
      </div>
    </form>
  );
}
