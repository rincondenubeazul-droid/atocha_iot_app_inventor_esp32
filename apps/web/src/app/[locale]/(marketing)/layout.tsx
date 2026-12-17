import { useTranslations } from "next-intl";
import { Logo } from "@/components/layout/logo";
import { SiteFooter } from "@/components/layout/site-footer";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { routes } from "@/lib/routes";

export default function MarketingLayout({ children }: LayoutProps<"/[locale]">) {
  const t = useTranslations("marketing");
  const c = useTranslations("common");
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2"
      >
        {c("skipToContent")}
      </a>
      <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-6">
          <Link href={routes.home} className="shrink-0 rounded-md whitespace-nowrap">
            <Logo />
          </Link>
          <nav aria-label={t("navLabel")} className="flex items-center gap-1 sm:gap-2">
            <Button asChild variant="ghost" size="sm">
              <Link href={routes.pricing}>{t("navPricing")}</Link>
            </Button>
            <Button asChild variant="ghost" size="sm" className="max-sm:hidden">
              <Link href={routes.signIn}>{t("ctaSignIn")}</Link>
            </Button>
            <Button asChild size="sm">
              <Link href={routes.signUp}>{t("ctaSignUp")}</Link>
            </Button>
          </nav>
        </div>
      </header>
      <main id="main" className="flex-1">
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
