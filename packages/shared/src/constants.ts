/** Versions of the legal documents users accept. Bump when the texts change. */
export const LEGAL_VERSIONS = {
  terms: "2026-12",
  privacy: "2026-12",
} as const;

export const WORKSPACE_ROLES = ["owner", "admin", "member"] as const;
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];

/** Roles that can be granted by invitation or role change (ownership is transferred). */
export const ASSIGNABLE_ROLES = ["admin", "member"] as const;
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

export const PAGE_TITLE_MAX = 2000;
export const WORKSPACE_NAME_MAX = 100;
export const DISPLAY_NAME_MAX = 100;
export const PASSWORD_MIN = 10;
/** Days a page stays in the trash before it is purged. */
export const TRASH_RETENTION_DAYS = 30;

/**
 * Pro plan prices shown in the app (EUR per member, VAT excluded). The real
 * prices live in Stripe (`STRIPE_PRICE_PRO_*`): keep them in sync.
 */
export const PRO_PRICE_EUR = { month: 10, year: 96 } as const;
export type BillingInterval = keyof typeof PRO_PRICE_EUR;

/**
 * Plan limits for marketing pages and help texts. The database (`plan_limits`)
 * enforces them; keep these numbers in step with its seed.
 */
export const PLAN_FEATURES = {
  free: { pages: 300, members: 3, guests: 10, aiCredits: 300, fileMb: 5 },
  pro: { pages: null, members: null, guests: 100, aiCredits: 6000, fileMb: 100 },
} as const;
