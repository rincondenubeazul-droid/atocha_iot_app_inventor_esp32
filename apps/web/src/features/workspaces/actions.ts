"use server";

import {
  createWorkspaceSchema,
  deleteWorkspaceSchema,
  invitationTokenSchema,
  inviteMemberSchema,
  memberActionSchema,
  setMemberRoleSchema,
  toBusinessErrorKey,
  updateWorkspaceSchema,
  uuidSchema,
} from "@repo/shared";
import { generateKeyBetween } from "fractional-indexing";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { routing } from "@/i18n/routing";
import {
  type ActionMessageKey,
  type ActionResult,
  type ActionState,
  fieldErrorsFrom,
  formString,
} from "@/lib/action-state";
import { getSessionUser } from "@/lib/auth";
import { emailLayout, sendEmail } from "@/lib/email";
import { env } from "@/lib/env";
import { rateLimit } from "@/lib/ratelimit";
import { routes } from "@/lib/routes";
import { createClient } from "@/lib/supabase/server";
import { syncSeats } from "@/features/billing/stripe-sync";
import { getMyProfile } from "./queries";

type DbError = { code?: string | null; message?: string | null };
const dbError = (error: DbError): ActionMessageKey => `errors.${toBusinessErrorKey(error)}`;
const fail = <T = undefined>(error: ActionMessageKey): ActionResult<T> => ({ ok: false, error });

/** Session + per-user rate limit shared by every mutation below. */
async function authorize(
  policy: "mutation" | "invite" = "mutation",
): Promise<{ ok: true; userId: string } | { ok: false; error: ActionMessageKey }> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "errors.not_authenticated" };
  if (!(await rateLimit(policy, `user:${user.id}`)))
    return { ok: false, error: "errors.rate_limited" };
  return { ok: true, userId: user.id };
}

// ---------------------------------------------------------------------------
// Creation (onboarding and "new workspace")
// ---------------------------------------------------------------------------

export async function createWorkspaceAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const raw = { name: formString(formData, "name") };
  const parsed = createWorkspaceSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      status: "error",
      message: "errors.validation",
      fieldErrors: fieldErrorsFrom(parsed.error),
      values: raw,
    };
  }
  const auth = await authorize();
  if (!auth.ok) return { status: "error", message: auth.error, values: raw };

  const supabase = await createClient();
  const { data: workspaceId, error } = await supabase.rpc("create_workspace", {
    p_name: parsed.data.name,
  });
  if (error || !workspaceId) return { status: "error", message: dbError(error ?? {}), values: raw };

  const { data: workspace } = await supabase
    .from("workspaces")
    .select("slug")
    .eq("id", workspaceId)
    .single();
  const slug = workspace?.slug;
  if (!slug) return { status: "error", message: "errors.unexpected", values: raw };

  // A first page so the new workspace is not empty.
  const t = await getTranslations({ locale: routing.defaultLocale, namespace: "onboarding" });
  const { data: page } = await supabase
    .from("pages")
    .insert({
      workspace_id: workspaceId,
      title: t("welcomePageTitle"),
      position: generateKeyBetween(null, null),
    })
    .select("id")
    .single();

  redirect(page ? routes.page(slug, page.id) : routes.workspace(slug));
}

// ---------------------------------------------------------------------------
// Settings: general
// ---------------------------------------------------------------------------

export async function updateWorkspaceAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const raw = {
    workspaceId: formString(formData, "workspaceId"),
    name: formString(formData, "name"),
    slug: formString(formData, "slug"),
  };
  const values = { name: raw.name, slug: raw.slug };
  const parsed = updateWorkspaceSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      status: "error",
      message: "errors.validation",
      fieldErrors: fieldErrorsFrom(parsed.error),
      values,
    };
  }
  const auth = await authorize();
  if (!auth.ok) return { status: "error", message: auth.error, values };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("workspaces")
    .update({ name: parsed.data.name, slug: parsed.data.slug })
    .eq("id", parsed.data.workspaceId)
    .select("slug");
  if (error) {
    const message = dbError(error);
    return message === "errors.slug_taken"
      ? { status: "error", message, fieldErrors: { slug: "errors.slug_taken" }, values }
      : { status: "error", message, values };
  }
  // RLS filters the update silently when the user is not an owner/admin.
  if (data.length === 0) return { status: "error", message: "errors.forbidden", values };

  if (data[0]!.slug !== formString(formData, "currentSlug"))
    redirect(routes.settings(data[0]!.slug));
  refresh();
  return { status: "success", message: "settings.saved" };
}

// ---------------------------------------------------------------------------
// Settings: members and invitations
// ---------------------------------------------------------------------------

export type InviteResult = { email: string; emailed: boolean; link: string };

export async function inviteMemberAction(
  input: z.input<typeof inviteMemberSchema>,
): Promise<ActionResult<InviteResult>> {
  const parsed = inviteMemberSchema.safeParse(input);
  if (!parsed.success) return fail("errors.validation");
  const auth = await authorize("invite");
  if (!auth.ok) return fail(auth.error);

  const supabase = await createClient();
  const { workspaceId, email, role } = parsed.data;
  const { data: token, error } = await supabase.rpc("create_invitation", {
    p_workspace_id: workspaceId,
    p_email: email,
    p_role: role,
  });
  if (error || !token) return fail(dbError(error ?? {}));

  const link = new URL(routes.invitation(token), env.NEXT_PUBLIC_SITE_URL).toString();
  const [{ data: workspace }, profile, t] = await Promise.all([
    supabase.from("workspaces").select("name").eq("id", workspaceId).single(),
    getMyProfile(),
    getTranslations({ locale: routing.defaultLocale, namespace: "invitation" }),
  ]);
  const inviter = profile?.displayName || profile?.email || t("someone");
  const workspaceName = workspace?.name ?? "";
  const body = t("emailBody", { inviter, workspace: workspaceName });
  const result = await sendEmail({
    to: email,
    subject: t("emailSubject", { inviter, workspace: workspaceName }),
    html: emailLayout({
      heading: t("emailHeading", { workspace: workspaceName }),
      body,
      cta: { label: t("emailCta"), url: link },
      footer: t("emailFooter"),
    }),
    text: `${body}\n\n${t("emailCta")}: ${link}\n\n${t("emailFooter")}`,
    idempotencyKey: `invitation/${token.slice(0, 16)}`,
  });
  if (!result.sent && process.env.NODE_ENV !== "production") {
    console.info(`[email] Resend not configured. Invitation link for ${email}: ${link}`);
  }

  refresh();
  // The link is returned once so admins can also share it by other means.
  return { ok: true, data: { email, emailed: result.sent, link } };
}

