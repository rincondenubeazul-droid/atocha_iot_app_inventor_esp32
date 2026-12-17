"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { SubmitButton } from "@/components/forms/submit-button";
import { useMessage } from "@/components/forms/use-message";
import { Field, fieldAria, FormMessage } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { updateProfileAction } from "@/features/account/actions";
import { idleState } from "@/lib/action-state";

export function ProfileForm({ displayName }: { displayName: string }) {
  const t = useTranslations("account");
  const tCommon = useTranslations("common");
  const message = useMessage();
  const [state, action] = useActionState(updateProfileAction, idleState);
  const errors = state.status === "error" ? state.fieldErrors : undefined;
  const values = state.status === "error" ? state.values : undefined;

  return (
    <form action={action} className="grid gap-4" noValidate>
      {state.status === "error" && !errors ? (
        <FormMessage>{message(state.message)}</FormMessage>
      ) : null}
      {state.status === "success" ? (
        <FormMessage tone="success">{message(state.message)}</FormMessage>
      ) : null}
      <Field id="displayName" label={t("displayName")} error={message(errors?.displayName)}>
        <Input
          {...fieldAria("displayName", { error: errors?.displayName })}
          name="displayName"
          autoComplete="name"
          maxLength={100}
          required
          defaultValue={values?.displayName ?? displayName}
          key={values?.displayName ?? displayName}
        />
      </Field>
      <div>
        <SubmitButton pendingLabel={tCommon("saving")}>{tCommon("save")}</SubmitButton>
      </div>
    </form>
  );
}
