import "server-only"
import { DatabaseClient } from "./query"
import { currentDatabaseContext } from "./pool"
export async function createDataClient(): Promise<DatabaseClient> {
  const explicit = currentDatabaseContext()
  if (explicit) return new DatabaseClient(explicit)
  const { requireSession } = await import("@/lib/auth/session")
  const ctx = await requireSession()
  if (!ctx.workspaceId) throw new Error("Choose a workspace before accessing the archive")
  return new DatabaseClient({ userId: ctx.profile.id, workspaceId: ctx.workspaceId })
}
