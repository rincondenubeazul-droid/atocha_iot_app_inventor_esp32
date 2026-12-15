import { parseCover } from "@repo/editor-schema";
import { uuidSchema } from "@repo/shared";
import { z } from "zod";

export const saveContentSchema = z.object({
  pageId: uuidSchema,
  baseVersion: z.number().int().nonnegative(),
  // Validated and sanitized by `prepareContent` (packages/editor-schema).
  blocks: z.unknown(),
});

export const pageContentSchema = z.object({ pageId: uuidSchema });

/** A single emoji (possibly several code points: skin tones, ZWJ sequences, flags). */
const emojiSchema = z
  .string()
  .min(1)
  .max(32)
  .refine((value) => /^\p{Extended_Pictographic}|^\p{Regional_Indicator}/u.test(value), {
    error: "validation.icon",
  })
  .refine((value) => !/[\s<>]/.test(value), { error: "validation.icon" });

export const setPageIconSchema = z.object({ pageId: uuidSchema, icon: emojiSchema.nullable() });

export const setPageCoverSchema = z.object({
  pageId: uuidSchema,
  cover: z
    .string()
    .refine((value) => parseCover(value) !== null, { error: "validation.cover" })
    .nullable(),
});
