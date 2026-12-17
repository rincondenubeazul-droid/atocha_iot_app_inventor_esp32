import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AppShell } from "@/components/app-shell/app-shell";
import { PageTree } from "@/features/pages/components/page-tree";
import { SearchDialog } from "@/features/pages/components/search-dialog";
import { getSidebarPages } from "@/features/pages/queries";
import { SidebarSkeleton } from "@/features/workspaces/components/sidebar-skeleton";
import { WorkspaceSidebar } from "@/features/workspaces/components/workspace-sidebar";
import { getMyProfile, getMyWorkspaces, getWorkspaceBySlug } from "@/features/workspaces/queries";
import { requireAppUser } from "@/lib/auth";
import { routes } from "@/lib/routes";

export default function WorkspaceLayout({ children, params }: LayoutProps<"/[locale]/w/[slug]">) {
  return (
    <AppShell
      sidebar={
        <Suspense fallback={<SidebarSkeleton />}>
          <Sidebar params={params} />
        </Suspense>
      }
    >
      {children}
    </AppShell>
  );
}

async function Sidebar({ params }: Pick<LayoutProps<"/[locale]/w/[slug]">, "params">) {
  const { slug } = await params;
  const user = await requireAppUser(routes.workspace(slug));
  const workspace = await getWorkspaceBySlug(slug);
  if (!workspace) notFound();
  const [workspaces, profile, pages] = await Promise.all([
    getMyWorkspaces(),
    getMyProfile(),
    getSidebarPages(workspace.id),
  ]);

  return (
    <WorkspaceSidebar
      workspace={{ id: workspace.id, name: workspace.name, slug: workspace.slug }}
      workspaces={workspaces.map(({ id, name, slug: s }) => ({ id, name, slug: s }))}
      profile={{ displayName: profile?.displayName ?? null, email: profile?.email ?? user.email }}
      search={<SearchDialog workspaceId={workspace.id} workspaceSlug={workspace.slug} />}
    >
      <PageTree
        workspaceId={workspace.id}
        workspaceSlug={workspace.slug}
        userId={user.id}
        pages={pages}
      />
    </WorkspaceSidebar>
  );
}
