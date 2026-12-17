import { uuidSchema } from "@repo/shared";
import { z } from "zod";

export const REWRITE_STYLES = ["improve", "fix", "shorter", "formal", "friendly"] as const;
export type RewriteStyle = (typeof REWRITE_STYLES)[number];

export const INLINE_MAX_CHARS = 20_000;

/** Body of POST /api/ai/inline. */
export const inlineRequestSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("summarize"),
    pageId: uuidSchema,
    text: z.string().trim().min(1).max(INLINE_MAX_CHARS),
  }),
  z.object({
    action: z.literal("rewrite"),
    pageId: uuidSchema,
    style: z.enum(REWRITE_STYLES),
    text: z.string().trim().min(1).max(INLINE_MAX_CHARS),
  }),
  z.object({
    action: z.literal("continue"),
    pageId: uuidSchema,
    // The text before the cursor; may be empty for a page with only a title.
    text: z.string().max(INLINE_MAX_CHARS),
    title: z.string().max(500),
  }),
]);
export type InlineRequest = z.infer<typeof inlineRequestSchema>;

export const CHAT_MAX_CHARS = 4000;

/** Body of POST /api/ai/chat. */
export const chatRequestSchema = z.object({
  workspaceId: uuidSchema,
  conversationId: uuidSchema.nullable(),
  message: z.string().trim().min(1).max(CHAT_MAX_CHARS),
});
export type ChatRequest = z.infer<typeof chatRequestSchema>;

/** A page the chat's answer may cite as [n]. */
export const chatSourceSchema = z.object({
  n: z.number().int().min(1),
  pageId: uuidSchema,
  title: z.string(),
  icon: z.string().nullable(),
});
export type ChatSource = z.infer<typeof chatSourceSchema>;

/**
 * Events of the AI responses, one JSON object per line (NDJSON):
 * `meta` (chat only) first, then `text` deltas, then `done` or `error`.
 */
export const aiEventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("meta"),
    conversationId: uuidSchema,
    sources: z.array(chatSourceSchema),
  }),
  z.object({ type: z.literal("text"), text: z.string() }),
  z.object({ type: z.literal("done"), credits: z.number().int().min(0) }),
  z.object({ type: z.literal("error"), error: z.string() }),
]);
export type AiEvent = z.infer<typeof aiEventSchema>;

/** `citations` column of an assistant message. */
export const storedCitationsSchema = z.array(chatSourceSchema).catch([]);
