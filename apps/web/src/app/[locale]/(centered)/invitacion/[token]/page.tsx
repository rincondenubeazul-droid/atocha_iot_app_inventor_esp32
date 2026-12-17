import { invitationTokenSchema } from "@repo/shared";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { SubmitButton } from "@/components/forms/submit-button";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FormMessage } from "@/components/ui/field";
import { signOutAction } from "@/features/auth/actions";
import { AuthCard } from "@/features/auth/components/auth-card";
import { FormSkeleton } from "@/features/auth/components/form-skeleton";
import { AcceptInvitationForm } from "@/features/workspaces/components/accept-invitation-form";
import { getInvitation } from "@/features/workspaces/queries";
import { Link } from "@/i18n/navigation";
import { requireAppUser } from "@/lib/auth";
import { routes } from "@/lib/routes";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("invitation");
  return { title: t("metaTitle"), robots: { index: false }, referrer: "no-referrer" };
}

export default function InvitationPage({ params }: PageProps<"/[locale]/invitacion/[token]">) {
  return (
    <Suspense
      fallback={
        <div className="w-full max-w-sm rounded-xl border bg-card p-6">
          <FormSkeleton fields={1} />
        </div>
      }
    >
      <InvitationContent params={params} />
    </Suspense>
  );
}

async function InvitationContent({
  params,
}: Pick<PageProps<"/[locale]/invitacion/[token]">, "params">) {
  const { token } = await params;
  const path = routes.invitation(token);
  const user = await requireAppUser(path);
  const t = await getTranslations("invitation");
  const tRoles = await getTranslations("workspace.roles");

  const parsed = invitationTokenSchema.safeParse(token);
  const invitation = parsed.success ? await getInvitation(parsed.data) : null;

  if (!invitation || invitation.status !== "pending") {
    const message = !invitation
      ? t("notFound")
      : invitation.status === "expired"
        ? t("expired")
        : t("accepted");
    return (
      <AuthCard
        title={invitation ? t("title", { workspace: invitation.workspace_name }) : t("metaTitle")}
      >
        <div className="grid gap-4">
          <FormMessage>{message}</FormMessage>
          <Button asChild variant="outline">
            <Link href={routes.workspaces}>{t("goToApp")}</Link>
          </Button>
        </div>
      </AuthCard>
    );
  }

  const role = tRoles(invitation.role);
  const description = invitation.inviter_name
    ? t("description", { inviter: invitation.inviter_name, role })
    : t("descriptionNoInviter", { role });
  const sameAccount = invitation.email.toLowerCase() === user.email.toLowerCase();

  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle>{t("title", { workspace: invitation.workspace_name })}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        {sameAccount ? (
          <AcceptInvitationForm token={token} />
        ) : (
          <form action={signOutAction} className="grid gap-4">
            <FormMessage>
              {t("wrongAccount", { email: invitation.email, current: user.email })}
            </FormMessage>
            <input type="hidden" name="next" value={path} />
            <SubmitButton variant="outline">{t("switchAccount")}</SubmitButton>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
