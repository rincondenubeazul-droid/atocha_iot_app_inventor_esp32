import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AuthCard } from "@/features/auth/components/auth-card";
import { FormSkeleton } from "@/features/auth/components/form-skeleton";
import { CreateWorkspaceForm } from "@/features/workspaces/components/create-workspace-form";
import { getMyWorkspaces } from "@/features/workspaces/queries";
import { requireAppUser } from "@/lib/auth";
import { routes } from "@/lib/routes";
import { firstParam } from "@/lib/search-params";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("onboarding");
  return { title: t("metaTitle"), robots: { index: false } };
}

export default async function OnboardingPage({ searchParams }: PageProps<"/[locale]/onboarding">) {
  const t = await getTranslations("onboarding");
  return (
    <AuthCard title={t("title")} description={t("description")}>
      <Suspense fallback={<FormSkeleton fields={1} />}>
        <OnboardingContent searchParams={searchParams} />
      </Suspense>
    </AuthCard>
  );
}

async function OnboardingContent({
  searchParams,
}: Pick<PageProps<"/[locale]/onboarding">, "searchParams">) {
  await requireAppUser(routes.onboarding);
  const [workspaces, params] = await Promise.all([getMyWorkspaces(), searchParams]);
  // `?nuevo` creates an additional workspace; otherwise onboarding is only for new users.
  const creatingAnother = firstParam(params, "nuevo") !== undefined;
  if (workspaces.length > 0 && !creatingAnother) redirect(routes.workspaces);
  return <CreateWorkspaceForm cancelHref={workspaces.length > 0 ? routes.workspaces : undefined} />;
}
