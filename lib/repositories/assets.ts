import "server-only"

import { createDataClient } from "@/lib/db/data"
import { withTenant } from "@/lib/db/pool"
import { storageProvider } from "@/lib/storage/provider"
import { UPLOAD_CONFIG } from "@/lib/config"
import type { FilterParams } from "@/lib/data/filter"
import type { Asset, NamingRules } from "@/lib/types"
import { generateDisplayFilename } from "@/lib/assets"
import { getExtension } from "@/lib/naming"
import { buildOriginalPath, STORAGE_BUCKET } from "@/lib/storage/paths"
import { requireWorkspaceId } from "@/lib/workspace"
import { allocateSequences, getEventById } from "@/lib/repositories/events"
import { loadAssetTagMap } from "@/lib/repositories/tags"
import { mapAsset, type AssetRow } from "@/lib/repositories/mappers"
import { getNamingRules } from "@/lib/repositories/settings"

async function loadCollectionMap(assetIds: string[]): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>()
  if (assetIds.length === 0) return map
  const db = await createDataClient()
  const { data, error } = await db
    .from("collection_assets")
    .select("asset_id, collection_id")
    .in("asset_id", assetIds)
  if (error) throw error
  for (const row of data ?? []) {
    const list = map.get(row.asset_id) ?? []
    list.push(row.collection_id)
    map.set(row.asset_id, list)
  }
  return map
}

async function favouriteIdSet(assetIds: string[]): Promise<Set<string>> {
  if (assetIds.length === 0) return new Set()
  try {
    const { getAccessContext } = await import("@/lib/auth/session")
    const ctx = await getAccessContext()
    if (!ctx) return new Set()
    const db = await createDataClient()
    const { data, error } = await db
      .from("asset_favourites")
      .select("asset_id")
      .eq("user_id", ctx.profile.id)
      .in("asset_id", assetIds)
    if (error) return new Set()
    return new Set((data ?? []).map((row) => row.asset_id as string))
  } catch {
    return new Set()
  }
}

async function hydrateAssets(rows: AssetRow[]): Promise<Asset[]> {
  const ids = rows.map((r) => r.id)
  const [tags, collections, favourites] = await Promise.all([
    loadAssetTagMap(ids),
    loadCollectionMap(ids),
    favouriteIdSet(ids),
  ])
  return rows.map((r) =>
    mapAsset(
      { ...r, is_favourite: favourites.has(r.id) },
      tags.get(r.id) ?? [],
      collections.get(r.id) ?? [],
      null,
    ),
  )
}

export async function getAssetById(id: string): Promise<Asset | null> {
  const db = await createDataClient()
  const { data, error } = await db.from("assets").select("*").eq("id", id).maybeSingle()
  if (error) throw error
  if (!data) return null
  const [asset] = await hydrateAssets([data as AssetRow])
  return asset ?? null
}

export async function getAssetByLegacySourceId(legacySourceId: string): Promise<Asset | null> {
  const db = await createDataClient()
  const { data, error } = await db
    .from("assets")
    .select("*")
    .eq("legacy_source", "google_drive")
    .eq("legacy_source_id", legacySourceId)
    .maybeSingle()
  if (error) throw error
  if (!data) return null
  const [asset] = await hydrateAssets([data as AssetRow])
  return asset ?? null
}

export async function getAssetsByIds(ids: string[]): Promise<Asset[]> {
  if (ids.length === 0) return []
  const db = await createDataClient()
  const { data, error } = await db.from("assets").select("*").in("id", ids)
  if (error) throw error
  return hydrateAssets((data ?? []) as AssetRow[])
}

export interface AssetPage {
  assets: Asset[]
  total: number
  page: number
  pageSize: number
}

function applyAssetFilters(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  query: any,
  filters: FilterParams,
) {
  if (filters.event) query = query.eq("event_id", filters.event)
  if (filters.type) query = query.eq("media_type", filters.type)
  if (filters.q) {
    const q = filters.q.replace(/%/g, "\\%")
    query = query.or(`display_filename.ilike.%${q}%,original_filename.ilike.%${q}%`)
  }
  return query
}

