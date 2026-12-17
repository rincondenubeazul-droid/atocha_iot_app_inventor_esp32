import { uuidSchema } from "@repo/shared";
import { z } from "zod";
import { shareTokenSchema } from "@/features/public-page/schemas";

/** Same list as the `content_reports.reason` check in the database. */
export const REPORT_REASONS = ["offensive", "harmful", "illegal", "spam", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

const common = {
  reason: z.enum(REPORT_REASONS),
  details: z
    .string()
    .trim()
    .max(2000)
    .optional()
    .transform((v) => v || undefined),
};

export const reportSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("published_page"),
    token: shareTokenSchema,
    pageId: uuidSchema.optional(),
    ...common,
  }),
  z.object({
    kind: z.literal("ai_response"),
    pageId: uuidSchema.optional(),
    workspaceId: uuidSchema.optional(),
    // The answer itself: kept with the report because it is stored nowhere else.
    excerpt: z.string().trim().min(1).max(8000),
    ...common,
  }),
]);

export type ReportInput = z.input<typeof reportSchema>;
/** What is being reported, without the reason and details the dialog asks for. */
export type ReportTarget =
  | Omit<Extract<ReportInput, { kind: "published_page" }>, "reason" | "details">
  | Omit<Extract<ReportInput, { kind: "ai_response" }>, "reason" | "details">;
