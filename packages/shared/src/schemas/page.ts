import { z } from "zod";
import { PAGE_TITLE_MAX } from "../constants";
import { uuidSchema } from "./workspace";

export const pageTitleSchema = z.string().max(PAGE_TITLE_MAX, { error: "validation.titleTooLong" });

/** Fractional index key (base62, as produced by `fractional-indexing`). */
export const positionSchema = z
  .string()
  .regex(/^[0-9A-Za-z]{1,128}$/, { error: "validation.position" });

/** Where a page lives: the workspace section, the user's private section, or under a parent. */
export const pageLocationSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("root"), section: z.enum(["workspace", "private"]) }),
  z.object({ kind: z.literal("child"), parentId: uuidSchema }),
]);

export const createPageSchema = z.object({
  workspaceId: uuidSchema,
  location: pageLocationSchema,
  title: pageTitleSchema.optional(),
});

export const renamePageSchema = z.object({ pageId: uuidSchema, title: pageTitleSchema });

export const movePageSchema = z.object({
  pageId: uuidSchema,
  location: pageLocationSchema,
  /** Sibling ids around the drop position (null = start/end). */
  beforeId: uuidSchema.nullable(),
  afterId: uuidSchema.nullable(),
});

export const pageIdSchema = z.object({ pageId: uuidSchema });

export const searchPagesSchema = z.object({
  workspaceId: uuidSchema,
  query: z.string().max(200),
});
