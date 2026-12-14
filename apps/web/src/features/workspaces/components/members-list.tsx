"use client";

import { MoreHorizontalIcon } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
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
} from "@/components/ui/alert-dialog";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  removeMemberAction,
  revokeInvitationAction,
  setMemberRoleAction,
  transferOwnershipAction,
} from "@/features/workspaces/actions";
import type { Member, PendingInvitation, WorkspaceRole } from "@/features/workspaces/queries";
import type { ActionResult } from "@/lib/action-state";

type Confirm = { kind: "remove" | "transfer"; member: Member } | null;

export function MembersList({
  workspaceId,
  members,
  invitations,
  myRole,
  myUserId,
}: {
  workspaceId: string;
  members: Member[];
  invitations: PendingInvitation[];
  myRole: WorkspaceRole;
  myUserId: string;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const message = useMessage();
  const [pending, startTransition] = useTransition();
  const [confirm, setConfirm] = useState<Confirm>(null);

  const run = (action: () => Promise<ActionResult<undefined>>, success: string) =>
    startTransition(async () => {
      const result = await action();
      if (result.ok) toast.success(success);
      else toast.error(message(result.error));
    });

  // The database enforces these rules; the UI only hides what would be refused.
  const canManage = (member: Member) =>
    member.userId !== myUserId &&
    member.role !== "owner" &&
    (myRole === "owner" || (myRole === "admin" && member.role === "member"));
  const isAdmin = myRole === "owner" || myRole === "admin";
  const nameOf = (member: Member) => member.displayName || member.email;

  return (
    <div className="grid gap-6">
      <ul className="divide-y rounded-lg border">
        {members.map((member) => {
          const name = nameOf(member);
          return (
            <li key={member.userId} className="flex items-center gap-3 px-3 py-2.5">
              <Avatar name={name} className="size-8 text-xs" />
              <div className="grid min-w-0 flex-1">
                <span className="truncate text-sm font-medium">
                  {member.userId === myUserId ? t("settings.memberYou", { name }) : name}
                </span>
                <span className="truncate text-xs text-muted-foreground">{member.email}</span>
              </div>
              {canManage(member) ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={pending}
                      aria-label={t("settings.memberActions", { name })}
                    >
                      {t(`workspace.roles.${member.role}`)}
                      <MoreHorizontalIcon aria-hidden />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-56">
                    <DropdownMenuLabel>{t("settings.changeRole")}</DropdownMenuLabel>
                    <DropdownMenuRadioGroup
                      value={member.role}
                      onValueChange={(role) =>
                        role !== member.role &&
                        run(
                          () =>
                            setMemberRoleAction({
                              workspaceId,
                              userId: member.userId,
                              role: role as "admin" | "member",
                            }),
                          t("settings.roleChanged"),
                        )
                      }
                    >
                      <DropdownMenuRadioItem value="admin">
                        {t("workspace.roles.admin")}
                      </DropdownMenuRadioItem>
                      <DropdownMenuRadioItem value="member">
                        {t("workspace.roles.member")}
                      </DropdownMenuRadioItem>
                    </DropdownMenuRadioGroup>
                    <DropdownMenuSeparator />
                    {myRole === "owner" ? (
                      <DropdownMenuItem onSelect={() => setConfirm({ kind: "transfer", member })}>
                        {t("settings.transfer")}
                      </DropdownMenuItem>
                    ) : null}
                    <DropdownMenuItem
                      variant="destructive"
                      onSelect={() => setConfirm({ kind: "remove", member })}
                    >
                      {t("settings.remove")}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : (
                <span className="px-3 text-sm text-muted-foreground">
                  {t(`workspace.roles.${member.role}`)}
                </span>
              )}
            </li>
          );
        })}
      </ul>

      {isAdmin ? (
        <section aria-labelledby="pending-invitations" className="grid gap-2">
          <h3 id="pending-invitations" className="text-sm font-medium">
            {t("settings.pendingInvitations")}
          </h3>
          {invitations.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("settings.noPendingInvitations")}</p>
          ) : (
            <ul className="divide-y rounded-lg border">
              {invitations.map((invitation) => (
                <li key={invitation.id} className="flex items-center gap-3 px-3 py-2">
                  <div className="grid min-w-0 flex-1">
                    <span className="truncate text-sm">{invitation.email}</span>
                    <span className="text-xs text-muted-foreground">
                      {t(`workspace.roles.${invitation.role}`)} ·{" "}
                      {t("settings.expires", {
                        date: format.relativeTime(new Date(invitation.expiresAt)),
                      })}
                    </span>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={pending}
                    aria-label={`${t("settings.revoke")}: ${invitation.email}`}
                    onClick={() =>
                      run(
                        () => revokeInvitationAction({ workspaceId, invitationId: invitation.id }),
                        t("settings.revoked"),
                      )
                    }
                  >
                    {t("settings.revoke")}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      <AlertDialog open={confirm !== null} onOpenChange={(open) => !open && setConfirm(null)}>
        <AlertDialogContent>
          {confirm ? (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {confirm.kind === "remove"
                    ? t("settings.removeConfirmTitle", { name: nameOf(confirm.member) })
                    : t("settings.transferConfirmTitle", { name: nameOf(confirm.member) })}
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {confirm.kind === "remove"
                    ? t("settings.removeConfirmBody")
                    : t("settings.transferConfirmBody")}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
                <AlertDialogAction
                  destructive={confirm.kind === "remove"}
                  onClick={() => {
                    const { kind, member } = confirm;
                    setConfirm(null);
                    if (kind === "remove") {
                      run(
                        () => removeMemberAction({ workspaceId, userId: member.userId }),
                        t("settings.removed"),
                      );
                    } else {
                      run(
                        () => transferOwnershipAction({ workspaceId, userId: member.userId }),
                        t("settings.transferred"),
                      );
                    }
                  }}
                >
                  {confirm.kind === "remove" ? t("settings.remove") : t("settings.transfer")}
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          ) : null}
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
