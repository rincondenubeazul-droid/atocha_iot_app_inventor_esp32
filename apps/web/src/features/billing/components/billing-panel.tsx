import { PRO_PRICE_EUR } from "@repo/shared";
import { getFormatter, getTranslations } from "next-intl/server";
import type { BillingStatus } from "../queries";
import { WebOnly } from "@/features/pwa/components/web-only";
import { AwaitPlanChange, BillingButton } from "./billing-buttons";

type Props = {
  workspaceId: string;
  status: BillingStatus | null;
  enabled: boolean;
  /** The user came back from a successful Checkout (`?pago=ok`). */
  justPaid: boolean;
};

const PAYING = new Set(["active", "trialing", "past_due", "unpaid", "paused", "incomplete"]);

/** Plan and billing for owners and admins. Stripe is the source of truth; this mirrors it. */
/**
 * Inside the Android app the buy and manage buttons are replaced by a note (`WebOnly`):
 * Google Play does not allow selling the subscription with another payment system.
 */
export async function BillingPanel({ workspaceId, status, enabled, justPaid }: Props) {
  const t = await getTranslations("billing");
  const format = await getFormatter();
  if (!status) return <p className="text-sm text-muted-foreground">{t("onlyAdmins")}</p>;

  const subscription =
    status.subscription && PAYING.has(status.subscription.status) ? status.subscription : null;
  const date = (iso: string | null) =>
    iso ? format.dateTime(new Date(iso), { dateStyle: "long" }) : "";
  const euros = (value: number) =>
    format.number(value, { style: "currency", currency: "EUR", maximumFractionDigits: 2 });

  if (subscription) {
    const pastDue = subscription.status === "past_due" || subscription.status === "unpaid";
    return (
      <div className="grid gap-4 rounded-lg border p-4">
        <div className="grid gap-1">
          <p className="font-medium">{t("proActive")}</p>
          <p className="text-sm text-muted-foreground">
            {t("seats", { count: subscription.quantity })}
            {" · "}
            {subscription.cancel_at_period_end
              ? t("endsOn", { date: date(subscription.current_period_end) })
              : subscription.status === "trialing"
                ? t("trialEndsOn", { date: date(subscription.trial_end) })
                : t("renewsOn", { date: date(subscription.current_period_end) })}
          </p>
        </div>
        {pastDue ? (
          <p role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
            {t("pastDue")}
          </p>
        ) : null}
        {subscription.status === "incomplete" ? (
          <p className="text-sm text-muted-foreground">{t("incomplete")}</p>
        ) : null}
        <WebOnly inApp={<p className="text-xs text-muted-foreground">{t("inApp")}</p>}>
          <div className="flex flex-wrap items-center gap-3">
            {enabled ? (
              <BillingButton workspaceId={workspaceId} kind="portal" label={t("manage")} />
            ) : null}
            <p className="text-xs text-muted-foreground">{t("manageHint")}</p>
          </div>
        </WebOnly>
      </div>
    );
  }

  const seats = Math.max(status.members, 1);
  return (
    <div className="grid gap-4 rounded-lg border p-4">
      <AwaitPlanChange active={justPaid && status.plan === "free"} />
      {justPaid ? (
        <p role="status" className="rounded-md bg-muted p-3 text-sm">
          {t("processing")}
        </p>
      ) : null}
      <div className="grid gap-1">
        <h3 className="font-medium">{t("proTitle")}</h3>
        <p className="text-sm text-muted-foreground">{t("proPitch")}</p>
      </div>
      <ul className="grid list-disc gap-1 pl-5 text-sm">
        <li>{t("featurePages")}</li>
        <li>{t("featureGuests")}</li>
        <li>{t("featureAi")}</li>
        <li>{t("featureFiles")}</li>
      </ul>
      {enabled ? (
        <WebOnly inApp={<p className="text-sm text-muted-foreground">{t("inApp")}</p>}>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-2 rounded-md border p-3">
              <p className="text-sm">
                <span className="font-medium">{t("monthly")}</span>
                <br />
                {t("perSeatMonth", { price: euros(PRO_PRICE_EUR.month) })}
              </p>
              <p className="text-xs text-muted-foreground">
                {t("estimateMonth", { count: seats, total: euros(PRO_PRICE_EUR.month * seats) })}
              </p>
              <BillingButton
                workspaceId={workspaceId}
                kind="checkout"
                interval="month"
                label={t("payMonthly")}
              />
            </div>
            <div className="grid gap-2 rounded-md border p-3">
              <p className="text-sm">
                <span className="font-medium">{t("yearly")}</span>
                <br />
                {t("perSeatYear", {
                  price: euros(PRO_PRICE_EUR.year / 12),
                  yearly: euros(PRO_PRICE_EUR.year),
                })}
              </p>
              <p className="text-xs text-muted-foreground">
                {t("estimateYear", { count: seats, total: euros(PRO_PRICE_EUR.year * seats) })}
              </p>
              <BillingButton
                workspaceId={workspaceId}
                kind="checkout"
                interval="year"
                label={t("payYearly")}
                recommended
              />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">{t("finePrint")}</p>
        </WebOnly>
      ) : (
        <p className="text-sm text-muted-foreground">{t("notConfigured")}</p>
      )}
    </div>
  );
}
