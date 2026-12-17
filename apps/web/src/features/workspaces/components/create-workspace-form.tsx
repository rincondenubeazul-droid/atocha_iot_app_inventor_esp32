"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { SubmitButton } from "@/components/forms/submit-button";
import { useMessage } from "@/components/forms/use-message";
import { Button } from "@/components/ui/button";
import { Field, fieldAria, FormMessage } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { createWorkspaceAction } from "@/features/workspaces/actions";
import { Link } from "@/i18n/navigation";
import { idleState } from "@/lib/action-state";

export function CreateWorkspaceForm({ cancelHref }: { cancelHref?: string }) {
  const t = useTranslations("onboarding");
  const message = useMessage();
  const [state, action] = useActionState(createWorkspaceAction, idleState);
  const errors = state.status === "error" ? state.fieldErrors : undefined;
  const values = state.status === "error" ? state.values : undefined;
  const formError = state.status === "error" && !errors ? message(state.message) : undefined;

  return (
    <form action={action} className="grid gap-4" noValidate>
      <FormMessage>{formError}</FormMessage>
      <Field id="name" label={t("workspaceName")} error={message(errors?.name)}>
        <Input
          {...fieldAria("name", { error: errors?.name })}
          name="name"
          required
          maxLength={100}
          autoComplete="organization"
          placeholder={t("workspaceNamePlaceholder")}
          defaultValue={values?.name}
          key={values?.name}
          autoFocus
        />
      </Field>
      <SubmitButton className="w-full">{t("submit")}</SubmitButton>
      {cancelHref ? (
        <Button asChild variant="ghost" className="w-full">
          <Link href={cancelHref}>{t("backToApp")}</Link>
        </Button>
      ) : null}
    </form>
  );
}
