import { useTranslations } from "next-intl";
import { CookieSettingsButton } from "@/features/consent/components/cookie-settings-button";
import { Link } from "@/i18n/navigation";
import { APP_NAME } from "@/lib/env";
import { routes } from "@/lib/routes";

export function SiteFooter() {
  const t = useTranslations("footer");
  return (
    <footer className="border-t">
      <div className="mx-auto flex max-w-5xl flex-col gap-4 px-6 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <p>© {APP_NAME}</p>
        <nav aria-label={t("navLabel")} className="flex flex-wrap gap-x-4 gap-y-2">
          <Link className="hover:text-foreground" href={routes.legal("privacidad")}>
            {t("privacy")}
          </Link>
          <Link className="hover:text-foreground" href={routes.legal("terminos")}>
            {t("terms")}
          </Link>
          <Link className="hover:text-foreground" href={routes.legal("cookies")}>
            {t("cookies")}
          </Link>
          <Link className="hover:text-foreground" href={routes.legal("aviso-legal")}>
            {t("legalNotice")}
          </Link>
          <CookieSettingsButton className="hover:text-foreground">
            {t("cookieSettings")}
          </CookieSettingsButton>
        </nav>
      </div>
    </footer>
  );
}
