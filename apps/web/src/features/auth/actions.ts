"use server";

import {
  forgotPasswordSchema,
  LEGAL_VERSIONS,
  resetPasswordSchema,
  signInSchema,
  signUpSchema,
} from "@repo/shared";
import type { AuthError } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  type ActionMessageKey,
  type ActionState,
  fieldErrorsFrom,
  formString,
} from "@/lib/action-state";
import { getSessionUser } from "@/lib/auth";
import { env } from "@/lib/env";
import { clientIp, rateLimit } from "@/lib/ratelimit";
import { resolveNextPath } from "@/lib/redirect";
import { routes } from "@/lib/routes";
import { createClient } from "@/lib/supabase/server";

// Server Actions run without root params, so redirects use unprefixed paths
// (valid for the default locale; revisit when a second locale is added).

const site = () => env.NEXT_PUBLIC_SITE_URL;
const nextFrom = (formData: FormData) => resolveNextPath(formString(formData, "next"), site());

function authErrorKey(error: AuthError): ActionMessageKey {
  switch (error.code) {
    case "invalid_credentials":
      return "auth.invalidCredentials";
    case "email_not_confirmed":
      return "auth.emailNotConfirmed";
    case "weak_password":
      return "auth.weakPassword";
    case "same_password":
      return "auth.samePassword";
    case "over_request_rate_limit":
    case "over_email_send_rate_limit":
      return "errors.rate_limited";
    default:
      if (error.status === 429) return "errors.rate_limited";
      console.error("[auth]", error.code, error.status, error.message);
      return "errors.unexpected";
  }
}

const rateLimited = (values?: Record<string, string>): ActionState => ({
  status: "error",
  message: "errors.rate_limited",
  values,
});

export async function signInAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const raw = { email: formString(formData, "email"), password: formString(formData, "password") };
  const parsed = signInSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      status: "error",
      message: "errors.validation",
      fieldErrors: fieldErrorsFrom(parsed.error),
      values: { email: raw.email },
    };
  }
  const ip = await clientIp();
  if (
    !(await rateLimit("signIn", `ip:${ip}`)) ||
    !(await rateLimit("signIn", `email:${parsed.data.email}`))
  ) {
    return rateLimited({ email: raw.email });
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { status: "error", message: authErrorKey(error), values: { email: raw.email } };

  redirect(nextFrom(formData));
}

export async function signUpAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const raw = {
    fullName: formString(formData, "fullName"),
    email: formString(formData, "email"),
    password: formString(formData, "password"),
    acceptLegal: formData.get("acceptLegal") === "on",
  };
  const values = { fullName: raw.fullName, email: raw.email };
  const parsed = signUpSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      status: "error",
      message: "errors.validation",
      fieldErrors: fieldErrorsFrom(parsed.error),
      values,
    };
  }
  if (!(await rateLimit("signUp", `ip:${await clientIp()}`))) return rateLimited(values);

  const next = nextFrom(formData);
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      // Reaches the confirmation email as {{ .RedirectTo }} (must be in the redirect allowlist).
      emailRedirectTo: new URL(next, site()).toString(),
      data: {
        full_name: parsed.data.fullName,
        locale: "es",
        terms_version: LEGAL_VERSIONS.terms,
        privacy_version: LEGAL_VERSIONS.privacy,
      },
    },
  });
  if (error) return { status: "error", message: authErrorKey(error), values };

  // With email confirmation enabled there is no session yet. Existing accounts get the
  // same answer (Supabase hides them) so the form does not reveal who is registered.
  if (data.session) redirect(next);
  redirect(`${routes.checkEmail}?motivo=registro`);
}

export async function forgotPasswordAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const raw = { email: formString(formData, "email") };
  const parsed = forgotPasswordSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      status: "error",
      message: "errors.validation",
      fieldErrors: fieldErrorsFrom(parsed.error),
      values: raw,
    };
  }
  const ip = await clientIp();
  if (
    !(await rateLimit("passwordEmail", `ip:${ip}`)) ||
    !(await rateLimit("passwordEmail", `email:${parsed.data.email}`))
  ) {
    return rateLimited(raw);
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: new URL(routes.resetPassword, site()).toString(),
  });
  // Only rate limits are reported: any other answer could reveal whether the account exists.
  if (error && authErrorKey(error) === "errors.rate_limited") return rateLimited(raw);

  redirect(`${routes.checkEmail}?motivo=recuperacion`);
}

export async function resetPasswordAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = resetPasswordSchema.safeParse({
    password: formString(formData, "password"),
    confirmPassword: formString(formData, "confirmPassword"),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "errors.validation",
      fieldErrors: fieldErrorsFrom(parsed.error),
    };
  }
  const user = await getSessionUser();
  if (!user) return { status: "error", message: "auth.linkInvalid" };
  if (!(await rateLimit("mutation", `user:${user.id}`))) return rateLimited();

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { status: "error", message: authErrorKey(error) };

  redirect(`${routes.workspaces}?aviso=contrasena`);
}

export async function signInWithGoogleAction(formData: FormData): Promise<void> {
  if (!env.NEXT_PUBLIC_AUTH_GOOGLE_ENABLED) redirect(`${routes.signIn}?error=oauth`);
  if (!(await rateLimit("signIn", `ip:${await clientIp()}`)))
    redirect(`${routes.signIn}?error=limite`);

  const callback = new URL("/auth/callback", site());
  callback.searchParams.set("next", nextFrom(formData));
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: callback.toString() },
  });
  if (error || !data.url) {
    if (error) console.error("[auth] oauth start", error.code, error.message);
    redirect(`${routes.signIn}?error=oauth`);
  }
  // The PKCE verifier cookie set above travels with this redirect response.
  redirect(data.url);
}

/** Signs out; with a `next` field, sends the user to sign in again and continue there. */
export async function signOutAction(formData?: FormData): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
  const next = formData ? formString(formData, "next") : "";
  if (next) redirect(`${routes.signIn}?next=${encodeURIComponent(resolveNextPath(next, site()))}`);
  redirect(routes.home);
}

const acceptLegalSchema = z.object({
  accept: z.literal(true, { error: "validation.acceptLegal" }),
});

export async function acceptLegalAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = acceptLegalSchema.safeParse({ accept: formData.get("accept") === "on" });
  if (!parsed.success) {
    return {
      status: "error",
      message: "errors.validation",
      fieldErrors: fieldErrorsFrom(parsed.error),
    };
  }
  const user = await getSessionUser();
  if (!user) redirect(routes.signIn);

  const supabase = await createClient();
  const { error } = await supabase.from("legal_acceptances").insert([
    { user_id: user.id, document: "terms", version: LEGAL_VERSIONS.terms },
    { user_id: user.id, document: "privacy", version: LEGAL_VERSIONS.privacy },
  ]);
  if (error) {
    console.error("[auth] legal acceptance", error.code);
    return { status: "error", message: "errors.unexpected" };
  }
  redirect(nextFrom(formData));
}
