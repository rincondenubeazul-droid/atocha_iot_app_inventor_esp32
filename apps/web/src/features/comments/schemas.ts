import { uuidSchema } from "@repo/shared";
import { z } from "zod";

/** Same limits as `private.is_valid_comment_body`: up to 50 paragraphs, 10 000 characters. */
export const COMMENT_MAX_CHARS = 10_000;
const MAX_PARAGRAPHS = 50;

export const REACTIONS = ["👍", "❤️", "🎉", "😄", "👀", "✅"] as const;
export const reactionSchema = z.enum(REACTIONS);

export const commentTextSchema = z
  .string()
  .trim()
  .min(1, { error: "validation.commentRequired" })
  .max(COMMENT_MAX_CHARS, { error: "validation.commentTooLong" })
  .refine((text) => text.split(/\r?\n/).length <= MAX_PARAGRAPHS, {
    error: "validation.commentTooLong",
  });

/** Stored body: one `{ text }` per line. */
export function toCommentBody(text: string): { text: string }[] {
  return text.split(/\r?\n/).map((line) => ({ text: line }));
}

export const createThreadSchema = z.object({ pageId: uuidSchema, text: commentTextSchema });
export const replySchema = z.object({
  pageId: uuidSchema,
  threadId: uuidSchema,
  text: commentTextSchema,
});
export const editCommentSchema = z.object({ commentId: uuidSchema, text: commentTextSchema });
export const commentRefSchema = z.object({ commentId: uuidSchema });
export const resolveThreadSchema = z.object({ threadId: uuidSchema, resolved: z.boolean() });
export const reactionToggleSchema = z.object({
  commentId: uuidSchema,
  emoji: reactionSchema,
  on: z.boolean(),
});

const commentSchema = z.object({
  id: uuidSchema,
  author_id: uuidSchema.nullable(),
  author_name: z.string().nullable(),
  mine: z.boolean(),
  body: z.array(z.object({ text: z.string() })),
  created_at: z.string(),
  edited: z.boolean(),
  reactions: z.array(z.object({ emoji: z.string(), count: z.number(), mine: z.boolean() })),
});

export const threadsSchema = z.array(
  z.object({
    id: uuidSchema,
    created_at: z.string(),
    resolved_at: z.string().nullable(),
    resolved_by: z.string().nullable(),
    comments: z.array(commentSchema),
  }),
);

export type CommentThread = z.infer<typeof threadsSchema>[number];
export type ThreadComment = CommentThread["comments"][number];
