import { ALLOWED_UPLOAD_MIME_TYPES } from "@repo/editor-schema";
import { uuidSchema } from "@repo/shared";
import { z } from "zod";

export const createUploadSchema = z.object({
  pageId: uuidSchema,
  fileName: z.string().max(255),
  mimeType: z.enum(ALLOWED_UPLOAD_MIME_TYPES),
  size: z.number().int().positive(),
});

export const completeUploadSchema = z.object({ fileId: uuidSchema });
