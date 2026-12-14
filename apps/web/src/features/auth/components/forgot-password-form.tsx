"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { SubmitButton } from "@/components/forms/submit-button";
import { useMessage } from "@/components/forms/use-message";
import { Field, fieldAria, FormMessage } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { forgotPasswordAction } from "@/features/auth/actions";
import { idleState } from "@/lib/action-state";

export function ForgotPasswordForm() {
  const t = useTranslations("auth");
  const message = useMessage();
  const [state, action] = useActionState(forgotPasswordAction, idleState);
  const errors = state.status === "error" ? state.fieldErrors : undefined;
  const values = state.status === "error" ? state.values : undefined;
  const formError = state.status === "error" && !errors ? message(state.message) : undefined;

  return (
    <form action={action} className="grid gap-4" noValidate>
      <FormMessage>{formError}</FormMessage>
      <Field id="email" label={t("email")} error={message(errors?.email)}>
        <Input
          {...fieldAria("email", { error: errors?.email })}
          name="email"
          type="email"
          autoComplete="email"
          required
          defaultValue={values?.email}
          key={values?.email}
        />
      </Field>
      <SubmitButton className="w-full">{t("submitForgot")}</SubmitButton>
    </form>
  );
}
