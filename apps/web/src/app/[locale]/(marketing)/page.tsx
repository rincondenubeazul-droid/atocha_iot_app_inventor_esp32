import { DatabaseIcon, FileTextIcon, UsersIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { routes } from "@/lib/routes";

// Provisional landing for Phase 1; the final landing, pricing and SEO come in Phase 7.
export default function HomePage() {
  const t = useTranslations("marketing");
  const features = [
    { icon: FileTextIcon, title: t("featurePagesTitle"), body: t("featurePagesBody") },
    { icon: DatabaseIcon, title: t("featureDatabasesTitle"), body: t("featureDatabasesBody") },
    { icon: UsersIcon, title: t("featureTeamTitle"), body: t("featureTeamBody") },
  ];
  return (
    <>
      <section className="mx-auto flex max-w-3xl flex-col items-center gap-6 px-6 py-24 text-center">
        <h1 className="text-4xl font-bold tracking-tight text-balance sm:text-5xl">
          {t("headline")}
        </h1>
        <p className="max-w-xl text-lg text-pretty text-muted-foreground">{t("subheadline")}</p>
        <div className="flex gap-3">
          <Button asChild size="lg">
            <Link href={routes.signUp}>{t("ctaSignUp")}</Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link href={routes.signIn}>{t("ctaSignIn")}</Link>
          </Button>
        </div>
      </section>
      <section aria-labelledby="features" className="mx-auto max-w-5xl px-6 pb-24">
        <h2 id="features" className="sr-only">
          {t("featuresTitle")}
        </h2>
        <ul className="grid gap-6 sm:grid-cols-3">
          {features.map(({ icon: Icon, title, body }) => (
            <li key={title} className="rounded-xl border p-6">
              <Icon aria-hidden className="mb-3 size-5 text-primary" />
              <h3 className="mb-1 font-semibold">{title}</h3>
              <p className="text-sm text-muted-foreground">{body}</p>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
