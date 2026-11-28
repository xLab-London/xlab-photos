import "server-only"

import type {
  ActivityAction,
  ActivityLog,
  Asset,
  AssetStatus,
  Collection,
  DerivativeType,
  EntityType,
  EventRecord,
  EventStatus,
  JobStatus,
  JobType,
  MediaType,
  NamingRules,
  ProcessingJob,
  ReviewItem,
  ReviewReason,
} from "@/lib/types"

export interface EventRow {
  id: string
  company: string
  event_name: string
  start_date: string | null
  end_date: string | null
  year: number | null
  instructor: string | null
  details: string | null
  status: EventStatus
  sequence_counter: number
  created_at: string
  updated_at: string
  legacy_source: "google_drive" | null
  legacy_source_id: string | null
  legacy_source_path: string | null
}

export interface AssetRow {
  id: string
  event_id: string | null
  storage_bucket: string
  storage_path: string
  original_filename: string
  display_filename: string
  mime_type: string
  media_type: MediaType
  file_extension: string
  file_size: number
  width: number | null
  height: number | null
  duration: number | null
  is_favourite: boolean
  status: AssetStatus
  sequence_number: number
  parent_asset_id: string | null
  derivative_type: DerivativeType | null
  ai_description: string | null
  ai_processed_at: string | null
  legacy_source: "google_drive" | null
  legacy_source_id: string | null
  legacy_source_path: string | null
  created_at: string
  updated_at: string
}

export interface CollectionRow {
  id: string
  name: string
  description: string | null
  cover_asset_id: string | null
  created_at: string
  updated_at: string
}

export interface JobRow {
  id: string
  type: JobType
  status: JobStatus
  progress_current: number
  progress_total: number
  error_count: number
  started_at: string | null
  completed_at: string | null
  created_at: string
  metadata: Record<string, unknown>
}

export interface ReviewRow {
  id: string
  reason: ReviewReason
  entity_type: "asset" | "event"
  entity_id: string
  note: string
  created_at: string
  resolved: boolean
  resolved_at: string | null
}

export interface ActivityRow {
  id: string
  action_type: ActivityAction
  entity_type: EntityType
  entity_id: string | null
  description: string
  metadata: Record<string, unknown>
  actor_id?: string | null
  created_at: string
}

function displayDate(startDate: string | null): string {
  return startDate ?? "Tarih yok"
}

export function mapEvent(row: EventRow, tags: string[] = []): EventRecord {
  return {
    id: row.id,
    company: row.company,
    event_name: row.event_name,
    start_date: row.start_date,
    end_date: row.end_date,
    date_display: displayDate(row.start_date),
    year: row.year,
    instructor: row.instructor,
    details: row.details,
    status: row.status,
    tags,
    field_values: {},
    created_at: row.created_at,
    updated_at: row.updated_at,
    legacy_source: row.legacy_source ?? null,
    legacy_source_id: row.legacy_source_id ?? null,
    legacy_source_path: row.legacy_source_path ?? null,
  }
}

export function mapAsset(
  row: AssetRow,
  tags: string[] = [],
  collectionIds: string[] = [],
  thumbnailUrl: string | null = null,
): Asset {
  return {
    id: row.id,
    event_id: row.event_id,
    storage_bucket: row.storage_bucket,
    storage_path: row.storage_path,
    original_filename: row.original_filename,
    display_filename: row.display_filename,
    mime_type: row.mime_type,
    media_type: row.media_type,
    file_extension: row.file_extension,
    file_size: Number(row.file_size),
    width: row.width,
    height: row.height,
    duration: row.duration === null ? null : Number(row.duration),
    thumbnail_url: thumbnailUrl,
    is_favourite: row.is_favourite,
    status: row.status,
    sequence_number: row.sequence_number,
    tags,
    collection_ids: collectionIds,
    created_at: row.created_at,
    updated_at: row.updated_at,
    parent_asset_id: row.parent_asset_id,
    derivative_type: row.derivative_type,
    ai_description: row.ai_description,
    ai_processed_at: row.ai_processed_at,
    legacy_source: row.legacy_source,
    legacy_source_id: row.legacy_source_id,
    legacy_source_path: row.legacy_source_path,
  }
}

export function mapCollection(row: CollectionRow, assetIds: string[] = []): Collection {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    cover_asset_id: row.cover_asset_id,
    asset_ids: assetIds,
    created_at: row.created_at,
    updated_at: row.updated_at,
  }
}

export function mapJob(row: JobRow): ProcessingJob {
  return {
    id: row.id,
    type: row.type,
    status: row.status,
    progress_current: row.progress_current,
    progress_total: row.progress_total,
    error_count: row.error_count,
    started_at: row.started_at,
    completed_at: row.completed_at,
    created_at: row.created_at,
    metadata: row.metadata ?? {},
  }
}

export function mapReview(row: ReviewRow): ReviewItem {
  return {
    id: row.id,
    reason: row.reason,
    entity_type: row.entity_type,
    entity_id: row.entity_id,
    note: row.note,
    created_at: row.created_at,
    resolved: row.resolved,
  }
}

export function mapActivity(row: ActivityRow): ActivityLog {
  return {
    id: row.id,
    action_type: row.action_type,
    entity_type: row.entity_type,
    entity_id: row.entity_id,
    description: row.description,
    metadata: row.metadata ?? {},
    actor_id: row.actor_id ?? null,
    created_at: row.created_at,
  }
}

export function parseNamingRules(value: unknown): NamingRules {
  const v = (value ?? {}) as Partial<NamingRules>
  return {
    template: typeof v.template === "string" ? v.template : "{company}__{date}__{event}__{sequence}",
    sequencePadding:
      typeof v.sequencePadding === "number"
        ? Math.min(8, Math.max(1, Math.trunc(v.sequencePadding)))
        : 4,
    includeInstructor: Boolean(v.includeInstructor),
  }
}
