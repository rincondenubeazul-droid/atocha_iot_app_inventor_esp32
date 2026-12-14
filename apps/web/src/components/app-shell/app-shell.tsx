"use client";

import { PanelLeftIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  Suspense,
  createContext,
  type ReactNode,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/button";
import { usePathname } from "@/i18n/navigation";
import { useLocalStorage } from "@/lib/use-local-storage";
import { cn } from "@/lib/utils";

type SidebarState = { open: boolean; toggle: () => void; close: () => void };
const SidebarContext = createContext<SidebarState | null>(null);

export function useSidebar() {
  const value = use(SidebarContext);
  if (!value) throw new Error("useSidebar must be used inside <AppShell>");
  return value;
}

const STORAGE_KEY = "sidebar.collapsed";
const DESKTOP = "(min-width: 768px)";

/**
 * Two-column app layout. On desktop the sidebar can be collapsed (remembered in
 * localStorage); on small screens it opens as an overlay. When hidden it is
 * `invisible`, so it leaves the tab order and the accessibility tree.
 */
export function AppShell({ sidebar, children }: { sidebar: ReactNode; children: ReactNode }) {
  const t = useTranslations("common");
  const [collapsed, setCollapsed] = useLocalStorage(STORAGE_KEY);
  const desktopOpen = collapsed !== "1";
  const [mobileOpen, setMobileOpen] = useState(false);
  const asideRef = useRef<HTMLElement>(null);

  const toggle = useCallback(() => {
    if (window.matchMedia(DESKTOP).matches) {
      setCollapsed((value) => (value === "1" ? "0" : "1"));
    } else {
      setMobileOpen((open) => !open);
    }
  }, [setCollapsed]);
  const close = useCallback(() => setMobileOpen(false), []);

  useEffect(() => {
    if (!mobileOpen) return;
    asideRef.current?.focus();
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileOpen, close]);

  const value = useMemo(() => ({ open: desktopOpen, toggle, close }), [desktopOpen, toggle, close]);

  return (
    <SidebarContext value={value}>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2"
      >
        {t("skipToContent")}
      </a>
      {/* Reading the URL suspends on dynamic routes: keep it out of the static shell. */}
      <Suspense fallback={null}>
        <OnRouteChange callback={close} />
      </Suspense>
      <div className="flex h-dvh overflow-hidden">
        {mobileOpen ? (
          <div aria-hidden className="fixed inset-0 z-30 bg-black/40 md:hidden" onClick={close} />
        ) : null}
        <aside
          ref={asideRef}
          tabIndex={-1}
          data-state={desktopOpen ? "open" : "collapsed"}
          className={cn(
            "z-40 flex w-72 shrink-0 flex-col border-r bg-sidebar text-sidebar-foreground outline-none transition-[transform,width] duration-200 motion-reduce:transition-none",
            "max-md:fixed max-md:inset-y-0 max-md:left-0",
            mobileOpen ? "max-md:translate-x-0" : "max-md:invisible max-md:-translate-x-full",
            desktopOpen ? "md:w-64" : "md:invisible md:w-0 md:border-r-0",
          )}
        >
          {sidebar}
        </aside>
        <main
          id="main"
          tabIndex={-1}
          className="flex min-w-0 flex-1 flex-col overflow-y-auto outline-none"
        >
          {children}
        </main>
      </div>
    </SidebarContext>
  );
}

/** Closes the mobile overlay after each navigation (links and router.push alike). */
function OnRouteChange({ callback }: { callback: () => void }) {
  const pathname = usePathname();
  useEffect(() => {
    callback();
  }, [pathname, callback]);
  return null;
}

/** Button that shows/hides the sidebar; rendered in page headers. */
export function SidebarTrigger({ className }: { className?: string }) {
  const t = useTranslations("sidebar");
  const { open, toggle } = useSidebar();
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      onClick={toggle}
      className={cn(open ? "md:hidden" : undefined, className)}
      aria-label={t("expandSidebar")}
    >
      <PanelLeftIcon aria-hidden />
    </Button>
  );
}
