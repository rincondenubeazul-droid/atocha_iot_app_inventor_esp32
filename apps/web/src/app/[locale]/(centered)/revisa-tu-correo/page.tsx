import { MailCheckIcon } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { TrackOnMount } from "@/features/analytics/track-on-mount";
import { AuthCard } from "@/features/auth/components/auth-card";
import { Link } from "@/i18n/navigation";
import { routes } from "@/lib/routes";
import { firstParam } from "@/lib/search-params";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth");
  return { title: t("checkEmailMetaTitle"), robots: { index: false } };
}

export default async function CheckEmailPage({
  searchParams,
}: PageProps<"/[locale]/revisa-tu-correo">) {
  const t = await getTranslations("auth");
  return (
    <AuthCard
      title={
        <span className="flex items-center gap-2">
          <MailCheckIcon aria-hidden className="size-5 text-primary" />
          {t("checkEmailTitle")}
        </span>
      }
      footer={
        <Link href={routes.signIn} className="hover:underline">
          {t("backToSignIn")}
        </Link>
      }
    >
      <Suspense fallback={<Skeleton className="h-16 w-full" />}>
        <CheckEmailBody searchParams={searchParams} />
      </Suspense>
    </AuthCard>
  );
}

async function CheckEmailBody({
  searchParams,
}: Pick<PageProps<"/[locale]/revisa-tu-correo">, "searchParams">) {
  const t = await getTranslations("auth");
  const recovery = firstParam(await searchParams, "motivo") === "recuperacion";
  return (
    <div className="grid gap-3 text-sm">
      {recovery ? null : <TrackOnMount event="signup_completed" />}
      <p>{recovery ? t("checkEmailRecoveryBody") : t("checkEmailBody")}</p>
      <p className="text-muted-foreground">{t("checkEmailHint")}</p>
    </div>
  );
}
