/**
 * Business error keys raised by the database (SQLSTATE P0001) or by server code.
 * The UI translates them with the `errors.<key>` messages.
 */
export const BUSINESS_ERROR_KEYS = [
  "plan_limit_pages",
  "plan_limit_members",
  "plan_limit_ai",
  "plan_limit_file_size",
  "invalid_workspace_name",
  "invalid_email",
  "invalid_role",
  "already_member",
  "invitation_invalid",
  "invitation_email_mismatch",
  "cannot_change_own_role",
  "insufficient_role",
  "member_not_found",
  "use_leave_workspace",
  "owner_cannot_leave",
  "already_owner",
  "confirmation_mismatch",
  "workspace_has_active_subscription",
  "account_owns_shared_workspaces",
  "page_not_found",
  "page_archived",
  "version_conflict",
  "invalid_content",
  "content_too_large",
  "file_type_not_allowed",
  "invalid_file",
  "upload_failed",
  "restore_parent_first",
  "invalid_property_config",
  "invalid_property_value",
  "invalid_property_type",
  "property_not_found",
  "invalid_view_config",
  "invalid_relation",
  "invalid_database",
  "invalid_parent",
  "invalid_query",
  "plan_limit_guests",
  "user_not_found",
  "cannot_share_with_self",
  "invalid_access",
  "invalid_share_link",
  "invalid_comment",
  "invalid_reaction",
  "comment_not_allowed",
  "collab_unavailable",
  "ai_not_configured",
  "ai_unavailable",
  "ai_refused",
  "billing_not_configured",
  "billing_unavailable",
  "billing_no_customer",
  "slug_taken",
  "forbidden",
  "not_authenticated",
  "rate_limited",
  "validation",
  "unexpected",
] as const;

export type BusinessErrorKey = (typeof BUSINESS_ERROR_KEYS)[number];

export function isBusinessErrorKey(value: unknown): value is BusinessErrorKey {
  return typeof value === "string" && (BUSINESS_ERROR_KEYS as readonly string[]).includes(value);
}

type PostgrestLikeError = { code?: string | null; message?: string | null } | null | undefined;

/**
 * Maps a Postgres/PostgREST error to a business error key. Unknown errors become
 * `unexpected` so internal details never reach the UI.
 */
export function toBusinessErrorKey(error: PostgrestLikeError): BusinessErrorKey {
  if (!error) return "unexpected";
  const { code, message } = error;
  if (code === "P0001" && isBusinessErrorKey(message)) return message;
  if (code === "22023" && isBusinessErrorKey(message)) return message;
  if (code === "23505") return "slug_taken";
  if (code === "42501") return message === "not authenticated" ? "not_authenticated" : "forbidden";
  return "unexpected";
}
