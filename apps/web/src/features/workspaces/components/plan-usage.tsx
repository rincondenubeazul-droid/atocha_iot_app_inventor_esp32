import { getTranslations } from "next-intl/server";
import type { WorkspaceUsage } from "@/features/workspaces/queries";

/** Server-rendered plan usage. Limits are enforced in the database; this only reports them. */
export async function PlanUsage({ usage }: { usage: WorkspaceUsage }) {
  const t = await getTranslations("settings");
  const members = usage.members + usage.pending_invitations;
  return (
    <div className="grid gap-4">
      <p className="text-sm">
        {t("plan")}:{" "}
        <span className="font-medium">{usage.plan === "pro" ? t("planPro") : t("planFree")}</span>
      </p>
      <dl className="grid gap-4 sm:grid-cols-2">
        <UsageMeter
          label={t("members")}
          value={members}
          max={usage.max_members}
          text={
            usage.max_members === null
              ? t("usageMembersUnlimited", { count: usage.members })
              : t("usageMembers", { count: usage.members, limit: usage.max_members })
          }
          detail={
            usage.pending_invitations > 0
              ? t("pendingCount", { count: usage.pending_invitations })
              : undefined
          }
        />
        <UsageMeter
          label={t("pagesLabel")}
          value={usage.pages}
          max={usage.max_pages}
          text={
            usage.max_pages === null
              ? t("usagePagesUnlimited", { count: usage.pages })
              : t("usagePages", { count: usage.pages, limit: usage.max_pages })
          }
        />
        <UsageMeter
          label={t("aiCreditsLabel")}
          value={usage.ai_credits_used}
          max={usage.ai_credits_limit}
          text={t("usageAiCredits", {
            count: usage.ai_credits_used,
            limit: usage.ai_credits_limit,
          })}
          detail={t("aiCreditsDetail")}
        />
      </dl>
      {usage.plan === "free" ? (
        <p className="text-xs text-muted-foreground">{t("upgradeSoon")}</p>
      ) : null}
    </div>
  );
}

function UsageMeter({
  label,
  value,
  max,
  text,
  detail,
}: {
  label: string;
  value: number;
  max: number | null;
  text: string;
  detail?: string;
}) {
  const ratio = max ? Math.min(value / max, 1) : 0;
  return (
    <div className="grid gap-1.5 rounded-lg border p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="grid gap-1.5">
        <span className="text-sm font-medium">{text}</span>
        {max !== null ? (
          <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
            <div
              className={ratio >= 1 ? "h-full bg-destructive" : "h-full bg-primary"}
              style={{ width: `${Math.round(ratio * 100)}%` }}
            />
          </div>
        ) : null}
        {detail ? <span className="text-xs text-muted-foreground">{detail}</span> : null}
      </dd>
    </div>
  );
}
