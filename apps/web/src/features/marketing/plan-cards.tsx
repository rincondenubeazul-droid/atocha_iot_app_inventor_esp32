import { PLAN_FEATURES, PRO_PRICE_EUR } from "@repo/shared";
import { CheckIcon } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { routes } from "@/lib/routes";
import { cn } from "@/lib/utils";

/** Free and Pro side by side; used on the landing and the pricing page. */
export function PlanCards({ headingLevel = 3 }: { headingLevel?: 2 | 3 }) {
  const t = useTranslations("pricing");
  const format = useFormatter();
  const euros = (value: number) =>
    format.number(value, { style: "currency", currency: "EUR", maximumFractionDigits: 2 });
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const free = PLAN_FEATURES.free;
  const pro = PLAN_FEATURES.pro;

  const plans = [
    {
      id: "free",
      name: t("free"),
      tagline: t("freeTagline"),
      price: t("freePrice"),
      period: t("forever"),
      note: null,
      cta: t("ctaFree"),
      highlight: false,
      items: [
        t("pages", { count: free.pages }),
        t("members", { count: free.members }),
        t("guests", { count: free.guests }),
        t("aiCredits", { count: free.aiCredits }),
        t("fileSize", { count: free.fileMb }),
      ],
    },
    {
      id: "pro",
      name: t("pro"),
      tagline: t("proTagline"),
      price: euros(PRO_PRICE_EUR.month),
      period: t("perMember"),
      note: t("yearlyNote", {
        price: euros(PRO_PRICE_EUR.year / 12),
        yearly: euros(PRO_PRICE_EUR.year),
      }),
      cta: t("ctaPro"),
      highlight: true,
      items: [
        t("unlimitedPages"),
        t("unlimitedMembers"),
        t("guests", { count: pro.guests }),
        t("aiCredits", { count: pro.aiCredits }),
        t("fileSize", { count: pro.fileMb }),
      ],
    },
  ];

  return (
    <div className="grid gap-6 md:grid-cols-2">
      {plans.map((plan) => (
        <section
          key={plan.id}
          aria-labelledby={`plan-${plan.id}`}
          className={cn(
            "relative grid content-start gap-5 rounded-2xl border bg-card p-6 sm:p-8",
            plan.highlight && "border-primary shadow-lg shadow-primary/10",
          )}
        >
          <div className="grid gap-1">
            <div className="flex items-center gap-2">
              <Heading id={`plan-${plan.id}`} className="text-xl font-semibold">
                {plan.name}
              </Heading>
              {plan.highlight ? (
                <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                  {t("popular")}
                </span>
              ) : null}
            </div>
            <p className="text-sm text-muted-foreground">{plan.tagline}</p>
          </div>
          <p className="grid gap-1">
            <span>
              <span className="text-4xl font-bold tracking-tight">{plan.price}</span>{" "}
              <span className="text-sm text-muted-foreground">{plan.period}</span>
            </span>
            {plan.note ? <span className="text-xs text-muted-foreground">{plan.note}</span> : null}
          </p>
          <ul className="grid gap-2 text-sm">
            {plan.items.map((item) => (
              <li key={item} className="flex gap-2">
                <CheckIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
                {item}
              </li>
            ))}
          </ul>
          <Button asChild variant={plan.highlight ? "default" : "outline"} size="lg">
            <Link href={routes.signUp}>{plan.cta}</Link>
          </Button>
        </section>
      ))}
    </div>
  );
}
