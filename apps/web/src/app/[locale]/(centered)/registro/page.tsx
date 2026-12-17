import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { AuthCard } from "@/features/auth/components/auth-card";
import { OrDivider } from "@/features/auth/components/divider";
import { FormSkeleton } from "@/features/auth/components/form-skeleton";
import { GoogleButton } from "@/features/auth/components/google-button";
import { SignUpForm } from "@/features/auth/components/sign-up-form";
import { Link } from "@/i18n/navigation";
import { env } from "@/lib/env";
import { resolveNextPath } from "@/lib/redirect";
import { routes } from "@/lib/routes";
import { firstParam } from "@/lib/search-params";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth");
  return { title: t("signUpMetaTitle") };
}

export default async function SignUpPage({ searchParams }: PageProps<"/[locale]/registro">) {
  const t = await getTranslations("auth");
  return (
    <AuthCard title={t("signUpTitle")} description={t("signUpDescription")}>
      <Suspense fallback={<FormSkeleton fields={3} />}>
        <SignUpContent searchParams={searchParams} />
      </Suspense>
    </AuthCard>
  );
}

async function SignUpContent({
  searchParams,
}: Pick<PageProps<"/[locale]/registro">, "searchParams">) {
  const t = await getTranslations("auth");
  const next = resolveNextPath(firstParam(await searchParams, "next"), env.NEXT_PUBLIC_SITE_URL);
  return (
    <div className="grid gap-6">
      {env.NEXT_PUBLIC_AUTH_GOOGLE_ENABLED ? (
        <>
          <GoogleButton next={next} />
          <OrDivider label={t("or")} />
        </>
      ) : null}
      <SignUpForm next={next} />
      <p className="text-center text-sm text-muted-foreground">
        {t("haveAccount")}{" "}
        <Link
          href={{ pathname: routes.signIn, query: { next } }}
          className="font-medium text-foreground underline-offset-4 hover:underline"
        >
          {t("goToSignIn")}
        </Link>
      </p>
    </div>
  );
}
