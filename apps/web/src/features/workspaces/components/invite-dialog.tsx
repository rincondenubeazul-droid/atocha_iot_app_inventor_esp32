"use client";

import { CopyIcon, UserPlusIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { type FormEvent, useState, useTransition } from "react";
import { toast } from "sonner";
import { useMessage } from "@/components/forms/use-message";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, fieldAria, FormMessage } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { track } from "@/features/analytics/analytics";
import { type InviteResult, inviteMemberAction } from "@/features/workspaces/actions";

export function InviteDialog({
  workspaceId,
  canInviteAdmins,
}: {
  workspaceId: string;
  canInviteAdmins: boolean;
}) {
  const t = useTranslations();
  const message = useMessage();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [invite, setInvite] = useState<InviteResult | null>(null);
  const [pending, startTransition] = useTransition();

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await inviteMemberAction({
        workspaceId,
        email: String(data.get("email") ?? ""),
        role: String(data.get("role") ?? "member") as "member" | "admin",
      });
      if (!result.ok) {
        setError(message(result.error));
        return;
      }
      setError(undefined);
      setInvite(result.data);
      track("member_invited");
      toast.success(
        result.data.emailed
          ? t("settings.inviteSent", { email: result.data.email })
          : t("settings.inviteNotEmailed"),
      );
    });
  };

  const onOpenChange = (value: boolean) => {
    setOpen(value);
    if (!value) {
      setInvite(null);
      setError(undefined);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button size="sm">
          <UserPlusIcon aria-hidden />
          {t("settings.invite")}
        </Button>
      </DialogTrigger>
      <DialogContent closeLabel={t("common.close")}>
        <DialogHeader>
          <DialogTitle>{t("settings.inviteTitle")}</DialogTitle>
          <DialogDescription>{t("settings.membersDescription")}</DialogDescription>
        </DialogHeader>
        {invite ? (
          <div className="grid gap-3">
            <Label htmlFor="invite-link">{t("settings.inviteLinkLabel")}</Label>
            <div className="flex gap-2">
              <Input
                id="invite-link"
                value={invite.link}
                readOnly
                onFocus={(e) => e.currentTarget.select()}
                aria-describedby="invite-link-hint"
              />
              <Button
                type="button"
                variant="outline"
                onClick={async () => {
                  await navigator.clipboard.writeText(invite.link);
                  toast.success(t("settings.copied"));
                }}
              >
                <CopyIcon aria-hidden />
                {t("settings.copyLink")}
              </Button>
            </div>
            <p id="invite-link-hint" className="text-xs text-muted-foreground">
              {t("settings.inviteLinkHint", { email: invite.email })}
            </p>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setInvite(null)}>
                {t("settings.invite")}
              </Button>
              <Button type="button" onClick={() => onOpenChange(false)}>
                {t("common.close")}
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <form onSubmit={onSubmit} className="grid gap-4" noValidate>
            <FormMessage>{error}</FormMessage>
            <Field id="invite-email" label={t("settings.inviteEmail")}>
              <Input
                {...fieldAria("invite-email", {})}
                name="email"
                type="email"
                autoComplete="off"
                required
                autoFocus
              />
            </Field>
            <fieldset className="grid gap-2">
              <legend className="mb-1 text-sm font-medium">{t("settings.inviteRole")}</legend>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="role"
                  value="member"
                  defaultChecked
                  className="accent-primary"
                />
                {t("workspace.roles.member")}
              </label>
              {canInviteAdmins ? (
                <label className="flex items-center gap-2 text-sm">
                  <input type="radio" name="role" value="admin" className="accent-primary" />
                  {t("workspace.roles.admin")}
                </label>
              ) : null}
            </fieldset>
            <DialogFooter>
              <Button type="submit" disabled={pending}>
                {t("settings.invite")}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
