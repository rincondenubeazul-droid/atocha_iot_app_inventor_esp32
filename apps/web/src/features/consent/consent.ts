export const CONSENT_STORAGE_KEY = "consent.v1";
/** Bump to ask everyone again (e.g. when a new non-essential category is added). */
export const CONSENT_VERSION = 1;

export type Consent = { version: typeof CONSENT_VERSION; analytics: boolean; decidedAt: string };

/**
 * Hand-written instead of Zod: the banner is on every page and this is the only check the
 * landing needs, so it would pull the whole validation library into the first load.
 */
function isConsent(value: unknown): value is Consent {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    v.version === CONSENT_VERSION &&
    typeof v.analytics === "boolean" &&
    typeof v.decidedAt === "string"
  );
}

export function readConsent(storage: Pick<Storage, "getItem">): Consent | null {
  try {
    const raw = storage.getItem(CONSENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isConsent(parsed)) return null;
    return { version: parsed.version, analytics: parsed.analytics, decidedAt: parsed.decidedAt };
  } catch {
    return null;
  }
}

export function writeConsent(
  storage: Pick<Storage, "setItem">,
  analytics: boolean,
  now = new Date(),
): Consent {
  const consent: Consent = { version: CONSENT_VERSION, analytics, decidedAt: now.toISOString() };
  storage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(consent));
  return consent;
}

/**
 * Inline script for <head>: marks <html data-consent> before the first paint when a valid
 * decision is stored, so the server-rendered banner never flashes for returning visitors.
 */
export const CONSENT_DECIDED_SCRIPT = `try{var c=JSON.parse(localStorage.getItem(${JSON.stringify(
  CONSENT_STORAGE_KEY,
)}));if(c&&c.version===${CONSENT_VERSION}&&typeof c.analytics==="boolean")document.documentElement.dataset.consent=""}catch(e){}`;
