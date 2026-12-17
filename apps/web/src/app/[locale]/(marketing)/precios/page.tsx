import { PLAN_FEATURES } from "@repo/shared";
import type { Metadata } from "next";
import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import { Faq } from "@/features/marketing/faq";
import { JsonLd } from "@/features/marketing/json-ld";
import { marketingMetadata } from "@/features/marketing/metadata";
import { PlanCards } from "@/features/marketing/plan-cards";
import { routes } from "@/lib/routes";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pricing");
  return marketingMetadata({
    path: routes.pricing,
    title: t("metaTitle"),
    description: t("metaDescription"),
  });
}

export default function PricingPage() {
  const t = useTranslations("pricing");
  const m = useTranslations("marketing");
  const { free, pro } = PLAN_FEATURES;
  const limit = (value: number | null) => (value === null ? t("unlimited") : String(value));
  const rows = [
    [t("rowPages"), limit(free.pages), limit(pro.pages)],
    [t("rowMembers"), limit(free.members), limit(pro.members)],
    [t("rowGuests"), limit(free.guests), limit(pro.guests)],
    [t("rowAi"), limit(free.aiCredits), limit(pro.aiCredits)],
    [t("rowFiles"), t("mb", { count: free.fileMb }), t("mb", { count: pro.fileMb })],
    [t("rowRealtime"), t("included"), t("included")],
    [t("rowExport"), t("included"), t("included")],
  ];
  const faq = [
    { q: t("creditsTitle"), a: t("creditsBody") },
    { q: m("faq4Q"), a: m("faq4A") },
    { q: m("faq2Q"), a: m("faq2A") },
  ];

  return (
    <>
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
      <div className="mx-auto grid max-w-4xl gap-16 px-6 py-20">
        <div className="grid gap-3 text-center">
          <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">{t("title")}</h1>
          <p className="text-lg text-muted-foreground">{t("intro")}</p>
        </div>
        <div className="grid gap-4">
          <PlanCards headingLevel={2} />
          <p className="text-center text-sm text-muted-foreground">{t("common")}</p>
          <p className="text-center text-xs text-muted-foreground">{t("taxNote")}</p>
        </div>

        <section aria-labelledby="compare" className="grid gap-4">
          <h2 id="compare" className="text-2xl font-bold">
            {t("compareTitle")}
          </h2>
          <div className="overflow-x-auto rounded-2xl border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">
                    {t("feature")}
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    {t("free")}
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    {t("pro")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map(([label, freeValue, proValue]) => (
                  <tr key={label} className="border-t">
                    <th scope="row" className="px-4 py-3 text-left font-normal">
                      {label}
                    </th>
                    <td className="px-4 py-3">{freeValue}</td>
                    <td className="px-4 py-3">{proValue}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section aria-labelledby="pricing-faq" className="grid gap-6">
          <h2 id="pricing-faq" className="text-2xl font-bold">
            {m("faqTitle")}
          </h2>
          <Faq items={faq} />
        </section>
      </div>
    </>
  );
}
