import { uuidSchema } from "@repo/shared";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageHeader } from "@/components/app-shell/page-header";
import { ContentSkeleton } from "@/components/feedback/content-skeleton";
import { collabUser } from "@/features/collab/user";
import { aiMode } from "@/features/ai/provider";
import { PageScreen } from "@/features/pages/components/page-screen";
import { getPage } from "@/features/pages/queries";
import { getMyPageAccess } from "@/features/sharing/queries";
import { getMyProfile, getWorkspaceBySlug } from "@/features/workspaces/queries";
import { requireAppUser } from "@/lib/auth";
import { routes } from "@/lib/routes";

type Props = PageProps<"/[locale]/w/[slug]/p/[pageId]">;

async function loadPage(slug: string, pageId: string) {
  if (!uuidSchema.safeParse(pageId).success) return null;
  const workspace = await getWorkspaceBySlug(slug);
  if (!workspace) return null;
  const page = await getPage(pageId);
  return page && page.workspaceId === workspace.id ? { workspace, page } : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, pageId } = await params;
  const [data, t] = await Promise.all([loadPage(slug, pageId), getTranslations("common")]);
  return {
    title: data ? data.page.title.trim() || t("untitled") : undefined,
    robots: { index: false },
  };
}

export default function PageView({ params }: Props) {
  return (
    <Suspense
      fallback={
        <>
          <PageHeader />
          <ContentSkeleton />
        </>
      }
    >
      <PageContent params={params} />
    </Suspense>
  );
}

async function PageContent({ params }: Pick<Props, "params">) {
  const { slug, pageId } = await params;
  const user = await requireAppUser(routes.page(slug, pageId));
  const data = await loadPage(slug, pageId);
  if (!data) notFound();
  const { workspace, page } = data;
  const [access, profile] = await Promise.all([getMyPageAccess(page.id), getMyProfile()]);
  if (!access) notFound();

  return (
    <PageScreen
      page={page}
      access={access}
      user={collabUser(user, profile)}
      pageHrefPrefix={routes.page(workspace.slug, "")}
      ai={aiMode() !== null}
    />
  );
}
