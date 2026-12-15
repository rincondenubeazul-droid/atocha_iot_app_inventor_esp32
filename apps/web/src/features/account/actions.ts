"use server";

import { displayNameSchema, toBusinessErrorKey } from "@repo/shared";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { type ActionState, fieldErrorsFrom, formString } from "@/lib/action-state";
import { getSessionUser } from "@/lib/auth";
import { env } from "@/lib/env";
import { rateLimit } from "@/lib/ratelimit";
import { routes } from "@/lib/routes";
import { FILES_BUCKET } from "@/features/files/constants";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const profileSchema = z.object({ displayName: displayNameSchema });

export async function updateProfileAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const raw = { displayName: formString(formData, "displayName") };
  const parsed = profileSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      status: "error",
      message: "errors.validation",
      fieldErrors: fieldErrorsFrom(parsed.error),
      values: raw,
    };
  }
  const user = await getSessionUser();
  if (!user) return { status: "error", message: "errors.not_authenticated", values: raw };
  if (!(await rateLimit("mutation", `user:${user.id}`)))
    return { status: "error", message: "errors.rate_limited", values: raw };

  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({ display_name: parsed.data.displayName })
    .eq("id", user.id);
  if (error) {
    console.error("[account] update profile", error.code);
    return { status: "error", message: "errors.unexpected", values: raw };
  }
  refresh();
  return { status: "success", message: "account.saved" };
}

/** Sends a password reset link to the signed-in user's own email. */
export async function sendPasswordEmailAction(_prev: ActionState): Promise<ActionState> {
  const user = await getSessionUser();
  if (!user?.email) return { status: "error", message: "errors.not_authenticated" };
  if (!(await rateLimit("passwordEmail", `user:${user.id}`)))
    return { status: "error", message: "errors.rate_limited" };

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(user.email, {
    redirectTo: new URL(routes.resetPassword, env.NEXT_PUBLIC_SITE_URL).toString(),
  });
  if (error) {
    return {
      status: "error",
      message: error.status === 429 ? "errors.rate_limited" : "errors.unexpected",
    };
  }
  return { status: "success", message: "account.passwordEmailSent" };
}

const deleteAccountSchema = z.object({ confirmation: z.string().trim().min(1).max(320) });

/**
 * Deletes the signed-in account (RGPD art. 17). The database checks the
 * confirmation and the owned workspaces, deletes everything in one transaction
 * and returns the Storage objects to remove, which are removed here.
 */
export async function deleteAccountAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = deleteAccountSchema.safeParse({
    confirmation: formString(formData, "confirmation"),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "errors.confirmation_mismatch",
      fieldErrors: { confirmation: "errors.confirmation_mismatch" },
    };
  }
  const user = await getSessionUser();
  if (!user) return { status: "error", message: "errors.not_authenticated" };
  if (!(await rateLimit("deleteAccount", `user:${user.id}`)))
    return { status: "error", message: "errors.rate_limited" };

  const supabase = await createClient();
  const { data: paths, error } = await supabase.rpc("delete_my_account", {
    p_confirmation: parsed.data.confirmation,
  });
  if (error) {
    const message = `errors.${toBusinessErrorKey(error)}` as const;
    return message === "errors.confirmation_mismatch"
      ? { status: "error", message, fieldErrors: { confirmation: message } }
      : { status: "error", message };
  }

  // Objects that fail to go now are removed by the scheduled storage cleanup.
  const bucket = createAdminClient().storage.from(FILES_BUCKET);
  for (let i = 0; i < (paths ?? []).length; i += 100) {
    const { error: removeError } = await bucket.remove(paths!.slice(i, i + 100));
    if (removeError) console.error("[account] storage cleanup", removeError.message);
  }
  await supabase.auth.signOut({ scope: "local" });
  redirect(routes.accountDeleted);
}
