import {
  BlocksIcon,
  DatabaseIcon,
  FileTextIcon,
  LockIcon,
  type LucideIcon,
  ServerIcon,
  Share2Icon,
  SparklesIcon,
  UsersIcon,
  DownloadIcon,
} from "lucide-react";
import type { Metadata } from "next";
import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import { PLAN_FEATURES, PRO_PRICE_EUR } from "@repo/shared";
import { Button } from "@/components/ui/button";
import { Faq } from "@/features/marketing/faq";
import { JsonLd } from "@/features/marketing/json-ld";
import { marketingMetadata } from "@/features/marketing/metadata";
import { PlanCards } from "@/features/marketing/plan-cards";
import { ProductPreview } from "@/features/marketing/product-preview";
import { Link } from "@/i18n/navigation";
import { APP_NAME, env } from "@/lib/env";
import { routes } from "@/lib/routes";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("metadata");
  return marketingMetadata({ path: routes.home, description: t("description") });
}

export default function HomePage() {
  const t = useTranslations("marketing");
  const features: { icon: LucideIcon; title: string; body: string }[] = [
    { icon: FileTextIcon, title: t("featurePagesTitle"), body: t("featurePagesBody") },
    { icon: BlocksIcon, title: t("featureEditorTitle"), body: t("featureEditorBody") },
    { icon: DatabaseIcon, title: t("featureDatabasesTitle"), body: t("featureDatabasesBody") },
    { icon: UsersIcon, title: t("featureTeamTitle"), body: t("featureTeamBody") },
    { icon: Share2Icon, title: t("featureShareTitle"), body: t("featureShareBody") },
    { icon: SparklesIcon, title: t("featureAiTitle"), body: t("featureAiBody") },
  ];
  const privacy: { icon: LucideIcon; title: string; body: string }[] = [
    { icon: ServerIcon, title: t("privacyPoint1Title"), body: t("privacyPoint1Body") },
    { icon: DownloadIcon, title: t("privacyPoint2Title"), body: t("privacyPoint2Body") },
    { icon: LockIcon, title: t("privacyPoint3Title"), body: t("privacyPoint3Body") },
  ];
  const faq = [1, 2, 3, 4].map((n) => ({
    q: t(`faq${n}Q` as "faq1Q"),
    a: t(`faq${n}A` as "faq1A"),
  }));

  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "SoftwareApplication",
          name: APP_NAME,
          applicationCategory: "BusinessApplication",
          operatingSystem: "Web",
          url: env.NEXT_PUBLIC_SITE_URL,
          inLanguage: "es",
          offers: [
            { "@type": "Offer", name: "Gratis", price: "0", priceCurrency: "EUR" },
            {
              "@type": "Offer",
              name: "Pro",
              price: String(PRO_PRICE_EUR.month),
              priceCurrency: "EUR",
            },
          ],
        }}
      />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: faq.map((item) => ({
            "@type": "Question",
            name: item.q,
            acceptedAnswer: { "@type": "Answer", text: item.a },
          })),
        }}
      />

      <section className="relative overflow-hidden">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 -top-40 -z-10 mx-auto h-[36rem] max-w-5xl rounded-full bg-primary/10 blur-3xl"
        />
        <div className="mx-auto flex max-w-5xl flex-col items-center gap-6 px-6 pt-20 pb-12 text-center sm:pt-28">
          <p className="rounded-full border bg-background/60 px-3 py-1 text-xs font-medium text-muted-foreground">
            {t("eyebrow")}
          </p>
          <h1 className="max-w-3xl text-4xl font-bold tracking-tight text-balance sm:text-6xl">
            {t("headline")}
          </h1>
          <p className="max-w-2xl text-lg text-pretty text-muted-foreground">{t("subheadline")}</p>
          <div className="flex flex-wrap justify-center gap-3">
            <Button asChild size="lg">
              <Link href={routes.signUp}>{t("ctaSignUp")}</Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link href={routes.pricing}>{t("ctaPricing")}</Link>
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            {t("heroNote", { count: PLAN_FEATURES.free.members })}
          </p>
        </div>
        <div className="px-6 pb-20">
          <ProductPreview />
        </div>
      </section>

      <section aria-labelledby="features" className="border-t bg-muted/30 py-20">
        <div className="mx-auto grid max-w-5xl gap-10 px-6">
          <div className="grid max-w-2xl gap-3">
            <h2 id="features" className="text-3xl font-bold tracking-tight text-balance">
              {t("featuresTitle")}
            </h2>
            <p className="text-muted-foreground">{t("featuresIntro")}</p>
          </div>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {features.map(({ icon: Icon, title, body }) => (
              <li key={title} className="rounded-2xl border bg-card p-6">
                <span className="mb-4 inline-flex size-9 items-center justify-center rounded-lg bg-primary/10">
                  <Icon aria-hidden className="size-5 text-primary" />
                </span>
                <h3 className="mb-1 font-semibold">{title}</h3>
                <p className="text-sm text-muted-foreground">{body}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section aria-labelledby="ai" className="py-20">
        <div className="mx-auto grid max-w-5xl items-center gap-10 px-6 md:grid-cols-2">
          <div className="grid gap-4">
            <h2 id="ai" className="text-3xl font-bold tracking-tight text-balance">
              {t("aiTitle")}
            </h2>
            <p className="text-muted-foreground">{t("aiBody")}</p>
            <ul className="grid gap-2 text-sm">
              {[t("aiPoint1"), t("aiPoint2"), t("aiPoint3")].map((point) => (
                <li key={point} className="flex gap-2">
                  <SparklesIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
                  {point}
                </li>
              ))}
            </ul>
          </div>
          <div
            aria-hidden
            className="grid gap-3 rounded-2xl border bg-card p-5 text-sm shadow-xl shadow-primary/5"
          >
            <p className="justify-self-end rounded-2xl rounded-br-sm bg-primary px-4 py-2 text-primary-foreground">
              {t("aiExampleQuestion")}
            </p>
            <div className="grid gap-2 rounded-2xl rounded-bl-sm bg-muted px-4 py-3">
              <p>
                {t("aiExampleAnswer")} <span className="font-medium text-primary">[1]</span>.
              </p>
              <p className="text-xs text-muted-foreground">[1] {t("aiExampleSource")}</p>
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="privacy" className="border-t bg-muted/30 py-20">
        <div className="mx-auto grid max-w-5xl gap-10 px-6">
          <h2 id="privacy" className="max-w-2xl text-3xl font-bold tracking-tight text-balance">
            {t("privacyTitle")}
          </h2>
          <ul className="grid gap-6 sm:grid-cols-3">
            {privacy.map(({ icon: Icon, title, body }) => (
              <li key={title} className="grid content-start gap-2">
                <Icon aria-hidden className="size-5 text-primary" />
                <h3 className="font-semibold">{title}</h3>
                <p className="text-sm text-muted-foreground">{body}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section aria-labelledby="pricing" className="py-20">
        <div className="mx-auto grid max-w-4xl gap-10 px-6">
          <div className="grid gap-3 text-center">
            <h2 id="pricing" className="text-3xl font-bold tracking-tight">
              {t("pricingTitle")}
            </h2>
            <p className="text-muted-foreground">{t("pricingIntro")}</p>
          </div>
          <PlanCards />
        </div>
      </section>

      <section aria-labelledby="faq" className="border-t py-20">
        <div className="mx-auto grid max-w-3xl gap-8 px-6">
          <h2 id="faq" className="text-3xl font-bold tracking-tight">
            {t("faqTitle")}
          </h2>
          <Faq items={faq} />
        </div>
      </section>

      <section aria-labelledby="final-cta" className="px-6 pb-24">
        <div className="mx-auto grid max-w-5xl justify-items-center gap-4 rounded-3xl bg-primary px-6 py-14 text-center text-primary-foreground">
          <h2 id="final-cta" className="text-3xl font-bold tracking-tight text-balance">
            {t("finalTitle")}
          </h2>
          <p className="opacity-90">{t("finalBody")}</p>
          <Button asChild size="lg" variant="secondary">
            <Link href={routes.signUp}>{t("ctaSignUp")}</Link>
          </Button>
        </div>
      </section>
    </>
  );
}
