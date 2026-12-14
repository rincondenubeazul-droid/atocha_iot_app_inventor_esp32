import { z } from 'zod';
import { ASSIGNABLE_ROLES, WORKSPACE_NAME_MAX } from '../constants';
import { emailSchema } from './auth';

export const workspaceNameSchema = z
  .string()
  .trim()
  .min(1, { error: 'validation.workspaceNameRequired' })
  .max(WORKSPACE_NAME_MAX, { error: 'validation.workspaceNameTooLong' });

/** Same rule as the `workspaces.slug` check constraint. */
export const workspaceSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9-]{1,46}[a-z0-9]$/, { error: 'validation.slug' });

export const uuidSchema = z.uuid({ error: 'validation.id' });

export const assignableRoleSchema = z.enum(ASSIGNABLE_ROLES, { error: 'validation.role' });

export const createWorkspaceSchema = z.object({ name: workspaceNameSchema });

export const updateWorkspaceSchema = z.object({
  workspaceId: uuidSchema,
  name: workspaceNameSchema,
  slug: workspaceSlugSchema,
});

export const inviteMemberSchema = z.object({
  workspaceId: uuidSchema,
  email: emailSchema,
  role: assignableRoleSchema,
});

export const memberActionSchema = z.object({
  workspaceId: uuidSchema,
  userId: uuidSchema,
});

export const setMemberRoleSchema = memberActionSchema.extend({ role: assignableRoleSchema });

export const deleteWorkspaceSchema = z.object({
  workspaceId: uuidSchema,
  confirmation: z.string().trim().min(1, { error: 'validation.confirmation' }),
});

/** Invitation tokens are 32 random bytes in base64url (43 chars). */
export const invitationTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/, {
  error: 'validation.token',
});
