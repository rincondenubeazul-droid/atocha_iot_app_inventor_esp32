import { exportStream } from "@/features/account/export";
import { getSessionUser } from "@/lib/auth";
import { env } from "@/lib/env";
import { rateLimit } from "@/lib/ratelimit";
import { createClient } from "@/lib/supabase/server";

// Large workspaces take a while to pack (the archive is streamed as it is built).
export const maxDuration = 300;

const noStore = { "Cache-Control": "no-store" };

/** RGPD export of everything the signed-in user can read, as a ZIP download. */
export async function GET() {
  const user = await getSessionUser();
  if (!user)
    return Response.json({ error: "errors.not_authenticated" }, { status: 401, headers: noStore });
  if (!(await rateLimit("export", `user:${user.id}`))) {
    return Response.json({ error: "errors.rate_limited" }, { status: 429, headers: noStore });
  }
  const supabase = await createClient();
  const slug = env.NEXT_PUBLIC_APP_NAME.toLowerCase()
    .normalize("NFD")
    .replace(/[^a-z0-9]+/g, "-");
  const filename = `${slug.replace(/^-|-$/g, "") || "export"}-${new Date().toISOString().slice(0, 10)}.zip`;
  return new Response(exportStream(supabase, user.id), {
    headers: {
      ...noStore,
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
