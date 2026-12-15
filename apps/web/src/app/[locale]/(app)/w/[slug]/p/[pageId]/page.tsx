import { uuidSchema } from "@repo/shared";
import { LockIcon } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Fragment, Suspense } from "react";
import { PageHeader } from "@/components/app-shell/page-header";
import { ContentSkeleton } from "@/components/feedback/content-skeleton";
import { DatabaseView } from "@/features/databases/components/database-view";
import { RowProperties } from "@/features/databases/components/row-properties";
import { EditorSessionProvider } from "@/features/editor/components/editor-session";
import { PageCanvas } from "@/features/editor/components/page-canvas";
import { PageEditor } from "@/features/editor/components/page-editor";
import { PageMenu } from "@/features/editor/components/page-menu";
import { SaveStatus } from "@/features/editor/components/save-status";
import { getPageContent, getSubpages } from "@/features/editor/queries";
import { PageIcon } from "@/features/pages/components/page-icon";
import { PageTitle } from "@/features/pages/components/page-title";
import { RestoreBanner } from "@/features/pages/components/restore-banner";
import { getPage } from "@/features/pages/queries";
import { getMyProfile, getWorkspaceBySlug } from "@/features/workspaces/queries";
import { collabUser } from "@/features/collab/user";
import { Link } from "@/i18n/navigation";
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
  const [t, content, profile] = await Promise.all([
    getTranslations(),
    getPageContent(page.id),
    getMyProfile(),
  ]);
  if (!content) notFound();
  // A database's children are its rows, shown by the database view.
  const subpages = page.kind === "database" ? [] : await getSubpages(page.id, content.blocks ?? []);
  const untitled = t("common.untitled");
  const archived = page.archivedAt !== null;
  const isDatabase = page.kind === "database";

  return (
    <EditorSessionProvider key={page.id} pageId={page.id} user={collabUser(user, profile)}>
      <PageHeader
        actions={
          <>
            {isDatabase ? null : (
              <>
                <SaveStatus />
                <PageMenu title={page.title} icon={page.icon} />
              </>
            )}
          </>
        }
      >
        <nav aria-label={t("page.breadcrumbs")} className="min-w-0">
          <ol className="flex min-w-0 items-center gap-1 text-muted-foreground">
            {page.ancestors.map((ancestor) => (
              <Fragment key={ancestor.id}>
                <li className="min-w-0">
                  <Link
                    href={routes.page(workspace.slug, ancestor.id)}
                    className="flex min-w-0 items-center gap-1.5 rounded-sm px-1 hover:text-foreground hover:underline"
                  >
                    <PageIcon icon={ancestor.icon} />
                    <span className="max-w-40 truncate">{ancestor.title.trim() || untitled}</span>
                  </Link>
                </li>
                <li aria-hidden>/</li>
              </Fragment>
            ))}
            <li
              className="flex min-w-0 items-center gap-1.5 px-1 text-foreground"
              aria-current="page"
            >
              <PageIcon icon={page.icon} kind={page.kind} />
              <span className="truncate">{page.title.trim() || untitled}</span>
            </li>
          </ol>
        </nav>
        {page.privateOwnerId ? (
          <span className="ml-2 inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-xs text-muted-foreground">
            <LockIcon aria-hidden className="size-3" />
            {t("page.privateBadge")}
          </span>
        ) : null}
      </PageHeader>
      {archived ? <RestoreBanner pageId={page.id} /> : null}
      <PageCanvas
        pageId={page.id}
        icon={page.icon}
        cover={page.coverUrl}
        readOnly={archived}
        wide={isDatabase}
        title={<PageTitle pageId={page.id} title={page.title} readOnly={archived} />}
      >
        {isDatabase ? (
          <DatabaseView
            key={page.id}
            databaseId={page.id}
            workspaceId={workspace.id}
            workspaceSlug={workspace.slug}
            editable={!archived}
          />
        ) : (
          <div className="min-w-0">
            {page.databaseId ? (
              <RowProperties databaseId={page.databaseId} rowId={page.id} editable={!archived} />
            ) : null}
            <PageEditor
              key={page.id}
              pageId={page.id}
              workspaceId={workspace.id}
              workspaceSlug={workspace.slug}
              readable={content.blocks !== null}
              pageHrefPrefix={routes.page(workspace.slug, "")}
              subpages={subpages}
              editable={!archived}
            />
          </div>
        )}
      </PageCanvas>
    </EditorSessionProvider>
  );
}
