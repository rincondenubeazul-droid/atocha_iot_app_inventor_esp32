import { emailSchema, uuidSchema } from "@repo/shared";
import { z } from "zod";

/** Access a guest or an invite link can grant (full access is for members only). */
export const guestAccessSchema = z.enum(["view", "comment", "edit"]);
export type GuestAccess = z.infer<typeof guestAccessSchema>;

export const pageRefSchema = z.object({ pageId: uuidSchema });

export const shareWithEmailSchema = z.object({
  pageId: uuidSchema,
  email: emailSchema,
  access: guestAccessSchema,
});

export const guestSchema = z.object({ pageId: uuidSchema, userId: uuidSchema });

export const setGuestAccessSchema = guestSchema.extend({ access: guestAccessSchema });

export const createInviteLinkSchema = z.object({ pageId: uuidSchema, access: guestAccessSchema });

export const setPublishedSchema = z.object({ pageId: uuidSchema, published: z.boolean() });

export const revokeLinkSchema = z.object({ pageId: uuidSchema, linkId: uuidSchema });

/** Shape returned by the `list_page_shares` RPC. */
export const pageSharesRowSchema = z.object({
  guests: z.array(
    z.object({
      user_id: uuidSchema,
      name: z.string().nullable(),
      email: z.string(),
      access: z.enum(["view", "comment", "edit", "full_access"]),
      via_link: z.boolean(),
    }),
  ),
  links: z.array(
    z.object({
      id: uuidSchema,
      token: z.string(),
      access: z.enum(["view", "comment", "edit", "full_access"]),
      allow_anonymous: z.boolean(),
    }),
  ),
});
