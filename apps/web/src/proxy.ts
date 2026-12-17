import { createServerClient } from "@supabase/ssr";
import createIntlMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { routing } from "@/i18n/routing";
import { ANDROID_APP_PARAM, ANDROID_APP_VALUE } from "@/features/pwa/android-app";
import { GUEST_ONLY_PREFIXES, matchesPrefix, PROTECTED_PREFIXES, routes } from "@/lib/routes";

const handleI18nRouting = createIntlMiddleware(routing);

/** Removes a non-default locale prefix (/en/w → /w) to match route rules. */
function stripLocale(pathname: string): string {
  for (const locale of routing.locales) {
    if (pathname === `/${locale}`) return "/";
    if (pathname.startsWith(`/${locale}/`)) return pathname.slice(locale.length + 1);
  }
  return pathname;
}

export async function proxy(request: NextRequest) {
  const response = handleI18nRouting(request);

  // Refreshes the Supabase session and writes the new cookies to the response.
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          for (const { name, value, options } of cookiesToSet) {
            request.cookies.set(name, value);
            response.cookies.set(name, value, options);
          }
          for (const [key, value] of Object.entries(headers ?? {})) {
            response.headers.set(key, value);
          }
        },
      },
    },
  );
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims?.sub);

  // Optimistic redirects only; pages and actions verify the session again.
  const pathname = stripLocale(request.nextUrl.pathname);
  if (!signedIn && matchesPrefix(pathname, PROTECTED_PREFIXES)) {
    const url = request.nextUrl.clone();
    url.pathname = routes.signIn;
    url.search = "";
    url.searchParams.set("next", `${pathname}${request.nextUrl.search}`);
    // The Android app is detected on the first page it loads (see `features/pwa`).
    if (request.nextUrl.searchParams.get(ANDROID_APP_PARAM) === ANDROID_APP_VALUE) {
      url.searchParams.set(ANDROID_APP_PARAM, ANDROID_APP_VALUE);
    }
    return copyCookies(response, NextResponse.redirect(url));
  }
  if (signedIn && matchesPrefix(pathname, GUEST_ONLY_PREFIXES)) {
    const url = request.nextUrl.clone();
    url.pathname = routes.workspaces;
    url.search = "";
    return copyCookies(response, NextResponse.redirect(url));
  }
  return response;
}

function copyCookies(from: NextResponse, to: NextResponse): NextResponse {
  for (const cookie of from.cookies.getAll()) {
    to.cookies.set(cookie);
  }
  return to;
}

export const config = {
  // Everything except API, auth route handlers, Next internals, Sentry tunnel and files.
  matcher: ["/((?!api|auth|_next|_vercel|monitoring|.*\\..*).*)"],
};
