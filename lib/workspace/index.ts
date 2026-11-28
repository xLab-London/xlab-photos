import "server-only"
export interface WorkspaceRecord { id:string; name:string; slug:string }
export async function requireWorkspaceId(): Promise<string> {
  const {currentDatabaseContext}=await import("@/lib/db/pool")
  const explicit=currentDatabaseContext()
  if(explicit) return explicit.workspaceId
  const {requireSession}=await import("@/lib/auth/session")
  const ctx=await requireSession()
  return ctx.workspaceId!
}
