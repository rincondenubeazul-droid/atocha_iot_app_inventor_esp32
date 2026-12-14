import { z } from 'zod';
import { DISPLAY_NAME_MAX, PASSWORD_MIN } from '../constants';

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: 'validation.email' }).max(254, { error: 'validation.email' }));

/** Same rule as Supabase Auth: at least PASSWORD_MIN chars with letters and digits. */
export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN, { error: 'validation.passwordLength' })
  .max(72, { error: 'validation.passwordTooLong' })
  .regex(/[a-zA-Z]/, { error: 'validation.passwordLetters' })
  .regex(/[0-9]/, { error: 'validation.passwordDigits' });

export const displayNameSchema = z
  .string()
  .trim()
  .min(1, { error: 'validation.nameRequired' })
  .max(DISPLAY_NAME_MAX, { error: 'validation.nameTooLong' });

export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, { error: 'validation.passwordRequired' }),
});

export const signUpSchema = z.object({
  fullName: displayNameSchema,
  email: emailSchema,
  password: passwordSchema,
  acceptLegal: z.literal(true, { error: 'validation.acceptLegal' }),
});

export const forgotPasswordSchema = z.object({ email: emailSchema });

export const resetPasswordSchema = z
  .object({
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((v) => v.password === v.confirmPassword, {
    error: 'validation.passwordMismatch',
    path: ['confirmPassword'],
  });

/** Relative, same-site path used after auth redirects (prevents open redirects). */
export const safeNextPathSchema = z
  .string()
  .regex(/^\/(?![/\\])[^\s]*$/, { error: 'validation.path' })
  .max(512);

export function safeNextPath(value: unknown, fallback = '/w'): string {
  const parsed = safeNextPathSchema.safeParse(value);
  return parsed.success ? parsed.data : fallback;
}
