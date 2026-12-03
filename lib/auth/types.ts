export type AppRole = "admin" | "standard";

export type WorkspaceRole = "owner" | "admin" | "member";

export type CollectionAccessLevel = "view" | "download";

export interface Profile {
  workspace_role?: WorkspaceRole;
  id: string;
  email: string;
  display_name: string | null;
  role: AppRole;
  created_at: string;
  updated_at: string;
}

export interface CollectionMemberGrant {
  collection_id: string;
  user_id: string;
  access_level: CollectionAccessLevel;
  granted_by: string | null;
  created_at: string;
}

export interface AccessContext {
  profile: Profile;
  /** collectionId → access level. Empty for admin (full access). */
  grants: Map<string, CollectionAccessLevel>;
  workspaceId: string | null;
  /** Null when the user is signed in but has not been added to the workspace. */
  workspaceRole: WorkspaceRole | null;
}

export function isAdmin(profile: Profile): boolean {
  return profile.role === "admin";
}

export function accessLevelRank(level: CollectionAccessLevel): number {
  return level === "download" ? 2 : 1;
}

export function hasAccessLevel(
  granted: CollectionAccessLevel | undefined,
  needed: CollectionAccessLevel,
): boolean {
  if (!granted) return false;
  return accessLevelRank(granted) >= accessLevelRank(needed);
}
