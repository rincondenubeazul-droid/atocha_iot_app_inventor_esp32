import type { BusinessErrorKey } from "@repo/shared";
import type { z } from "zod";

/** Message keys an action may return (translated on the client with `useMessage`). */
export type ActionMessageKey =
  | `errors.${BusinessErrorKey}`
  | `${"auth" | "settings" | "account" | "invitation" | "sidebar" | "trash" | "page"}.${string}`;

export type FieldErrors = Partial<Record<string, string>>;

export type ActionState =
  | { status: "idle" }
  | { status: "success"; message?: ActionMessageKey; data?: Record<string, string> }
  | {
      status: "error";
      message: ActionMessageKey;
      fieldErrors?: FieldErrors;
      /** Non-sensitive values to refill the form after a failed submit. */
      values?: Record<string, string>;
    };

export const idleState: ActionState = { status: "idle" };

/** First validation message (an i18n key such as `validation.email`) per field. */
export function fieldErrorsFrom(error: z.ZodError): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "form";
    out[key] ??= issue.message;
  }
  return out;
}

export function formString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

/** Result of an action called directly (not through a form). */
export type ActionResult<T = undefined> =
  { ok: true; data: T } | { ok: false; error: ActionMessageKey };