export async function listAssetsPage(args: {
  filters?: FilterParams
  page?: number
  pageSize?: number
  eventId?: string
  collectionId?: string
  /** When set, only assets in these collections are returned. "all" = unrestricted. */
  scopeCollectionIds?: string[] | "all"
  /** When set (non-null), further restrict to this asset id set. null = unrestricted. */
  scopeAssetIds?: string[] | null
}): Promise<AssetPage> {
  const page = Math.max(1, args.page ?? 1)
  const pageSize = args.pageSize ?? UPLOAD_CONFIG.galleryPageSize
  const from = (page - 1) * pageSize
  const to = from + pageSize - 1
  const filters = { ...(args.filters ?? {}) }
  if (args.eventId) filters.event = args.eventId

  const db = await createDataClient()

  if (args.scopeAssetIds !== undefined && args.scopeAssetIds !== null && args.scopeAssetIds.length === 0) {
    return { assets: [], total: 0, page, pageSize }
  }
  if (
    args.scopeCollectionIds !== undefined &&
    args.scopeCollectionIds !== "all" &&
    args.scopeCollectionIds.length === 0
  ) {
    return { assets: [], total: 0, page, pageSize }
  }

  // Pre-resolve filters that require joins.
  let eventIds: string[] | null = null
  if (filters.company || filters.year || filters.instructor) {
    let eq = db.from("events").select("id")
    if (filters.company) eq = eq.eq("company", filters.company)
    if (filters.year) eq = eq.eq("year", Number(filters.year))
    if (filters.instructor) eq = eq.eq("instructor", filters.instructor)
    const { data, error } = await eq
    if (error) throw error
    eventIds = (data ?? []).map((e) => e.id as string)
    if (eventIds.length === 0) return { assets: [], total: 0, page, pageSize }
  }

  let assetIdsFromCollection: string[] | null = null
  if (args.collectionId || filters.collection) {
    const collectionId = args.collectionId ?? filters.collection!
    if (
      args.scopeCollectionIds !== undefined &&
      args.scopeCollectionIds !== "all" &&
      !args.scopeCollectionIds.includes(collectionId)
    ) {
      return { assets: [], total: 0, page, pageSize }
    }
    const { data, error } = await db
      .from("collection_assets")
      .select("asset_id")
      .eq("collection_id", collectionId)
    if (error) throw error
    assetIdsFromCollection = (data ?? []).map((r) => r.asset_id as string)
    if (assetIdsFromCollection.length === 0) return { assets: [], total: 0, page, pageSize }
  } else if (args.scopeCollectionIds !== undefined && args.scopeCollectionIds !== "all") {
    const { data, error } = await db
      .from("collection_assets")
      .select("asset_id")
      .in("collection_id", args.scopeCollectionIds)
    if (error) throw error
    assetIdsFromCollection = Array.from(new Set((data ?? []).map((r) => r.asset_id as string)))
    if (assetIdsFromCollection.length === 0) return { assets: [], total: 0, page, pageSize }
  }

  let assetIdsFromTag: string[] | null = null
  if (filters.tag) {
    const { data: tag, error: tagError } = await db
      .from("tags")
      .select("id")
      .eq("name", filters.tag)
      .maybeSingle()
    if (tagError) throw tagError
    if (!tag) return { assets: [], total: 0, page, pageSize }

    const [{ data: assetTags }, { data: eventTags }] = await Promise.all([
      db.from("asset_tags").select("asset_id").eq("tag_id", tag.id),
      db.from("event_tags").select("event_id").eq("tag_id", tag.id),
    ])
    const directIds = new Set((assetTags ?? []).map((r) => r.asset_id as string))
    const taggedEventIds = (eventTags ?? []).map((r) => r.event_id as string)
    if (taggedEventIds.length > 0) {
      const { data: inherited } = await db.from("assets").select("id").in("event_id", taggedEventIds)
      for (const a of inherited ?? []) directIds.add(a.id as string)
    }
    assetIdsFromTag = Array.from(directIds)
    if (assetIdsFromTag.length === 0) return { assets: [], total: 0, page, pageSize }
  }

  let assetIdsFromReview: string[] | null = null
  if (filters.review === "1") {
    const { data: reviews, error } = await db
      .from("review_items")
      .select("entity_type, entity_id")
      .eq("resolved", false)
    if (error) throw error
    const ids = new Set<string>()
    const reviewEventIds: string[] = []
    for (const r of reviews ?? []) {
      if (r.entity_type === "asset") ids.add(r.entity_id as string)
      else reviewEventIds.push(r.entity_id as string)
    }
    if (reviewEventIds.length > 0) {
      const { data: assets } = await db.from("assets").select("id").in("event_id", reviewEventIds)
      for (const a of assets ?? []) ids.add(a.id as string)
    }
    assetIdsFromReview = Array.from(ids)
    if (assetIdsFromReview.length === 0) return { assets: [], total: 0, page, pageSize }
  }

  let scopedIds = assetIdsFromCollection
  if (args.scopeAssetIds) {
    const allow = new Set(args.scopeAssetIds)
    if (scopedIds) {
      scopedIds = scopedIds.filter((id) => allow.has(id))
    } else {
      scopedIds = args.scopeAssetIds
    }
    if (scopedIds.length === 0) return { assets: [], total: 0, page, pageSize }
  }

  let query = db.from("assets").select("*", { count: "exact" })
  query = applyAssetFilters(query, filters)
  if (eventIds) query = query.in("event_id", eventIds)
  if (scopedIds) query = query.in("id", scopedIds)
  if (assetIdsFromTag) query = query.in("id", assetIdsFromTag)
  if (assetIdsFromReview) query = query.in("id", assetIdsFromReview)
  if (filters.favourite === "1") {
    const { getAccessContext } = await import("@/lib/auth/session")
    const ctx = await getAccessContext()
    if (!ctx) return { assets: [], total: 0, page, pageSize }
    const { data: favouriteRows, error: favouriteError } = await db
      .from("asset_favourites")
      .select("asset_id")
      .eq("user_id", ctx.profile.id)
    if (favouriteError) throw favouriteError
    const favouriteIds = (favouriteRows ?? []).map((row) => row.asset_id as string)
    if (favouriteIds.length === 0) return { assets: [], total: 0, page, pageSize }
    query = query.in("id", favouriteIds)
  }

  query = query.order("created_at", { ascending: false }).range(from, to)
  const { data, error, count } = await query
  if (error) throw error

  const assets = await hydrateAssets((data ?? []) as AssetRow[])
  return { assets, total: count ?? assets.length, page, pageSize }
}

