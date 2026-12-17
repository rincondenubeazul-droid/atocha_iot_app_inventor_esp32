import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { SubmitButton } from "@/components/forms/submit-button";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DeleteAccountForm } from "@/features/account/components/delete-account-form";
import { PasswordEmailForm } from "@/features/account/components/password-email-form";
import { ProfileForm } from "@/features/account/components/profile-form";
import { signOutAction } from "@/features/auth/actions";
import { FormSkeleton } from "@/features/auth/components/form-skeleton";
import { getMyProfile } from "@/features/workspaces/queries";
import { Link } from "@/i18n/navigation";
import { requireAppUser } from "@/lib/auth";
import { routes } from "@/lib/routes";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("account");
  return { title: t("metaTitle"), robots: { index: false } };
}

export default async function AccountPage() {
  const t = await getTranslations("account");
  return (
    <div className="grid w-full max-w-lg gap-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <Link href={routes.workspaces} className="text-sm text-muted-foreground hover:underline">
          {t("backToApp")}
        </Link>
      </div>
      <Suspense fallback={<FormSkeleton fields={2} />}>
        <AccountContent />
      </Suspense>
    </div>
  );
}

async function AccountContent() {
  await requireAppUser(routes.account);
  const [profile, t, tAuth] = await Promise.all([
    getMyProfile(),
    getTranslations("account"),
    getTranslations("auth"),
  ]);
  if (!profile) return null;

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("profile")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <ProfileForm displayName={profile.displayName ?? ""} />
          <div className="grid gap-2">
            <Label htmlFor="account-email">{t("email")}</Label>
            <Input
              id="account-email"
              value={profile.email}
              readOnly
              aria-describedby="account-email-hint"
            />
            <p id="account-email-hint" className="text-xs text-muted-foreground">
              {t("emailHint")}
            </p>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("security")}</CardTitle>
          <CardDescription>{t("changePasswordBody")}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <PasswordEmailForm />
          <form action={signOutAction}>
            <SubmitButton variant="outline">{tAuth("signOut")}</SubmitButton>
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("exportTitle")}</CardTitle>
          <CardDescription>{t("exportBody")}</CardDescription>
        </CardHeader>
        <CardContent>
          {/* A plain link: the browser streams the ZIP straight to disk. */}
          <Button asChild variant="outline">
            <a href={routes.accountExport} download>
              {t("exportButton")}
            </a>
          </Button>
        </CardContent>
      </Card>
      <Card className="border-destructive/40">
        <CardHeader>
          <CardTitle className="text-base text-destructive">{t("deleteTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          <DeleteAccountForm email={profile.email} />
        </CardContent>
      </Card>
    </>
  );
}
