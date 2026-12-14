import type { ReactNode } from "react";
import { SidebarTrigger } from "@/components/app-shell/app-shell";

/** Top bar of a page inside the app: sidebar toggle, breadcrumbs/title and actions. */
export function PageHeader({ children, actions }: { children?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="sticky top-0 z-10 flex h-12 shrink-0 items-center gap-2 border-b bg-background/95 px-3 backdrop-blur supports-[backdrop-filter]:bg-background/80">
      <SidebarTrigger />
      <div className="flex min-w-0 flex-1 items-center gap-1 text-sm">{children}</div>
      {actions ? <div className="flex shrink-0 items-center gap-1">{actions}</div> : null}
    </header>
  );
}