export async function setFavourite(ids: string[], value: boolean, userId: string): Promise<void> {
  if (ids.length === 0) return
  const db = await createDataClient()
  if (value) {
    const { error } = await db.from("asset_favourites").upsert(
      ids.map((asset_id) => ({ asset_id, user_id: userId })),
      { onConflict: "asset_id,user_id", ignoreDuplicates: true },
    )
    if (error) throw error
    return
  }
  const { error } = await db.from("asset_favourites").delete().eq("user_id", userId).in("asset_id", ids)
  if (error) throw error
}

export async function renameAsset(id: string, displayFilename: string): Promise<Asset> {
  const db = await createDataClient()
  const { error } = await db
    .from("assets")
    .update({ display_filename: displayFilename })
    .eq("id", id)
  if (error) throw error
  const asset = await getAssetById(id)
  if (!asset) throw new Error("Asset not found after rename")
  return asset
}

export async function bulkRename(ids: string[], rules?: NamingRules): Promise<number> {
  if (ids.length === 0) return 0
  const assets = await getAssetsByIds(ids)
  const naming = rules ?? (await getNamingRules())
  const db = await createDataClient()
  let renamed = 0
  const seqByEvent = new Map<string, number>()

  for (const asset of assets) {
    const event = asset.event_id ? await getEventById(asset.event_id) : null
    if (!event) continue
    const next = (seqByEvent.get(event.id) ?? 0) + 1
    seqByEvent.set(event.id, next)
    const name = generateDisplayFilename({
      event,
      sequence: next,
      extension: getExtension(asset.display_filename) || asset.file_extension,
      rules: naming,
    })
    const { error } = await db.from("assets").update({ display_filename: name }).eq("id", asset.id)
    if (error) throw error
    renamed++
  }
  return renamed
}

export async function moveAssets(
  ids: string[],
  targetEventId: string,
  regenerateFilenames = true,
): Promise<Asset[]> {
  const target = await getEventById(targetEventId)
  if (!target) throw new Error("Target event not found")
  const assets = await getAssetsByIds(ids)
  if (assets.length === 0) return []

  const sequences = await allocateSequences(targetEventId, assets.length)
  const naming = await getNamingRules()
  const db = await createDataClient()
  const updated: Asset[] = []

  for (let i = 0; i < assets.length; i++) {
    const asset = assets[i]
    const sequence = sequences[i]
    const patch: Record<string, unknown> = {
      event_id: targetEventId,
      sequence_number: sequence,
    }
    if (regenerateFilenames) {
      patch.display_filename = generateDisplayFilename({
        event: target,
        sequence,
        extension: getExtension(asset.display_filename) || asset.file_extension,
        rules: naming,
      })
    }
    const { error } = await db.from("assets").update(patch).eq("id", asset.id)
    if (error) throw error
    const refreshed = await getAssetById(asset.id)
    if (refreshed) updated.push(refreshed)
  }
  return updated
}

