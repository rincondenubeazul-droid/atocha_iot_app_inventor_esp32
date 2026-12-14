"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { PasswordInput } from "@/components/forms/password-input";
import { SubmitButton } from "@/components/forms/submit-button";
import { useMessage } from "@/components/forms/use-message";
import { Field, fieldAria, FormMessage } from "@/components/ui/field";
import { resetPasswordAction } from "@/features/auth/actions";
import { idleState } from "@/lib/action-state";

export function ResetPasswordForm() {
  const t = useTranslations("auth");
  const message = useMessage();
  const [state, action] = useActionState(resetPasswordAction, idleState);
  const errors = state.status === "error" ? state.fieldErrors : undefined;
  const formError = state.status === "error" && !errors ? message(state.message) : undefined;

  return (
    <form action={action} className="grid gap-4" noValidate>
      <FormMessage>{formError}</FormMessage>
      <Field
        id="password"
        label={t("newPassword")}
        description={t("passwordHint")}
        error={message(errors?.password)}
      >
        <PasswordInput
          {...fieldAria("password", { error: errors?.password, description: true })}
          name="password"
          autoComplete="new-password"
          required
          minLength={10}
        />
      </Field>
      <Field
        id="confirmPassword"
        label={t("confirmPassword")}
        error={message(errors?.confirmPassword)}
      >
        <PasswordInput
          {...fieldAria("confirmPassword", { error: errors?.confirmPassword })}
          name="confirmPassword"
          autoComplete="new-password"
          required
        />
      </Field>
      <SubmitButton className="w-full">{t("submitReset")}</SubmitButton>
    </form>
  );
}
