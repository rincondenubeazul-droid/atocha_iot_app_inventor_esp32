"use server";

import { displayNameSchema } from "@repo/shared";
import { refresh } from "next/cache";
import { z } from "zod";
import { type ActionState, fieldErrorsFrom, formString } from "@/lib/action-state";
import { getSessionUser } from "@/lib/auth";
import { env } from "@/lib/env";
import { rateLimit } from "@/lib/ratelimit";
import { routes } from "@/lib/routes";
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
