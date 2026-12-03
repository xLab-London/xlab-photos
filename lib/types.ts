// xLab Photos archive domain. Binary media is stored independently of PostgreSQL.

export type MediaType = "photo" | "video" | "other";

export type EventStatus = "active" | "archived" | "draft";

export type AssetStatus = "ready" | "pending" | "missing" | "error";

export type JobType =
  | "upload"
  | "thumbnail_generation"
  | "rename"
  | "move"
  | "bulk_rename"
  | "bulk_move"
  | "bulk_metadata_update"
  | "migration_import"
  | "upscale";

export type JobStatus =
  | "queued"
  | "processing"
  | "completed"
  | "completed_with_errors"
  | "failed";

export type ReviewReason =
  | "missing_company"
  | "missing_event_name"
  | "missing_date"
  | "missing_instructor"
  | "filename_conflict"
  | "upload_failed"
  | "storage_object_missing"
  | "import_mapping_problem"
  | "unknown_file_type"
  | "thumbnail_generation_failed"
  | "missing_required_field";

export type ActivityAction =
  | "upload"
  | "rename"
  | "move"
  | "tag_added"
  | "tag_removed"
  | "collection_created"
  | "collection_updated"
  | "event_created"
  | "event_updated"
  | "favourite"
  | "migration_completed"
  | "review_resolved";

export type EntityType = "asset" | "event" | "collection" | "job" | "system";

export type DerivativeType =
  | "thumbnail"
  | "web_optimised"
  | "upscaled_2x"
  | "upscaled_4x";

export interface Tag {
  id: string;
  name: string;
}

export interface EventRecord {
  id: string;
  company: string;
  event_name: string;
  start_date: string | null;
  end_date: string | null;
  date_display: string;
  year: number | null;
  instructor: string | null;
  details: string | null;
  status: EventStatus;
  // Direct tags applied to the event; inherited by all assets in the event.
  tags: string[];
  /** Resolved custom-field display values keyed by field key. */
  field_values: Record<string, string | null>;
  created_at: string;
  updated_at: string;
  legacy_source: "google_drive" | null;
  legacy_source_id: string | null;
  legacy_source_path: string | null;
}

export interface Asset {
  field_values?: Record<string, string | null>;
  deleted_at?: string | null;
  id: string;
  event_id: string | null;
  // Physical storage location. This is an implementation detail — never
  // shown to the user and never renamed when Event metadata changes.
  storage_bucket: string;
  storage_path: string;
  original_filename: string;
  // Human-facing, regenerable name. Used for downloads and display; safe to
  // change freely without touching the underlying storage object.
  display_filename: string;
  mime_type: string;
  media_type: MediaType;
  file_extension: string;
  file_size: number;
  width: number | null;
  height: number | null;
  duration: number | null;
  // Resolved at read time via signed URL / image transform — not stored in PG.
  thumbnail_url: string | null;
  is_favourite: boolean;
  status: AssetStatus;
  // Event-local sequence used for display_filename generation.
  sequence_number: number;
  // Direct tags applied to this asset (in addition to inherited event tags).
  tags: string[];
  collection_ids: string[];
  created_at: string;
  updated_at: string;
  // Phase 2 placeholders — kept nullable so future features drop in cleanly.
  parent_asset_id: string | null;
  derivative_type: DerivativeType | null;
  ai_description: string | null;
  ai_processed_at: string | null;
  // Migration audit fields only. Never used as a runtime primary identifier.
  legacy_source: "google_drive" | null;
  legacy_source_id: string | null;
  legacy_source_path: string | null;
}

// Derived media (thumbnails, web-optimised copies, future upscales). An
// upscale MUST create a new derivative row — it must never overwrite the
// original asset.
export interface AssetDerivative {
  id: string;
  asset_id: string;
  type: DerivativeType;
  storage_bucket: string;
  storage_path: string;
  mime_type: string;
  file_size: number;
  width: number | null;
  height: number | null;
  created_at: string;
}

export interface Collection {
  id: string;
  name: string;
  description: string | null;
  cover_asset_id: string | null;
  asset_ids: string[];
  created_at: string;
  updated_at: string;
}

export interface ProcessingJob {
  id: string;
  type: JobType;
  status: JobStatus;
  progress_current: number;
  progress_total: number;
  error_count: number;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  metadata: Record<string, unknown>;
}

export interface ReviewItem {
  id: string;
  reason: ReviewReason;
  entity_type: "asset" | "event";
  entity_id: string;
  note: string;
  created_at: string;
  resolved: boolean;
}

export interface ActivityLog {
  id: string;
  action_type: ActivityAction;
  entity_type: EntityType;
  entity_id: string | null;
  description: string;
  metadata: Record<string, unknown>;
  actor_id: string | null;
  created_at: string;
}

export interface NamingRules {
  template: string;
  sequencePadding: number;
  includeInstructor: boolean;
}
