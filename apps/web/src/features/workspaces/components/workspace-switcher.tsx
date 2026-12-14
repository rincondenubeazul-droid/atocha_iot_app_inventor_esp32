"use client";

import { CheckIcon, ChevronsUpDownIcon, PlusIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Link } from "@/i18n/navigation";
import { routes } from "@/lib/routes";

export type SwitcherWorkspace = { id: string; name: string; slug: string };

export function WorkspaceSwitcher({
  current,
  workspaces,
}: {
  current: SwitcherWorkspace;
  workspaces: SwitcherWorkspace[];
}) {
  const t = useTranslations("workspace");
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm font-semibold outline-none hover:bg-sidebar-accent focus-visible:ring-[3px] focus-visible:ring-ring/50">
        <span
          aria-hidden
          className="inline-flex size-6 shrink-0 items-center justify-center rounded-md bg-primary text-xs text-primary-foreground"
        >
          {current.name.charAt(0).toUpperCase()}
        </span>
        {/* Named by its content so the visible name is part of the accessible one (WCAG 2.5.3). */}
        <span className="truncate">{current.name}</span>
        <span className="sr-only">, {t("switcherLabel")}</span>
        <ChevronsUpDownIcon aria-hidden className="ml-auto size-4 shrink-0 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-60">
        <DropdownMenuLabel>{t("switcherLabel")}</DropdownMenuLabel>
        {workspaces.map((workspace) => (
          <DropdownMenuItem key={workspace.id} asChild>
            <Link
              href={routes.workspace(workspace.slug)}
              aria-current={workspace.id === current.id ? "true" : undefined}
            >
              <span className="truncate">{workspace.name}</span>
              {workspace.id === current.id ? (
                <CheckIcon aria-hidden className="ml-auto size-4" />
              ) : null}
            </Link>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href={{ pathname: routes.onboarding, query: { nuevo: "1" } }}>
            <PlusIcon aria-hidden className="size-4" />
            {t("createNew")}
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