export async function revokeInvitationAction(input: {
  workspaceId: string;
  invitationId: string;
}): Promise<ActionResult> {
  const parsed = z.object({ workspaceId: uuidSchema, invitationId: uuidSchema }).safeParse(input);
  if (!parsed.success) return fail("errors.validation");
  const auth = await authorize();
  if (!auth.ok) return fail(auth.error);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("workspace_invitations")
    .delete()
    .eq("id", parsed.data.invitationId)
    .eq("workspace_id", parsed.data.workspaceId)
    .select("id");
  if (error) return fail(dbError(error));
  if (data.length === 0) return fail("errors.forbidden");
  refresh();
  return { ok: true, data: undefined };
}

export async function setMemberRoleAction(
  input: z.input<typeof setMemberRoleSchema>,
): Promise<ActionResult> {
  const parsed = setMemberRoleSchema.safeParse(input);
  if (!parsed.success) return fail("errors.validation");
  const auth = await authorize();
  if (!auth.ok) return fail(auth.error);

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_member_role", {
    p_workspace_id: parsed.data.workspaceId,
    p_user_id: parsed.data.userId,
    p_role: parsed.data.role,
  });
  if (error) return fail(dbError(error));
  refresh();
  return { ok: true, data: undefined };
}

export async function removeMemberAction(
  input: z.input<typeof memberActionSchema>,
): Promise<ActionResult> {
  const parsed = memberActionSchema.safeParse(input);
  if (!parsed.success) return fail("errors.validation");
  const auth = await authorize();
  if (!auth.ok) return fail(auth.error);

  const supabase = await createClient();
  const { error } = await supabase.rpc("remove_member", {
    p_workspace_id: parsed.data.workspaceId,
    p_user_id: parsed.data.userId,
  });
  if (error) return fail(dbError(error));
  after(() => syncSeats(parsed.data.workspaceId));
  refresh();
  return { ok: true, data: undefined };
}

export async function transferOwnershipAction(
  input: z.input<typeof memberActionSchema>,
): Promise<ActionResult> {
  const parsed = memberActionSchema.safeParse(input);
  if (!parsed.success) return fail("errors.validation");
  const auth = await authorize();
  if (!auth.ok) return fail(auth.error);

  const supabase = await createClient();
  const { error } = await supabase.rpc("transfer_ownership", {
    p_workspace_id: parsed.data.workspaceId,
    p_new_owner_id: parsed.data.userId,
  });
  if (error) return fail(dbError(error));
  refresh();
  return { ok: true, data: undefined };
}

export async function leaveWorkspaceAction(input: { workspaceId: string }): Promise<ActionResult> {
  const parsed = z.object({ workspaceId: uuidSchema }).safeParse(input);
  if (!parsed.success) return fail("errors.validation");
  const auth = await authorize();
  if (!auth.ok) return fail(auth.error);

  const supabase = await createClient();
  const { error } = await supabase.rpc("leave_workspace", {
    p_workspace_id: parsed.data.workspaceId,
  });
  if (error) return fail(dbError(error));
  after(() => syncSeats(parsed.data.workspaceId));
  redirect(`${routes.workspaces}?aviso=salida`);
}

export async function deleteWorkspaceAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = deleteWorkspaceSchema.safeParse({
    workspaceId: formString(formData, "workspaceId"),
    confirmation: formString(formData, "confirmation"),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "errors.validation",
      fieldErrors: fieldErrorsFrom(parsed.error),
    };
  }
  const auth = await authorize();
  if (!auth.ok) return { status: "error", message: auth.error };

  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_workspace", {
    p_workspace_id: parsed.data.workspaceId,
    p_confirmation: parsed.data.confirmation,
  });
  if (error) {
    const message = dbError(error);
    return message === "errors.confirmation_mismatch"
      ? { status: "error", message, fieldErrors: { confirmation: message } }
      : { status: "error", message };
  }
  redirect(`${routes.workspaces}?aviso=eliminado`);
}

// ---------------------------------------------------------------------------
// Invitation acceptance
// ---------------------------------------------------------------------------

export async function acceptInvitationAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = invitationTokenSchema.safeParse(formString(formData, "token"));
  if (!parsed.success) return { status: "error", message: "errors.invitation_invalid" };
  const auth = await authorize();
  if (!auth.ok) return { status: "error", message: auth.error };

  const supabase = await createClient();
  const { data: workspaceId, error } = await supabase.rpc("accept_invitation", {
    p_token: parsed.data,
  });
  if (error || !workspaceId) return { status: "error", message: dbError(error ?? {}) };
  after(() => syncSeats(workspaceId));

  const { data: workspace } = await supabase
    .from("workspaces")
    .select("slug")
    .eq("id", workspaceId)
    .single();
  redirect(workspace ? routes.workspace(workspace.slug) : routes.workspaces);
}
