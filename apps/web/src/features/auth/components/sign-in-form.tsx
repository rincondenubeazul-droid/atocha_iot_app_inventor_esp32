"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { PasswordInput } from "@/components/forms/password-input";
import { SubmitButton } from "@/components/forms/submit-button";
import { useMessage } from "@/components/forms/use-message";
import { Field, fieldAria, FormMessage } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { signInAction } from "@/features/auth/actions";
import { Link } from "@/i18n/navigation";
import { idleState } from "@/lib/action-state";
import { routes } from "@/lib/routes";

export function SignInForm({ next, notice }: { next: string; notice?: string }) {
  const t = useTranslations("auth");
  const message = useMessage();
  const [state, action] = useActionState(signInAction, idleState);
  const errors = state.status === "error" ? state.fieldErrors : undefined;
  const values = state.status === "error" ? state.values : undefined;
  const formError = state.status === "error" && !errors ? message(state.message) : undefined;

  return (
    <form action={action} className="grid gap-4" noValidate>
      <FormMessage>{formError ?? message(notice)}</FormMessage>
      <input type="hidden" name="next" value={next} />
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
      <Field id="password" label={t("password")} error={message(errors?.password)}>
        <PasswordInput
          {...fieldAria("password", { error: errors?.password })}
          name="password"
          autoComplete="current-password"
          required
        />
      </Field>
      <div className="-mt-2 text-right text-sm">
        <Link
          href={routes.forgotPassword}
          className="text-muted-foreground underline-offset-4 hover:underline"
        >
          {t("forgotPassword")}
        </Link>
      </div>
      <SubmitButton className="w-full">{t("submitSignIn")}</SubmitButton>
    </form>
  );
}