export interface PendingUploadInput {
  originalFilename: string
  mimeType: string
  fileSize: number
}

export interface PreparedUpload {
  asset: Asset
  signedUploadUrl: string
  token: string
  path: string
}

export async function prepareUploads(
  eventId: string | null,
  files: PendingUploadInput[],
): Promise<PreparedUpload[]> {
  const event = eventId ? await getEventById(eventId) : null
  if (eventId && !event) throw new Error("Event not found")
  if (files.length === 0) return []

  const naming = await getNamingRules()
  const sequences = eventId ? await allocateSequences(eventId, files.length) : files.map((_, i) => i + 1)
  const db = await createDataClient()
  const results: PreparedUpload[] = []

  for (let i = 0; i < files.length; i++) {
    const file = files[i]
    const extension = getExtension(file.originalFilename) || "jpg"
    const id = crypto.randomUUID()
    const sequence = sequences[i]
    const storagePath = buildOriginalPath(id, extension, await requireWorkspaceId())
    const displayFilename = event ? generateDisplayFilename({ event, sequence, extension, rules: naming }) : file.originalFilename
    const isVideo = file.mimeType.startsWith("video/") || ["mp4", "mov"].includes(extension)

    const { data, error } = await db
      .from("assets")
      .insert({
        id,
        event_id: eventId,
        storage_bucket: STORAGE_BUCKET,
        storage_path: storagePath,
        original_filename: file.originalFilename,
        display_filename: displayFilename,
        mime_type: file.mimeType,
        media_type: isVideo ? "video" : "photo",
        file_extension: extension,
        file_size: file.fileSize,
        status: "pending",
        sequence_number: sequence,
      })
      .select("*")
      .single()
    if (error) throw error

    let signedUrl: string
    try { signedUrl = await storageProvider().signedWrite(storagePath, file.fileSize, file.mimeType) }
    catch (error) { await db.from("assets").delete().eq("id", id); throw error }

    const [asset] = await hydrateAssets([data as AssetRow])
    results.push({
      asset,
      signedUploadUrl: signedUrl,
      token: "",
      path: storagePath,
    })
  }

  return results
}

export async function finalizeUpload(assetId: string, ok: boolean, errorMessage?: string): Promise<Asset | null> {
  const db = await createDataClient()
  const storage = storageProvider()
  const current = await getAssetById(assetId)
  if (!current || current.status !== "pending") return current
  if (!ok) {
    const asset = current
    if (asset) {
      await storage.remove(asset.storage_path).catch(() => undefined)
      await db.from("assets").delete().eq("id", assetId)
      const { createReviewItem } = await import("@/lib/repositories/reviews")
      await createReviewItem({
        reason: "upload_failed",
        entity_type: "asset",
        entity_id: assetId,
        note: errorMessage ?? "Upload failed",
      }).catch(() => undefined)
    }
    return null
  }

  // Verify object exists
  const asset = await getAssetById(assetId)
  if (!asset) return null
  const object = await storage.head(asset.storage_path)
  const exists = object && object.size === asset.file_size
  if (!exists) {
    await db.from("assets").update({ status: "missing" }).eq("id", assetId)
    const { createReviewItem } = await import("@/lib/repositories/reviews")
    await createReviewItem({
      reason: "storage_object_missing",
      entity_type: "asset",
      entity_id: assetId,
      note: "Storage object missing after upload",
    })
    throw new Error("Storage object missing after upload")
  }

  await withTenant(db.context, async client => {
    await client.query("UPDATE assets SET status='ready' WHERE id=$1", [assetId])
    await client.query("INSERT INTO media_outbox(asset_id,operation) VALUES($1,'thumbnail') ON CONFLICT(asset_id,operation) DO NOTHING", [assetId])
  })
  return getAssetById(assetId)
}

export async function abortPendingUpload(assetId: string): Promise<void> {
  const asset = await getAssetById(assetId)
  if (!asset || asset.status !== "pending") return
  const storage = storageProvider()
  const db = await createDataClient()
  await storage.remove(asset.storage_path).catch(() => undefined)
  await db.from("assets").delete().eq("id", assetId)
}
