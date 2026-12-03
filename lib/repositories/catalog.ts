import "server-only";

import { isDatabaseConfigured } from "@/lib/platform/config";
import { listEvents } from "@/lib/repositories/events";
import { listCollections } from "@/lib/repositories/collections";
import { listTagNames } from "@/lib/repositories/tags";
import { listReviews, countReviews } from "@/lib/repositories/reviews";
import { listJobs } from "@/lib/repositories/jobs";
import { listActivity } from "@/lib/repositories/activity";
import { listFieldDefinitions } from "@/lib/repositories/fields";
import type { FieldDefinition } from "@/lib/repositories/fields";
import {
  getNamingRules,
  getArchivePreferences,
} from "@/lib/repositories/settings";
import type { CatalogData } from "@/lib/catalog-types";
import type { AccessContext } from "@/lib/auth/types";
import { isAdmin } from "@/lib/auth/types";
import {
  filterCollectionsByIds,
  filterEventsByIds,
  listAccessibleCollectionIds,
  listAccessibleEventIds,
} from "@/lib/auth/permissions";

export type { CatalogData } from "@/lib/catalog-types";

export class ConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigurationError";
  }
}

export async function loadCatalog(): Promise<CatalogData> {
  if (!isDatabaseConfigured()) {
    throw new ConfigurationError(
      "PostgreSQL is not configured. Set DATABASE_URL.",
    );
  }

  const [
    events,
    collections,
    tags,
    reviews,
    jobs,
    activity,
    namingRules,
    fieldDefinitions,
    reviewCount,
    preferences,
  ] = await Promise.all([
    listEvents(),
    listCollections(),
    listTagNames(),
    listReviews(100),
    listJobs(20),
    listActivity(40),
    getNamingRules(),
    listFieldDefinitions(),
    countReviews(),
    getArchivePreferences(),
  ]);

  return {
    events,
    collections,
    tags,
    reviews,
    jobs,
    activity,
    namingRules,
    fieldDefinitions,
    reviewCount,
    preferences,
  };
}

/** Load catalog filtered to the caller's role and collection grants. */
export async function loadCatalogForUser(
  ctx: AccessContext,
): Promise<CatalogData> {
  const full = await loadCatalog();

  if (isAdmin(ctx.profile)) {
    return full;
  }

  const collectionIds = listAccessibleCollectionIds(ctx);
  const collections = filterCollectionsByIds(full.collections, collectionIds);
  const eventIds = await listAccessibleEventIds(ctx);
  const events = filterEventsByIds(full.events, eventIds);

  const visibleTags = new Set(events.flatMap((event) => event.tags));
  return {
    preferences: full.preferences,
    events,
    collections,
    tags: full.tags.filter((tag) => visibleTags.has(tag)),
    reviewCount: 0,
    reviews: [],
    jobs: [],
    activity: [],
    namingRules: full.namingRules,
    fieldDefinitions: full.fieldDefinitions,
  };
}
