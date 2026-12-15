import { uuidSchema } from "@repo/shared";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { PageHeader } from "@/components/app-shell/page-header";
import { ContentSkeleton } from "@/components/feedback/content-skeleton";
import { collabUser } from "@/features/collab/user";
import { PageScreen } from "@/features/pages/components/page-screen";
import { getPage } from "@/features/pages/queries";
import { getMyPageAccess } from "@/features/sharing/queries";
import { getMyProfile, getMyWorkspaces } from "@/features/workspaces/queries";
import { requireAppUser } from "@/lib/auth";
import { routes } from "@/lib/routes";

type Props = PageProps<"/[locale]/p/[pageId]">;

async function loadPage(pageId: string) {
  if (!uuidSchema.safeParse(pageId).success) return null;
  return getPage(pageId);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { pageId } = await params;
  const [page, t] = await Promise.all([loadPage(pageId), getTranslations("common")]);
  return {
    title: page ? page.title.trim() || t("untitled") : undefined,
    robots: { index: false },
  };
}

/**
 * A page shared with the user (by email or with a link). Members of the page's
 * workspace are sent to the workspace route, with its sidebar.
 */
export default function SharedPageView({ params }: Props) {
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
  const { pageId } = await params;
  const user = await requireAppUser(routes.sharedPage(pageId));
  const page = await loadPage(pageId);
  if (!page) notFound();
  const [access, profile, workspaces] = await Promise.all([
    getMyPageAccess(page.id),
    getMyProfile(),
    getMyWorkspaces(),
  ]);
  if (!access) notFound();
  const workspace = workspaces.find((w) => w.id === page.workspaceId);
  if (workspace) redirect(routes.page(workspace.slug, page.id));

  return (
    <PageScreen
      page={page}
      access={access}
      user={collabUser(user, profile)}
      pageHrefPrefix={routes.sharedPage("")}
    />
  );
}
