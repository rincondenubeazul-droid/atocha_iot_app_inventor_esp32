"use client";

import { BuildingIcon, PanelLeftCloseIcon, UsersIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useSidebar } from "@/components/app-shell/app-shell";
import { Button } from "@/components/ui/button";
import { UserMenu } from "@/features/account/components/user-menu";
import { PageIcon } from "@/features/pages/components/page-icon";
import type { SharedPage } from "@/features/sharing/queries";
import { Link, usePathname } from "@/i18n/navigation";
import { routes } from "@/lib/routes";
import { cn } from "@/lib/utils";

const itemClass =
  "flex items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none hover:bg-sidebar-accent focus-visible:ring-[3px] focus-visible:ring-ring/50";

/**
 * Sidebar for pages opened as a guest: the pages shared with the user and a way
 * back to their own workspaces (or to create one).
 */
export function SharedSidebar({
  pages,
  hasWorkspaces,
  profile,
}: {
  pages: SharedPage[];
  hasWorkspaces: boolean;
  profile: { displayName: string | null; email: string };
}) {
  const t = useTranslations();
  const { toggle } = useSidebar();
  const pathname = usePathname();
  const untitled = t("common.untitled");

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-1 p-2">
        <p className="min-w-0 flex-1 truncate px-2 text-sm font-semibold">{t("shared.title")}</p>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={toggle}
          aria-label={t("sidebar.collapseSidebar")}
        >
          <PanelLeftCloseIcon aria-hidden />
        </Button>
      </div>
      <nav aria-label={t("sidebar.label")} className="flex min-h-0 flex-1 flex-col">
        <ul className="grid gap-0.5 px-2 pb-2">
          <li>
            <Link
              href={routes.sharedWithMe}
              aria-current={pathname === routes.sharedWithMe ? "page" : undefined}
              className={cn(
                itemClass,
                pathname === routes.sharedWithMe && "bg-sidebar-accent font-medium",
              )}
            >
              <UsersIcon aria-hidden className="size-4 text-muted-foreground" />
              {t("shared.title")}
            </Link>
          </li>
          <li>
            <Link
              href={hasWorkspaces ? routes.workspaces : routes.onboarding}
              className={itemClass}
            >
              <BuildingIcon aria-hidden className="size-4 text-muted-foreground" />
              {hasWorkspaces ? t("shared.myWorkspaces") : t("shared.createWorkspace")}
            </Link>
          </li>
        </ul>
        <section
          aria-labelledby="shared-pages"
          className="min-h-0 flex-1 overflow-y-auto px-2 pb-4"
        >
          <h2 id="shared-pages" className="px-2 py-1 text-xs font-medium text-muted-foreground">
            {t("shared.pages")}
          </h2>
          {pages.length === 0 ? (
            <p className="px-2 py-1 text-sm text-muted-foreground">{t("shared.emptyShort")}</p>
          ) : (
            <ul className="grid gap-0.5">
              {pages.map((page) => {
                const href = routes.sharedPage(page.id);
                const active = pathname === href;
                return (
                  <li key={page.id}>
                    <Link
                      href={href}
                      aria-current={active ? "page" : undefined}
                      className={cn(itemClass, active && "bg-sidebar-accent font-medium")}
                    >
                      <PageIcon icon={page.icon} kind={page.kind} />
                      <span className="min-w-0 flex-1 truncate">
                        {page.title.trim() || untitled}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </nav>
      <div className="border-t p-2">
        <UserMenu displayName={profile.displayName} email={profile.email} />
      </div>
    </div>
  );
}
