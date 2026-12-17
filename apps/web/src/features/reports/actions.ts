"use server";

import { toBusinessErrorKey } from "@repo/shared";
import { after } from "next/server";
import { getTranslations } from "next-intl/server";
import { reportSchema } from "@/features/reports/schemas";
import { routing } from "@/i18n/routing";
import type { ActionResult } from "@/lib/action-state";
import { getSessionUser } from "@/lib/auth";
import { emailLayout, sendEmail } from "@/lib/email";
import { APP_NAME } from "@/lib/env";
import { serverEnv } from "@/lib/env.server";
import { clientIp, rateLimit } from "@/lib/ratelimit";
import { createClient } from "@/lib/supabase/server";

/**
 * Reports a published page (anyone, no session needed) or an AI answer (members).
 * Google Play requires in-app reporting for generative AI and shared user content.
 * The database checks the link or the access; the team reads reports with the secret key.
 */
export async function reportContentAction(input: unknown): Promise<ActionResult> {
  const parsed = reportSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "errors.validation" };
  const report = parsed.data;

  const user = await getSessionUser();
  const limitKey = user ? `user:${user.id}` : `ip:${await clientIp()}`;
  if (!(await rateLimit("report", limitKey))) return { ok: false, error: "errors.rate_limited" };

  const supabase = await createClient();
  const { data: id, error } = await supabase.rpc("report_content", {
    p_kind: report.kind,
    p_reason: report.reason,
    p_details: report.details,
    p_token: report.kind === "published_page" ? report.token : undefined,
    p_page_id: report.pageId,
    p_workspace_id: report.kind === "ai_response" ? report.workspaceId : undefined,
    p_excerpt: report.kind === "ai_response" ? report.excerpt : undefined,
  });
  if (error || !id) return { ok: false, error: `errors.${toBusinessErrorKey(error ?? {})}` };

  const to = serverEnv.SUPPORT_EMAIL;
  if (to) {
    after(async () => {
      const t = await getTranslations({ locale: routing.defaultLocale, namespace: "report.email" });
      const kind = t(`kind.${report.kind}`);
      const body = t("body", { kind, reason: report.reason, id });
      await sendEmail({
        to,
        subject: t("subject", { appName: APP_NAME, kind }),
        text: `${body}\n\n${t("footer")}`,
        html: emailLayout({ heading: t("heading"), body, footer: t("footer") }),
        idempotencyKey: `report-${id}`,
      });
    });
  }
  return { ok: true, data: undefined };
}
