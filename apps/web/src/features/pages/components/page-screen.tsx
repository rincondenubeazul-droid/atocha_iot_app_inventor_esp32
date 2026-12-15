import { LockIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Fragment } from "react";
import { PageHeader } from "@/components/app-shell/page-header";
import type { CollabUser } from "@/features/collab/session";
import { DatabaseView } from "@/features/databases/components/database-view";
import { RowProperties } from "@/features/databases/components/row-properties";
import { EditorSessionProvider } from "@/features/editor/components/editor-session";
import { PageCanvas } from "@/features/editor/components/page-canvas";
import { PageEditor } from "@/features/editor/components/page-editor";
import { PageMenu } from "@/features/editor/components/page-menu";
import { SaveStatus } from "@/features/editor/components/save-status";
import { getPageContent, getSubpages } from "@/features/editor/queries";
import { CommentsPanel } from "@/features/comments/components/comments-panel";
import { PageIcon } from "@/features/pages/components/page-icon";
import { PageTitle } from "@/features/pages/components/page-title";
import { RestoreBanner } from "@/features/pages/components/restore-banner";
import type { PageDetail } from "@/features/pages/queries";
import { hasAccess, type PageAccess } from "@/features/sharing/access";
import { ShareDialog } from "@/features/sharing/components/share-dialog";
import { Link } from "@/i18n/navigation";

type Props = {
  page: PageDetail;
  access: PageAccess;
  user: CollabUser;
  /**
   * Path prefix of links to other pages: the workspace route for members
   * (`/w/<slug>/p/`), the shared-page route for guests (`/p/`).
   */
  pageHrefPrefix: string;
  /** AI writing actions in the editor (members only, when AI is configured). */
  ai?: boolean;
};

/**
 * A page or database with its header, as members and guests see it. What can be
 * changed follows the user's access; the database and the collaboration server
 * enforce it anyway.
 */
export async function PageScreen({ page, access, user, pageHrefPrefix, ai = false }: Props) {
  const [t, content] = await Promise.all([getTranslations(), getPageContent(page.id)]);
  if (!content) notFound();
  const isDatabase = page.kind === "database";
  // A database's children are its rows, shown by the database view.
  const subpages = isDatabase ? [] : await getSubpages(page.id, content.blocks ?? []);
  const untitled = t("common.untitled");
  const archived = page.archivedAt !== null;
  const editable = !archived && hasAccess(access, "edit");

  return (
    <EditorSessionProvider key={page.id} pageId={page.id} user={user}>
      <PageHeader
        actions={
          <>
            {isDatabase ? null : <SaveStatus />}
            <CommentsPanel
              pageId={page.id}
              canComment={!archived && hasAccess(access, "comment")}
            />
            {access === "full_access" && !archived ? <ShareDialog pageId={page.id} /> : null}
            {isDatabase ? null : <PageMenu title={page.title} icon={page.icon} />}
          </>
        }
      >
        <nav aria-label={t("page.breadcrumbs")} className="min-w-0">
          <ol className="flex min-w-0 items-center gap-1 text-muted-foreground">
            {page.ancestors.map((ancestor) => (
              <Fragment key={ancestor.id}>
                <li className="min-w-0">
                  <Link
                    href={`${pageHrefPrefix}${ancestor.id}`}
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
      {archived && access === "full_access" ? <RestoreBanner pageId={page.id} /> : null}
      <PageCanvas
        pageId={page.id}
        icon={page.icon}
        cover={page.coverUrl}
        readOnly={!editable}
        wide={isDatabase}
        title={<PageTitle pageId={page.id} title={page.title} readOnly={!editable} />}
      >
        {isDatabase ? (
          <DatabaseView
            key={page.id}
            databaseId={page.id}
            workspaceId={page.workspaceId}
            pageHrefPrefix={pageHrefPrefix}
            editable={editable}
          />
        ) : (
          <div className="min-w-0">
            {page.databaseId ? (
              <RowProperties databaseId={page.databaseId} rowId={page.id} editable={editable} />
            ) : null}
            <PageEditor
              key={page.id}
              pageId={page.id}
              workspaceId={page.workspaceId}
              readable={content.blocks !== null}
              pageHrefPrefix={pageHrefPrefix}
              subpages={subpages}
              editable={editable}
              ai={ai && editable}
              title={page.title}
            />
          </div>
        )}
      </PageCanvas>
    </EditorSessionProvider>
  );
}
