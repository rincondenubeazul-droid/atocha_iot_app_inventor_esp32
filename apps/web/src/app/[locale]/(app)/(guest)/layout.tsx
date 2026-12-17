import { type ReactNode, Suspense } from "react";
import { AppShell } from "@/components/app-shell/app-shell";
import { SharedSidebar } from "@/features/sharing/components/shared-sidebar";
import { getSharedWithMe } from "@/features/sharing/queries";
import { SidebarSkeleton } from "@/features/workspaces/components/sidebar-skeleton";
import { getMyProfile, getMyWorkspaces } from "@/features/workspaces/queries";
import { getSessionUser } from "@/lib/auth";

/** Layout of the pages a user opens as a guest (shared with them) and of their list. */
export default function GuestLayout({ children }: { children: ReactNode }) {
  return (
    <AppShell
      sidebar={
        <Suspense fallback={<SidebarSkeleton />}>
          <Sidebar />
        </Suspense>
      }
    >
      {children}
    </AppShell>
  );
}

async function Sidebar() {
  // The page itself redirects signed-out visitors (with the right `next`).
  const user = await getSessionUser();
  if (!user) return <SidebarSkeleton />;
  const [pages, workspaces, profile] = await Promise.all([
    getSharedWithMe(),
    getMyWorkspaces(),
    getMyProfile(),
  ]);
  return (
    <SharedSidebar
      pages={pages}
      hasWorkspaces={workspaces.length > 0}
      profile={{ displayName: profile?.displayName ?? null, email: profile?.email ?? user.email }}
    />
  );
}
