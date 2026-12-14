import "server-only";
import { LEGAL_VERSIONS } from "@repo/shared";
import { redirect } from "next/navigation";
import { cache } from "react";
import { routes } from "@/lib/routes";
import { createClient } from "@/lib/supabase/server";

export type SessionUser = { id: string; email: string };

/**
 * Verified identity for this request (JWT signature checked by getClaims).
 * Deduplicated per request with React cache().
 */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims?.sub) return null;
  return {
    id: data.claims.sub,
    email: typeof data.claims.email === "string" ? data.claims.email : "",
  };
});

/** Use in pages/layouts that need a session: redirects to sign-in otherwise. */
export async function requireUser(next: string = routes.workspaces): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect(`${routes.signIn}?next=${encodeURIComponent(next)}`);
  return user;
}

/** True when the user still has to accept the current terms/privacy versions. */
export const needsLegalAcceptance = cache(async (userId: string): Promise<boolean> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("legal_acceptances")
    .select("document, version")
    .eq("user_id", userId)
    .in("version", [LEGAL_VERSIONS.terms, LEGAL_VERSIONS.privacy]);
  const accepted = new Set((data ?? []).map((row) => `${row.document}:${row.version}`));
  return !(
    accepted.has(`terms:${LEGAL_VERSIONS.terms}`) &&
    accepted.has(`privacy:${LEGAL_VERSIONS.privacy}`)
  );
});

/** Session + legal acceptance gate for the signed-in app. */
export async function requireAppUser(next: string = routes.workspaces): Promise<SessionUser> {
  const user = await requireUser(next);
  if (await needsLegalAcceptance(user.id)) {
    redirect(`${routes.acceptLegal}?next=${encodeURIComponent(next)}`);
  }
  return user;
}
