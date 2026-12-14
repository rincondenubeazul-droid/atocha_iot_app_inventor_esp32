import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { AuthCard } from "@/features/auth/components/auth-card";
import { OrDivider } from "@/features/auth/components/divider";
import { FormSkeleton } from "@/features/auth/components/form-skeleton";
import { GoogleButton } from "@/features/auth/components/google-button";
import { SignInForm } from "@/features/auth/components/sign-in-form";
import { Link } from "@/i18n/navigation";
import { env } from "@/lib/env";
import { resolveNextPath } from "@/lib/redirect";
import { routes } from "@/lib/routes";
import { firstParam } from "@/lib/search-params";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth");
  return { title: t("signInMetaTitle"), robots: { index: false } };
}

const NOTICES = {
  enlace: "auth.linkInvalid",
  oauth: "auth.oauthError",
  limite: "errors.rate_limited",
} as const;

export default async function SignInPage({ searchParams }: PageProps<"/[locale]/entrar">) {
  const t = await getTranslations("auth");
  return (
    <AuthCard title={t("signInTitle")} description={t("signInDescription")}>
      <Suspense fallback={<FormSkeleton />}>
        <SignInContent searchParams={searchParams} />
      </Suspense>
    </AuthCard>
  );
}

async function SignInContent({
  searchParams,
}: Pick<PageProps<"/[locale]/entrar">, "searchParams">) {
  const t = await getTranslations("auth");
  const params = await searchParams;
  const next = resolveNextPath(firstParam(params, "next"), env.NEXT_PUBLIC_SITE_URL);
  const error = firstParam(params, "error");
  const notice = error && error in NOTICES ? NOTICES[error as keyof typeof NOTICES] : undefined;

  return (
    <div className="grid gap-6">
      {env.NEXT_PUBLIC_AUTH_GOOGLE_ENABLED ? (
        <>
          <GoogleButton next={next} />
          <OrDivider label={t("or")} />
        </>
      ) : null}
      <SignInForm next={next} notice={notice} />
      <p className="text-center text-sm text-muted-foreground">
        {t("noAccount")}{" "}
        <Link
          href={{ pathname: routes.signUp, query: { next } }}
          className="font-medium text-foreground underline-offset-4 hover:underline"
        >
          {t("goToSignUp")}
        </Link>
      </p>
    </div>
  );
}
