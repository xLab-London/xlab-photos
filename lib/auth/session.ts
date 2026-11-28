import "server-only"
import { cache } from "react"
import { cookies } from "next/headers"
import { headers } from "next/headers"
import { getAuth } from "@/lib/auth/engine"
import { isAuthConfigured, isCommunity } from "@/lib/platform/config"
import { scopedQuery } from "@/lib/db/pool"
import type { AccessContext, CollectionAccessLevel, Profile, WorkspaceRole } from "./types"

export class AuthError extends Error {
  constructor(message: string, public status = 401) { super(message); this.name = "AuthError" }
}
export const getCurrentProfile = cache(async (): Promise<Profile | null> => {
  if (!isAuthConfigured()) return null
  const session = await getAuth().api.getSession({ headers: await headers() })
  if (!session) return null
  const r = await scopedQuery({userId:session.user.id,workspaceId:""}, "SELECT * FROM public.profiles WHERE id=$1", [session.user.id])
  return r.rows[0] as Profile ?? null
})
export const getAccessContext = cache(async (): Promise<AccessContext | null> => {
  const profile = await getCurrentProfile()
  if (!profile) return null
  const context = {userId:profile.id,workspaceId:""}
  const memberships = await scopedQuery(context, `SELECT m.workspace_id, m.role, w.name, w.slug FROM public.workspace_memberships m JOIN public.workspaces w ON w.id=m.workspace_id WHERE m.user_id=$1 ORDER BY w.created_at`, [profile.id])
  const chosen = memberships.rows[0]
  if (!chosen) return {profile:{...profile,role:"standard"},workspaceId:null,workspaceRole:null,grants:new Map()}
  return {profile:{...profile,role:"admin"},workspaceId:chosen.workspace_id,workspaceRole:chosen.role as WorkspaceRole,grants:new Map()}
})
export async function requireSession(): Promise<AccessContext> {
  const ctx = await getAccessContext()
  if (!ctx) throw new AuthError("Authentication required")
  if (!ctx.workspaceId) throw new AuthError("Workspace membership required",403)
  return ctx
}
export async function requireAdmin() {
  const ctx = await requireSession()
  if (!isCommunity && ctx.workspaceRole!=="owner" && ctx.workspaceRole!=="admin") throw new AuthError("Admin access required",403)
  return ctx
}
