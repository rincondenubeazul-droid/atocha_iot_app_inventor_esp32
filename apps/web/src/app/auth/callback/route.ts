import { type NextRequest, NextResponse } from "next/server";
import { resolveNextPath } from "@/lib/redirect";
import { routes } from "@/lib/routes";
import { createClient } from "@/lib/supabase/server";

/** OAuth (PKCE) return URL: exchanges the code for a session stored in cookies. */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(
        new URL(resolveNextPath(searchParams.get("next"), origin), origin),
      );
    }
    console.error("[auth] oauth callback", error.code);
  }
  return NextResponse.redirect(new URL(`${routes.signIn}?error=oauth`, origin));
}
