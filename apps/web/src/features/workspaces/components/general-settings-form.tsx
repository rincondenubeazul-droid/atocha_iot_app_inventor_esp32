"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { SubmitButton } from "@/components/forms/submit-button";
import { useMessage } from "@/components/forms/use-message";
import { Field, fieldAria, FormMessage } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { updateWorkspaceAction } from "@/features/workspaces/actions";
import { idleState } from "@/lib/action-state";

export function GeneralSettingsForm({
  workspace,
  canEdit,
}: {
  workspace: { id: string; name: string; slug: string };
  canEdit: boolean;
}) {
  const t = useTranslations("settings");
  const tCommon = useTranslations("common");
  const message = useMessage();
  const [state, action] = useActionState(updateWorkspaceAction, idleState);
  const errors = state.status === "error" ? state.fieldErrors : undefined;
  const values = state.status === "error" ? state.values : undefined;

  return (
    <form action={action} className="grid gap-4" noValidate>
      {state.status === "error" && (!errors || errors.slug === "errors.slug_taken") ? (
        <FormMessage>{message(state.message)}</FormMessage>
      ) : null}
      {state.status === "success" ? (
        <FormMessage tone="success">{message(state.message)}</FormMessage>
      ) : null}
      <input type="hidden" name="workspaceId" value={workspace.id} />
      <input type="hidden" name="currentSlug" value={workspace.slug} />
      <Field id="ws-name" label={t("name")} error={message(errors?.name)}>
        <Input
          {...fieldAria("ws-name", { error: errors?.name })}
          name="name"
          required
          maxLength={100}
          readOnly={!canEdit}
          defaultValue={values?.name ?? workspace.name}
          key={`n-${values?.name ?? workspace.name}`}
        />
      </Field>
      <Field
        id="ws-slug"
        label={t("slug")}
        description={t("slugDescription")}
        error={message(errors?.slug)}
      >
        <Input
          {...fieldAria("ws-slug", { error: errors?.slug, description: true })}
          name="slug"
          required
          maxLength={48}
          readOnly={!canEdit}
          spellCheck={false}
          autoCapitalize="none"
          defaultValue={values?.slug ?? workspace.slug}
          key={`s-${values?.slug ?? workspace.slug}`}
        />
      </Field>
      {canEdit ? (
        <div>
          <SubmitButton pendingLabel={tCommon("saving")}>{tCommon("save")}</SubmitButton>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{t("onlyAdmins")}</p>
      )}
    </form>
  );
}
