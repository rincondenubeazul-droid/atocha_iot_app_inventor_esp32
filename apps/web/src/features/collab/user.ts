import { cursorColor } from "@/features/collab/colors";
import type { CollabUser } from "@/features/collab/session";

/**
 * How other collaborators see this user (cursor label and presence): the
 * display name, or the part of the email before the @. Never the full email.
 */
export function collabUser(
  user: { id: string; email: string },
  profile: { displayName: string | null } | null,
): CollabUser {
  const name = profile?.displayName?.trim() || user.email.split("@")[0] || "?";
  return { id: user.id, name: name.slice(0, 60), color: cursorColor(user.id) };
}
