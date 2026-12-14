import { z } from "zod";

export const CONSENT_STORAGE_KEY = "consent.v1";
/** Bump to ask everyone again (e.g. when a new non-essential category is added). */
export const CONSENT_VERSION = 1;

export const consentSchema = z.object({
  version: z.literal(CONSENT_VERSION),
  analytics: z.boolean(),
  decidedAt: z.string(),
});

export type Consent = z.infer<typeof consentSchema>;

export function readConsent(storage: Pick<Storage, "getItem">): Consent | null {
  try {
    const raw = storage.getItem(CONSENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = consentSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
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
