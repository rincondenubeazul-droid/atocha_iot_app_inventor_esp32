import { safeNextPath } from "@repo/shared";
import { routes } from "@/lib/routes";

/**
 * Resolves a post-auth destination. Accepts a relative path or an absolute URL on
 * `origin` (Supabase passes `{{ .RedirectTo }}` as a full URL) and always returns a
 * same-site relative path, so it can never become an open redirect.
 */
export function resolveNextPath(
  value: unknown,
  origin: string,
  fallback: string = routes.workspaces,
): string {
  if (typeof value !== "string" || value === "") return fallback;
  let candidate = value;
  if (/^https?:\/\//i.test(value)) {
    try {
      const url = new URL(value);
      if (url.origin !== new URL(origin).origin) return fallback;
      candidate = `${url.pathname}${url.search}`;
    } catch {
      return fallback;
    }
  }
  const path = safeNextPath(candidate, fallback);
  return path === "/" ? fallback : path;
}
