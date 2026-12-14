"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { PasswordInput } from "@/components/forms/password-input";
import { SubmitButton } from "@/components/forms/submit-button";
import { useMessage } from "@/components/forms/use-message";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, fieldAria, FormMessage } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LegalLinks } from "@/features/auth/components/legal-links";
import { signUpAction } from "@/features/auth/actions";
import { idleState } from "@/lib/action-state";

export function SignUpForm({ next }: { next: string }) {
  const t = useTranslations("auth");
  const message = useMessage();
  const [state, action] = useActionState(signUpAction, idleState);
  const errors = state.status === "error" ? state.fieldErrors : undefined;
  const values = state.status === "error" ? state.values : undefined;
  const formError = state.status === "error" && !errors ? message(state.message) : undefined;

  return (
    <form action={action} className="grid gap-4" noValidate>
      <FormMessage>{formError}</FormMessage>
      <input type="hidden" name="next" value={next} />
      <Field id="fullName" label={t("fullName")} error={message(errors?.fullName)}>
        <Input
          {...fieldAria("fullName", { error: errors?.fullName })}
          name="fullName"
          autoComplete="name"
          required
          maxLength={100}
          defaultValue={values?.fullName}
          key={`n-${values?.fullName}`}
        />
      </Field>
      <Field id="email" label={t("email")} error={message(errors?.email)}>
        <Input
          {...fieldAria("email", { error: errors?.email })}
          name="email"
          type="email"
          autoComplete="email"
          required
          defaultValue={values?.email}
          key={`e-${values?.email}`}
        />
      </Field>
      <Field
        id="password"
        label={t("password")}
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
      <div className="grid gap-2">
        <div className="flex items-start gap-3">
          <Checkbox
            id="acceptLegal"
            name="acceptLegal"
            required
            aria-invalid={errors?.acceptLegal ? true : undefined}
            aria-describedby={errors?.acceptLegal ? "acceptLegal-error" : undefined}
            className="mt-0.5"
          />
          <Label htmlFor="acceptLegal" className="leading-snug font-normal">
            <LegalLinks messageKey="auth.acceptLegal" />
          </Label>
        </div>
        {errors?.acceptLegal ? (
          <p id="acceptLegal-error" role="alert" className="text-sm text-destructive">
            {message(errors.acceptLegal)}
          </p>
        ) : null}
      </div>
      <SubmitButton className="w-full">{t("submitSignUp")}</SubmitButton>
    </form>
  );
}
