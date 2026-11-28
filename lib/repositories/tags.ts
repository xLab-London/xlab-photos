import "server-only"

import { createDataClient } from "@/lib/db/data"
import { requireWorkspaceId } from "@/lib/workspace"

function tagNameFromJoin(tags: unknown): string | null {
  if (!tags) return null
  if (Array.isArray(tags)) {
    const first = tags[0] as { name?: string } | undefined
    return first?.name ?? null
  }
  if (typeof tags === "object" && tags !== null && "name" in tags) {
    return String((tags as { name: string }).name)
  }
  return null
}

export async function listTagNames(): Promise<string[]> {
  const db = await createDataClient()
  const { data, error } = await db.from("tags").select("name").order("name")
  if (error) throw error
  return (data ?? []).map((t) => t.name as string)
}

/** Upsert tags by name and return their IDs in input order (deduped). */
export async function ensureTags(names: string[]): Promise<string[]> {
  const cleaned = Array.from(
    new Set(names.map((n) => n.trim()).filter(Boolean)),
  )
  if (cleaned.length === 0) return []
  const db = await createDataClient()
  const workspaceId = await requireWorkspaceId()
  const { data, error } = await db
    .from("tags")
    .upsert(
      cleaned.map((name) => ({ name, workspace_id: workspaceId })),
      { onConflict: "workspace_id,name", ignoreDuplicates: false },
    )
    .select("id, name")
  if (error) throw error
  const byName = new Map((data ?? []).map((t) => [t.name as string, t.id as string]))
  // Upsert may not return existing rows on some conflict configs — fetch missing.
  const missing = cleaned.filter((n) => !byName.has(n))
  if (missing.length > 0) {
    const { data: existing, error: fetchError } = await db
      .from("tags")
      .select("id, name")
      .in("name", missing)
    if (fetchError) throw fetchError
    for (const t of existing ?? []) byName.set(t.name as string, t.id as string)
  }
  return cleaned.map((n) => byName.get(n)!).filter(Boolean)
}

export async function setEventTags(eventId: string, tagIds: string[]): Promise<void> {
  const db = await createDataClient()
  const { error: delError } = await db.from("event_tags").delete().eq("event_id", eventId)
  if (delError) throw delError
  if (tagIds.length === 0) return
  const { error } = await db
    .from("event_tags")
    .insert(tagIds.map((tag_id) => ({ event_id: eventId, tag_id })))
  if (error) throw error
}

export async function addAssetTags(assetIds: string[], tagName: string): Promise<void> {
  const [tagId] = await ensureTags([tagName])
  if (!tagId) return
  const db = await createDataClient()
  const rows = assetIds.map((asset_id) => ({ asset_id, tag_id: tagId }))
  const { error } = await db.from("asset_tags").upsert(rows, {
    onConflict: "asset_id,tag_id",
    ignoreDuplicates: true,
  })
  if (error) throw error
}

export async function removeAssetTags(assetIds: string[], tagName: string): Promise<void> {
  const db = await createDataClient()
  const { data: tag, error: tagError } = await db
    .from("tags")
    .select("id")
    .eq("name", tagName)
    .maybeSingle()
  if (tagError) throw tagError
  if (!tag) return
  const { error } = await db
    .from("asset_tags")
    .delete()
    .eq("tag_id", tag.id)
    .in("asset_id", assetIds)
  if (error) throw error
}

export async function loadAssetTagMap(assetIds: string[]): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>()
  if (assetIds.length === 0) return map
  const db = await createDataClient()
  const { data, error } = await db
    .from("asset_tags")
    .select("asset_id, tags(name)")
    .in("asset_id", assetIds)
  if (error) throw error
  for (const row of data ?? []) {
    const name = tagNameFromJoin(row.tags)
    if (!name) continue
    const list = map.get(row.asset_id) ?? []
    list.push(name)
    map.set(row.asset_id, list)
  }
  return map
}

export async function loadEventTagMap(eventIds: string[]): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>()
  if (eventIds.length === 0) return map
  const db = await createDataClient()
  const { data, error } = await db
    .from("event_tags")
    .select("event_id, tags(name)")
    .in("event_id", eventIds)
  if (error) throw error
  for (const row of data ?? []) {
    const name = tagNameFromJoin(row.tags)
    if (!name) continue
    const list = map.get(row.event_id) ?? []
    list.push(name)
    map.set(row.event_id, list)
  }
  return map
}
