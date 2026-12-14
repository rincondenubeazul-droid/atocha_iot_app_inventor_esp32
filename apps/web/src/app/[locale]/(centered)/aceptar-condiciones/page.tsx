import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AcceptLegalForm } from "@/features/auth/components/accept-legal-form";
import { AuthCard } from "@/features/auth/components/auth-card";
import { FormSkeleton } from "@/features/auth/components/form-skeleton";
import { needsLegalAcceptance, requireUser } from "@/lib/auth";
import { env } from "@/lib/env";
import { resolveNextPath } from "@/lib/redirect";
import { routes } from "@/lib/routes";
import { firstParam } from "@/lib/search-params";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("legalGate");
  return { title: t("metaTitle"), robots: { index: false } };
}

export default async function AcceptLegalPage({
  searchParams,
}: PageProps<"/[locale]/aceptar-condiciones">) {
  const t = await getTranslations("legalGate");
  return (
    <AuthCard title={t("title")} description={t("description")}>
      <Suspense fallback={<FormSkeleton fields={1} />}>
        <AcceptLegalContent searchParams={searchParams} />
      </Suspense>
    </AuthCard>
  );
}

async function AcceptLegalContent({
  searchParams,
}: Pick<PageProps<"/[locale]/aceptar-condiciones">, "searchParams">) {
  const next = resolveNextPath(firstParam(await searchParams, "next"), env.NEXT_PUBLIC_SITE_URL);
  const user = await requireUser(routes.acceptLegal);
  if (!(await needsLegalAcceptance(user.id))) redirect(next);
  return <AcceptLegalForm next={next} />;
}
