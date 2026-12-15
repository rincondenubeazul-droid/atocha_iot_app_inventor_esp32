import "server-only";
import type { Enums } from "@repo/db";
import { cache } from "react";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type WorkspaceRole = Enums<"workspace_role">;

export type MyWorkspace = {
  id: string;
  name: string;
  slug: string;
  icon: string | null;
  plan: Enums<"plan_tier">;
  role: WorkspaceRole;
};

/** Workspaces the current user belongs to, oldest membership first. */
export const getMyWorkspaces = cache(async (): Promise<MyWorkspace[]> => {
  const user = await getSessionUser();
  if (!user) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("workspace_members")
    .select("role, created_at, workspace:workspaces!inner(id, name, slug, icon, plan)")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true });
  if (error) throw new Error(`getMyWorkspaces: ${error.code}`);
  return data.map(({ role, workspace }) => ({ ...workspace, role }));
});

export const getWorkspaceBySlug = cache(async (slug: string): Promise<MyWorkspace | null> => {
  const workspaces = await getMyWorkspaces();
  return workspaces.find((w) => w.slug === slug) ?? null;
});

export type Member = {
  userId: string;
  role: WorkspaceRole;
  joinedAt: string;
  displayName: string | null;
  email: string;
  avatarUrl: string | null;
};

const ROLE_ORDER: Record<WorkspaceRole, number> = { owner: 0, admin: 1, member: 2 };

export async function getMembers(workspaceId: string): Promise<Member[]> {
  const supabase = await createClient();
  const { data: members, error } = await supabase
    .from("workspace_members")
    .select("user_id, role, created_at")
    .eq("workspace_id", workspaceId);
  if (error) throw new Error(`getMembers: ${error.code}`);

  const { data: profiles, error: profilesError } = await supabase
    .from("profiles")
    .select("id, display_name, email, avatar_url")
    .in(
      "id",
      members.map((m) => m.user_id),
    );
  if (profilesError) throw new Error(`getMembers profiles: ${profilesError.code}`);
  const byId = new Map(profiles.map((p) => [p.id, p]));

  return members
    .map((m) => {
      const profile = byId.get(m.user_id);
      return {
        userId: m.user_id,
        role: m.role,
        joinedAt: m.created_at,
        displayName: profile?.display_name ?? null,
        email: profile?.email ?? "",
        avatarUrl: profile?.avatar_url ?? null,
      };
    })
    .sort(
      (a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || a.joinedAt.localeCompare(b.joinedAt),
    );
}

export type PendingInvitation = {
  id: string;
  email: string;
  role: WorkspaceRole;
  expiresAt: string;
};

/** Pending, unexpired invitations (RLS: owners and admins only). */
export async function getPendingInvitations(workspaceId: string): Promise<PendingInvitation[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("workspace_invitations")
    .select("id, email, role, expires_at")
    .eq("workspace_id", workspaceId)
    .is("accepted_at", null)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false });
  if (error) throw new Error(`getPendingInvitations: ${error.code}`);
  return data.map((i) => ({ id: i.id, email: i.email, role: i.role, expiresAt: i.expires_at }));
}

const usageSchema = z.object({
  plan: z.enum(["free", "pro"]),
  pages: z.number(),
  members: z.number(),
  pending_invitations: z.number(),
  max_pages: z.number().nullable(),
  max_members: z.number().nullable(),
  ai_credits_used: z.number(),
  ai_credits_limit: z.number(),
  ai_period_start: z.string(),
});
export type WorkspaceUsage = z.infer<typeof usageSchema>;

export async function getWorkspaceUsage(workspaceId: string): Promise<WorkspaceUsage> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_workspace_usage", {
    p_workspace_id: workspaceId,
  });
  if (error) throw new Error(`getWorkspaceUsage: ${error.code}`);
  return usageSchema.parse(data);
}

export type Profile = {
  id: string;
  displayName: string | null;
  email: string;
  avatarUrl: string | null;
  locale: string;
};

export const getMyProfile = cache(async (): Promise<Profile | null> => {
  const user = await getSessionUser();
  if (!user) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("id, display_name, email, avatar_url, locale")
    .eq("id", user.id)
    .maybeSingle();
  if (error) throw new Error(`getMyProfile: ${error.code}`);
  if (!data) return null;
  return {
    id: data.id,
    displayName: data.display_name,
    email: data.email,
    avatarUrl: data.avatar_url,
    locale: data.locale,
  };
});

const invitationSchema = z.object({
  workspace_id: z.uuid(),
  workspace_name: z.string(),
  workspace_icon: z.string().nullable(),
  inviter_name: z.string().nullable(),
  email: z.string(),
  role: z.enum(["owner", "admin", "member"]),
  status: z.enum(["pending", "expired", "accepted"]),
});
export type InvitationPreview = z.infer<typeof invitationSchema>;

/** Invitation details for the accept page; null when the token does not exist. */
export async function getInvitation(token: string): Promise<InvitationPreview | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_invitation", { p_token: token });
  if (error) throw new Error(`getInvitation: ${error.code}`);
  if (!data) return null;
  return invitationSchema.parse(data);
}
