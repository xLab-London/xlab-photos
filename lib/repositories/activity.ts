import "server-only"

import { createDataClient } from "@/lib/db/data"
import { logError } from "@/lib/log"
import type { ActivityAction, ActivityLog, EntityType } from "@/lib/types"
import { mapActivity, type ActivityRow } from "@/lib/repositories/mappers"

export async function listActivity(limit = 200): Promise<ActivityLog[]> {
  const db = await createDataClient()
  const { data, error } = await db
    .from("activity_logs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit)
  if (error) throw error
  return ((data ?? []) as ActivityRow[]).map(mapActivity)
}

export async function logActivity(entry: {
  action_type: ActivityAction
  entity_type: EntityType
  entity_id?: string | null
  description: string
  metadata?: Record<string, unknown>
}): Promise<void> {
  try {
    const { getAccessContext } = await import("@/lib/auth/session")
    const ctx = await getAccessContext().catch(() => null)
    const db = await createDataClient()
    const { error } = await db.from("activity_logs").insert({
      action_type: entry.action_type,
      entity_type: entry.entity_type,
      entity_id: entry.entity_id ?? null,
      description: entry.description,
      metadata: entry.metadata ?? {},
      actor_id: ctx?.profile.id ?? null,
    })
    if (error) {
      logError("activity", error.message, { action: entry.action_type })
    }
  } catch (err) {
    logError("activity", err, { action: entry.action_type })
  }
}
