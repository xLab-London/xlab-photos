import "server-only"

import { createDataClient } from "@/lib/db/data"
import type { Collection } from "@/lib/types"
import { mapCollection, type CollectionRow } from "@/lib/repositories/mappers"

async function loadMembership(collectionIds: string[]): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>()
  if (collectionIds.length === 0) return map
  const db = await createDataClient()
  const { data, error } = await db
    .from("collection_assets")
    .select("collection_id, asset_id")
    .in("collection_id", collectionIds)
  if (error) throw error
  for (const row of data ?? []) {
    const list = map.get(row.collection_id) ?? []
    list.push(row.asset_id)
    map.set(row.collection_id, list)
  }
  return map
}

export async function listCollections(): Promise<Collection[]> {
  const db = await createDataClient()
  const { data, error } = await db
    .from("collections")
    .select("*")
    .order("created_at", { ascending: false })
  if (error) throw error
  const rows = (data ?? []) as CollectionRow[]
  const membership = await loadMembership(rows.map((r) => r.id))
  return rows.map((r) => mapCollection(r, membership.get(r.id) ?? []))
}

export async function getCollectionById(id: string): Promise<Collection | null> {
  const db = await createDataClient()
  const { data, error } = await db.from("collections").select("*").eq("id", id).maybeSingle()
  if (error) throw error
  if (!data) return null
  const membership = await loadMembership([id])
  return mapCollection(data as CollectionRow, membership.get(id) ?? [])
}

export async function createCollection(name: string, description: string | null): Promise<Collection> {
  const db = await createDataClient()
  const { data, error } = await db
    .from("collections")
    .insert({ name, description })
    .select("*")
    .single()
  if (error) throw error
  return mapCollection(data as CollectionRow, [])
}

export async function renameCollection(
  id: string,
  name: string,
  description: string | null,
): Promise<Collection> {
  const db = await createDataClient()
  const { error } = await db.from("collections").update({ name, description }).eq("id", id)
  if (error) throw error
  const col = await getCollectionById(id)
  if (!col) throw new Error("Collection not found")
  return col
}

export async function addToCollection(assetIds: string[], collectionId: string): Promise<Collection> {
  if (assetIds.length === 0) {
    const col = await getCollectionById(collectionId)
    if (!col) throw new Error("Collection not found")
    return col
  }
  const db = await createDataClient()
  const { error } = await db.from("collection_assets").upsert(
    assetIds.map((asset_id) => ({ collection_id: collectionId, asset_id })),
    { onConflict: "collection_id,asset_id", ignoreDuplicates: true },
  )
  if (error) throw error

  const col = await getCollectionById(collectionId)
  if (!col) throw new Error("Collection not found")
  if (!col.cover_asset_id) {
    await db
      .from("collections")
      .update({ cover_asset_id: assetIds[0] })
      .eq("id", collectionId)
  }
  return (await getCollectionById(collectionId))!
}

export async function removeFromCollection(assetIds: string[], collectionId: string): Promise<void> {
  if (assetIds.length === 0) return
  const db = await createDataClient()
  const { error } = await db
    .from("collection_assets")
    .delete()
    .eq("collection_id", collectionId)
    .in("asset_id", assetIds)
  if (error) throw error
}
