import "server-only";
import { serverEnv } from "@/lib/env.server";

export type EmailMessage = {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Resend deduplicates sends with the same key for 24 h. */
  idempotencyKey?: string;
};

export type EmailResult = { sent: true } | { sent: false; reason: "not_configured" | "failed" };

/**
 * Sends a transactional email through the Resend REST API (no SDK needed).
 * Without RESEND_API_KEY nothing is sent; callers decide how to surface that.
 */
export async function sendEmail(message: EmailMessage): Promise<EmailResult> {
  if (!serverEnv.RESEND_API_KEY) return { sent: false, reason: "not_configured" };

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${serverEnv.RESEND_API_KEY}`,
        "Content-Type": "application/json",
        ...(message.idempotencyKey ? { "Idempotency-Key": message.idempotencyKey } : {}),
      },
      body: JSON.stringify({
        from: serverEnv.EMAIL_FROM,
        to: [message.to],
        subject: message.subject,
        html: message.html,
        text: message.text,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      console.error("[email] resend responded", response.status);
      return { sent: false, reason: "failed" };
    }
    return { sent: true };
  } catch (error) {
    console.error("[email] resend request failed", error instanceof Error ? error.name : "unknown");
    return { sent: false, reason: "failed" };
  }
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** Minimal, brand-neutral layout shared by transactional emails. */
export function emailLayout({
  heading,
  body,
  cta,
  footer,
}: {
  heading: string;
  body: string;
  cta?: { label: string; url: string };
  footer: string;
}) {
  const button = cta
    ? `<p style="margin:24px 0;"><a href="${escapeHtml(cta.url)}" style="display:inline-block;background:#1f1f1f;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:600;">${escapeHtml(cta.label)}</a></p>
<p style="font-size:13px;line-height:1.5;color:#6b6b6b;word-break:break-all;">${escapeHtml(cta.url)}</p>`
    : "";
  return `<!doctype html>
<html lang="es"><body style="margin:0;padding:0;background:#f6f5f3;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#1f1f1f;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:12px;padding:32px;">
<tr><td>
<h1 style="font-size:20px;margin:0 0 16px;">${escapeHtml(heading)}</h1>
<p style="font-size:15px;line-height:1.6;margin:0;">${escapeHtml(body)}</p>
${button}
<p style="font-size:12px;line-height:1.5;color:#8a8a8a;margin-top:24px;">${escapeHtml(footer)}</p>
</td></tr></table></td></tr></table></body></html>`;
}
