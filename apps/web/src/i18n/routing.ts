import { defineRouting } from "next-intl/routing";

export const routing = defineRouting({
  // Spanish first. Adding a locale = add it here + messages/<locale>.json.
  locales: ["es"],
  defaultLocale: "es",
  // The default locale has no prefix (/entrar); other locales would (/en/entrar).
  localePrefix: "as-needed",
  // With a single locale there is nothing to remember: no NEXT_LOCALE cookie.
  // Revisit (and update the cookie policy) when a second locale is added.
  localeCookie: false,
});

export type Locale = (typeof routing.locales)[number];
