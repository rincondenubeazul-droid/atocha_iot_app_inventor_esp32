import type { Metadata } from "next";
import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { routes } from "@/lib/routes";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("accountDeleted");
  return { title: t("title"), robots: { index: false } };
}

/** Where the account deletion lands: the session is already gone. */
export default function AccountDeletedPage() {
  const t = useTranslations("accountDeleted");
  return (
    <section className="mx-auto grid max-w-xl gap-4 px-6 py-24 text-center">
      <h1 className="text-3xl font-bold">{t("title")}</h1>
      <p className="text-muted-foreground">{t("body")}</p>
      <div>
        <Button asChild variant="outline">
          <Link href={routes.home}>{t("home")}</Link>
        </Button>
      </div>
    </section>
  );
}
