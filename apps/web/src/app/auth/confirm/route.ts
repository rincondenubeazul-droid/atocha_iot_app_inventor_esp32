import type { EmailOtpType } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";
import { resolveNextPath } from "@/lib/redirect";
import { routes } from "@/lib/routes";
import { createClient } from "@/lib/supabase/server";

// Types this app sends links for (see supabase/templates).
const ALLOWED_TYPES = new Set<EmailOtpType>(["email", "recovery", "email_change"]);

/** Verifies the token_hash from an auth email and starts the session in cookies. */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;

  if (tokenHash && type && ALLOWED_TYPES.has(type) && tokenHash.length <= 256) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) {
      // A recovery link always ends on the reset form, whatever `next` says.
      const next =
        type === "recovery"
          ? routes.resetPassword
          : resolveNextPath(searchParams.get("next"), origin);
      return NextResponse.redirect(new URL(next, origin));
    }
  }
  return NextResponse.redirect(new URL(`${routes.signIn}?error=enlace`, origin));
}
