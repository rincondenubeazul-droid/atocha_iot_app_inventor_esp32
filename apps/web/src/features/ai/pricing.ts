/**
 * AI credits: 1 credit = 0.001 USD of real API cost (PLAN.md §2.3). The server
 * reserves an estimate before calling the model and settles with the real usage.
 */

/** USD per million tokens. Cache writes cost 1.25× the input price. */
type Price = { input: number; output: number; cacheRead: number };

const PRICES: Record<string, Price> = {
  "claude-fable-5-2": { input: 8, output: 40, cacheRead: 0.2 },
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2 },
  "claude-opus-5": { input: 5, output: 25, cacheRead: 0.5 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1 },
  "claude-sonnet-5": { input: 2, output: 10, cacheRead: 0.2 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01 },
};

/** Unknown models are charged like the most expensive one we use, never less. */
const FALLBACK_PRICE = PRICES["claude-fable-5-2"]!;

export function priceOf(model: string): Price {
  return PRICES[model] ?? FALLBACK_PRICE;
}

export type TokenUsage = {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
};

export const CREDIT_USD = 0.001;

/** Real cost of a call in credits (rounded up; at least 1 for any call that ran). */
export function creditsFor(model: string, usage: TokenUsage): number {
  const price = priceOf(model);
  const usd =
    (usage.inputTokens * price.input +
      usage.cacheWriteTokens * price.input * 1.25 +
      usage.cacheReadTokens * price.cacheRead +
      usage.outputTokens * price.output) /
    1_000_000;
  const tokens =
    usage.inputTokens + usage.outputTokens + usage.cacheReadTokens + usage.cacheWriteTokens;
  if (tokens === 0) return 0;
  return Math.max(1, Math.ceil(usd / CREDIT_USD - 1e-9));
}

/** Rough token count of a text (about 3 characters per token in Spanish, rounded up). */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 3);
}

/**
 * Credits to reserve before a call: the whole prompt plus the maximum output
 * (thinking counts as output), so the real cost never exceeds the reservation.
 */
export function reservationFor(model: string, promptChars: number, maxTokens: number): number {
  return creditsFor(model, {
    inputTokens: Math.ceil(promptChars / 3) + 200,
    outputTokens: maxTokens,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
  });
}
