import { TRASH_RETENTION_DAYS } from "@repo/shared";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageHeader } from "@/components/app-shell/page-header";
import { ContentSkeleton } from "@/components/feedback/content-skeleton";
import { TrashList } from "@/features/pages/components/trash-list";
import { getTrash } from "@/features/pages/queries";
import { getWorkspaceBySlug } from "@/features/workspaces/queries";
import { requireAppUser } from "@/lib/auth";
import { routes } from "@/lib/routes";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("trash");
  return { title: t("title"), robots: { index: false } };
}

export default async function TrashPage({ params }: PageProps<"/[locale]/w/[slug]/papelera">) {
  const t = await getTranslations("trash");
  return (
    <>
      <PageHeader>
        <span className="font-medium">{t("title")}</span>
      </PageHeader>
      <div className="mx-auto grid w-full max-w-3xl gap-6 px-6 py-12">
        <div className="grid gap-1">
          <h1 className="text-2xl font-bold">{t("title")}</h1>
          <p className="text-sm text-muted-foreground">
            {t("description", { days: TRASH_RETENTION_DAYS })}
          </p>
        </div>
        <Suspense fallback={<ContentSkeleton />}>
          <TrashContent params={params} />
        </Suspense>
      </div>
    </>
  );
}

async function TrashContent({ params }: Pick<PageProps<"/[locale]/w/[slug]/papelera">, "params">) {
  const { slug } = await params;
  await requireAppUser(routes.trash(slug));
  const workspace = await getWorkspaceBySlug(slug);
  if (!workspace) notFound();
  return <TrashList entries={await getTrash(workspace.id)} />;
}
