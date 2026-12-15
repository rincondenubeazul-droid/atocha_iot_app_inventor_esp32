import { execSync } from "node:child_process";
import path from "node:path";
import { expect } from "@playwright/test";

type Stack = { apiUrl: string; secretKey: string; mailpitUrl: string };
let stack: Stack | undefined;

/**
 * Local Supabase endpoints and keys for test setup. Taken from the environment
 * (CI exports them) or, locally, from `supabase status`.
 */
function supabaseStack(): Stack {
  if (stack) return stack;
  let values: Record<string, string | undefined> = {
    API_URL: process.env.SUPABASE_API_URL,
    SECRET_KEY: process.env.SUPABASE_SECRET_KEY,
    MAILPIT_URL: process.env.MAILPIT_URL,
  };
  if (!values.API_URL || !values.SECRET_KEY || !values.MAILPIT_URL) {
    const output = execSync("pnpm exec supabase status -o env", {
      cwd: path.resolve(__dirname, "../../../"),
      env: { ...process.env, SUPABASE_TELEMETRY_DISABLED: "1" },
      stdio: ["ignore", "pipe", "ignore"],
    }).toString();
    values = Object.fromEntries(
      output
        .split("\n")
        .map((line) => /^([A-Z_]+)="?(.*?)"?$/.exec(line.trim()))
        .filter((match): match is RegExpExecArray => match !== null)
        .map((match) => [match[1], match[2]]),
    );
  }
  const { API_URL, SECRET_KEY, MAILPIT_URL } = values;
  if (!API_URL || !SECRET_KEY || !MAILPIT_URL) {
    throw new Error("Supabase local no está en marcha: ejecuta `pnpm db:start`.");
  }
  stack = { apiUrl: API_URL, secretKey: SECRET_KEY, mailpitUrl: MAILPIT_URL };
  return stack;
}

export const PASSWORD = "Contrasena-e2e-2026!";

export function uniqueEmail(label: string): string {
  return `e2e-${label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.test`;
}

/** Creates a confirmed user through the Auth admin API (skips the email step). */
export async function createConfirmedUser(email: string, fullName: string): Promise<string> {
  const { apiUrl, secretKey } = supabaseStack();
  const response = await fetch(`${apiUrl}/auth/v1/admin/users`, {
    method: "POST",
    headers: { apikey: secretKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      email,
      password: PASSWORD,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    }),
  });
  expect(response.ok, `admin createUser: ${response.status}`).toBe(true);
  const user = (await response.json()) as { id: string };
  return user.id;
}

/** First link in the newest email sent to `to` whose URL contains `pathPart`. */
export async function linkFromEmail(to: string, pathPart: string): Promise<string> {
  const { mailpitUrl } = supabaseStack();
  let messageId: string | undefined;
  await expect
    .poll(
      async () => {
        const response = await fetch(
          `${mailpitUrl}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`,
        );
        const result = (await response.json()) as { messages: { ID: string }[] };
        messageId = result.messages[0]?.ID;
        return messageId;
      },
      { message: `email to ${to}`, timeout: 15_000 },
    )
    .toBeTruthy();
  const response = await fetch(`${mailpitUrl}/api/v1/message/${messageId}`);
  const message = (await response.json()) as { HTML: string };
  const href = [...message.HTML.matchAll(/href="([^"]+)"/g)]
    .map((match) => match[1].replaceAll("&amp;", "&"))
    .find((url) => url.includes(pathPart));
  expect(href, `link with ${pathPart} in email to ${to}`).toBeTruthy();
  return href!;
}

/** Id of a workspace by its slug (service role, PostgREST). */
export async function workspaceIdBySlug(workspaceSlug: string): Promise<string> {
  const { apiUrl, secretKey } = supabaseStack();
  const found = await fetch(
    `${apiUrl}/rest/v1/workspaces?slug=eq.${encodeURIComponent(workspaceSlug)}&select=id`,
    { headers: { apikey: secretKey } },
  );
  const [workspace] = (await found.json()) as { id: string }[];
  expect(workspace, "workspace by slug").toBeTruthy();
  return workspace!.id;
}

/** Uses up the month's AI credits of a workspace (service role, PostgREST). */
export async function exhaustAiCredits(workspaceSlug: string): Promise<void> {
  const { apiUrl, secretKey } = supabaseStack();
  const headers = { apikey: secretKey, "Content-Type": "application/json" };
  const workspace = { id: await workspaceIdBySlug(workspaceSlug) };
  const now = new Date();
  const periodStart = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}-01`;
  const response = await fetch(`${apiUrl}/rest/v1/usage_counters`, {
    method: "POST",
    headers: { ...headers, Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({
      workspace_id: workspace!.id,
      period_start: periodStart,
      metric: "ai_credits",
      value: 1_000_000,
    }),
  });
  expect(response.ok, `usage_counters upsert: ${response.status}`).toBe(true);
}
