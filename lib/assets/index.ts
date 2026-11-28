/**
 * Asset business logic. Pure functions with no persistence and no Storage
 * I/O, so they can run on the client (for instant preview) or the server
 * (once real persistence lands) without change. Storage writes belong in
 * lib/storage; database writes belong wherever the app's persistence layer
 * ends up (currently the in-memory DataProvider).
 */

import type { Asset, EventRecord, NamingRules } from "@/lib/types"
import { buildDisplayFilename, getExtension } from "@/lib/naming"
import { buildOriginalPath, STORAGE_BUCKET } from "@/lib/storage/paths"

type NamingEvent = Pick<EventRecord, "company" | "event_name" | "start_date" | "instructor">

export function generateDisplayFilename(args: {
  event: NamingEvent
  sequence: number
  extension: string
  rules?: NamingRules
}): string {
  return buildDisplayFilename(args)
}

export function regenerateDisplayFilename(asset: Asset, event: NamingEvent, sequence: number, rules?: NamingRules): string {
  return buildDisplayFilename({
    event,
    sequence,
    extension: getExtension(asset.display_filename) || asset.file_extension,
    rules,
  })
}

// Regenerates display_filename for a batch of assets, sequencing per event.
// Never touches storage_path — only the display_filename metadata changes.
export function bulkRegenerateDisplayFilenames(
  assets: Asset[],
  eventsById: Map<string, EventRecord>,
  rules?: NamingRules,
): Map<string, string> {
  const result = new Map<string, string>()
  const seqByEvent = new Map<string, number>()
  for (const asset of assets) {
    const event = asset.event_id ? eventsById.get(asset.event_id) : undefined
    if (!event) continue
    const next = (seqByEvent.get(event.id) ?? 0) + 1
    seqByEvent.set(event.id, next)
    result.set(asset.id, regenerateDisplayFilename(asset, event, next, rules))
  }
  return result
}

// Moving an asset to another event only ever repoints event_id — the
// physical Supabase Storage object at storage_path is never moved.
export function moveAssetToEvent(assetId: string, targetEventId: string): Pick<Asset, "event_id" | "updated_at"> {
  void assetId
  return { event_id: targetEventId, updated_at: new Date().toISOString() }
}

export interface NewAssetInput {
  id: string
  eventId: string
  originalFilename: string
  mimeType: string
  fileSize: number
  sequence: number
  event: NamingEvent
  rules?: NamingRules
  thumbnailUrl?: string | null
}

// Assembles a new Asset row shape: generates the display filename and the
// stable storage path, but does not write bytes anywhere — pair with
// lib/storage.uploadOriginal (server-side) once real persistence is wired.
export function createAsset(input: NewAssetInput): Asset {
  const extension = getExtension(input.originalFilename) || "jpg"
  const isVideo = input.mimeType.startsWith("video") || ["mp4", "mov", "avi"].includes(extension)
  const nowIso = new Date().toISOString()
  const displayFilename = generateDisplayFilename({
    event: input.event,
    sequence: input.sequence,
    extension,
    rules: input.rules,
  })
  const { storage_bucket: storageBucket, storage_path: storagePath } = {
    storage_bucket: STORAGE_BUCKET,
    storage_path: buildOriginalPath(input.id, extension),
  }

  return {
    id: input.id,
    event_id: input.eventId,
    storage_bucket: storageBucket,
    storage_path: storagePath,
    original_filename: input.originalFilename,
    display_filename: displayFilename,
    mime_type: input.mimeType || (isVideo ? "video/mp4" : "image/jpeg"),
    media_type: isVideo ? "video" : "photo",
    file_extension: extension,
    file_size: input.fileSize,
    width: null,
    height: null,
    duration: null,
    thumbnail_url: input.thumbnailUrl ?? null,
    is_favourite: false,
    status: "pending",
    sequence_number: input.sequence,
    tags: [],
    collection_ids: [],
    created_at: nowIso,
    updated_at: nowIso,
    parent_asset_id: null,
    derivative_type: null,
    ai_description: null,
    ai_processed_at: null,
    legacy_source: null,
    legacy_source_id: null,
    legacy_source_path: null,
  } satisfies Asset
}
