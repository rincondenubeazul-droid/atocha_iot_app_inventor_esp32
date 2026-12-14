import { defineRouting } from 'next-intl/routing';

export const routing = defineRouting({
  // Spanish first. Adding a locale = add it here + messages/<locale>.json.
  locales: ['es'],
  defaultLocale: 'es',
  // The default locale has no prefix (/entrar); other locales would (/en/entrar).
  localePrefix: 'as-needed',
});

export type Locale = (typeof routing.locales)[number];
