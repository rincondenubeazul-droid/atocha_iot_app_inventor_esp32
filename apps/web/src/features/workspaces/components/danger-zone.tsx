"use client";

import { useTranslations } from "next-intl";
import { useActionState, useState, useTransition } from "react";
import { toast } from "sonner";
import { SubmitButton } from "@/components/forms/submit-button";
import { useMessage } from "@/components/forms/use-message";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Field, fieldAria, FormMessage } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { deleteWorkspaceAction, leaveWorkspaceAction } from "@/features/workspaces/actions";
import { idleState } from "@/lib/action-state";

export function DangerZone({
  workspace,
  isOwner,
}: {
  workspace: { id: string; name: string; slug: string };
  isOwner: boolean;
}) {
  const t = useTranslations();
  const message = useMessage();
  const [pending, startTransition] = useTransition();
  const [state, action] = useActionState(deleteWorkspaceAction, idleState);
  const [confirmation, setConfirmation] = useState("");
  const errors = state.status === "error" ? state.fieldErrors : undefined;

  if (!isOwner) {
    return (
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button variant="outline" className="text-destructive hover:text-destructive">
            {t("settings.leave")}
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("settings.leaveConfirmTitle", { name: workspace.name })}
            </AlertDialogTitle>
            <AlertDialogDescription>{t("settings.leaveConfirmBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              destructive
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  const result = await leaveWorkspaceAction({ workspaceId: workspace.id });
                  if (result && !result.ok) toast.error(message(result.error));
                })
              }
            >
              {t("settings.leave")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    );
  }

  return (
    <form action={action} className="grid gap-4" noValidate>
      <p className="text-sm text-muted-foreground">{t("settings.deleteWorkspaceBody")}</p>
      {state.status === "error" && !errors ? (
        <FormMessage>{message(state.message)}</FormMessage>
      ) : null}
      <input type="hidden" name="workspaceId" value={workspace.id} />
      <Field
        id="delete-confirmation"
        label={t("settings.deleteConfirmLabel", { slug: workspace.slug })}
        error={message(errors?.confirmation)}
      >
        <Input
          {...fieldAria("delete-confirmation", { error: errors?.confirmation })}
          name="confirmation"
          autoComplete="off"
          spellCheck={false}
          value={confirmation}
          onChange={(event) => setConfirmation(event.target.value)}
        />
      </Field>
      <div>
        <SubmitButton variant="destructive" disabled={confirmation.trim() !== workspace.slug}>
          {t("settings.deleteWorkspace")}
        </SubmitButton>
      </div>
    </form>
  );
}
