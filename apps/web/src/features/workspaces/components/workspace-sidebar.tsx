"use client";

import {
  HomeIcon,
  PanelLeftCloseIcon,
  SettingsIcon,
  SparklesIcon,
  Trash2Icon,
  UsersIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { useSidebar } from "@/components/app-shell/app-shell";
import { Button } from "@/components/ui/button";
import { UserMenu } from "@/features/account/components/user-menu";
import {
  type SwitcherWorkspace,
  WorkspaceSwitcher,
} from "@/features/workspaces/components/workspace-switcher";
import { Link, usePathname } from "@/i18n/navigation";
import { routes } from "@/lib/routes";
import { cn } from "@/lib/utils";

export function WorkspaceSidebar({
  workspace,
  workspaces,
  profile,
  search,
  children,
}: {
  workspace: SwitcherWorkspace;
  workspaces: SwitcherWorkspace[];
  profile: { displayName: string | null; email: string };
  /** Search trigger (opens the command palette). */
  search?: ReactNode;
  /** Page tree. */
  children?: ReactNode;
}) {
  const t = useTranslations();
  const { toggle } = useSidebar();
  const pathname = usePathname();

  const nav = [
    { href: routes.workspace(workspace.slug), label: t("workspace.home"), icon: HomeIcon },
    { href: routes.ai(workspace.slug), label: t("workspace.ai"), icon: SparklesIcon },
    { href: routes.sharedWithMe, label: t("workspace.sharedWithMe"), icon: UsersIcon },
    { href: routes.settings(workspace.slug), label: t("workspace.settings"), icon: SettingsIcon },
    { href: routes.trash(workspace.slug), label: t("workspace.trash"), icon: Trash2Icon },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-1 p-2">
        <WorkspaceSwitcher current={workspace} workspaces={workspaces} />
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
          {search ? <li>{search}</li> : null}
          {nav.map(({ href, label, icon: Icon }) => {
            const active = pathname === href;
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none hover:bg-sidebar-accent focus-visible:ring-[3px] focus-visible:ring-ring/50",
                    active && "bg-sidebar-accent font-medium",
                  )}
                >
                  <Icon aria-hidden className="size-4 text-muted-foreground" />
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">{children}</div>
      </nav>
      <div className="border-t p-2">
        <UserMenu displayName={profile.displayName} email={profile.email} />
      </div>
    </div>
  );
}
