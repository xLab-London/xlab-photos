import type {
  ActivityLog,
  Collection,
  EventRecord,
  NamingRules,
  ProcessingJob,
  ReviewItem,
} from "@/lib/types";
import type { FieldDefinition } from "@/lib/repositories/fields";

/** Shared catalog shape loaded on the server and passed into the client provider. */
export interface CatalogData {
  preferences: import("@/lib/archive/preferences").ArchivePreferences;
  events: EventRecord[];
  collections: Collection[];
  tags: string[];
  reviewCount: number;
  reviews: ReviewItem[];
  jobs: ProcessingJob[];
  activity: ActivityLog[];
  namingRules: NamingRules;
  fieldDefinitions: FieldDefinition[];
}

export interface EventListItem {
  event: EventRecord;
  assetCount: number;
  coverAssetId: string | null;
}

export interface DashboardStats {
  photos: number;
  videos: number;
  events: number;
  companies: number;
  missingMetadata: number;
  needsReview: number;
}
