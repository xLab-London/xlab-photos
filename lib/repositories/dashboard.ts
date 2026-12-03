import "server-only";

import { withTenant } from "@/lib/db/pool";
import { createDataClient } from "@/lib/db/data";

import type { DashboardStats } from "@/lib/catalog-types";

export type { DashboardStats } from "@/lib/catalog-types";

export async function getDashboardStats(): Promise<DashboardStats> {
  const db = await createDataClient();

  const missing = await withTenant(db.context, async (c) => {
    const r = await c.query(
      `SELECT (SELECT count(*) FROM events e WHERE private.has_missing_required_fields('event',e.id))+(SELECT count(*) FROM assets a WHERE private.has_missing_required_fields('asset',a.id)) AS count`,
    );
    return Number(r.rows[0].count);
  });
  const [
    { count: photos, error: photoError },
    { count: videos, error: videoError },
    { count: events, error: eventError },
    { data: companyRows, error: companyError },
    { count: needsReview, error: reviewError },
  ] = await Promise.all([
    db
      .from("assets")
      .is("deleted_at", null)
      .select("*", { count: "exact", head: true })
      .eq("media_type", "photo"),
    db
      .from("assets")
      .is("deleted_at", null)
      .select("*", { count: "exact", head: true })
      .eq("media_type", "video"),
    db.from("events").select("*", { count: "exact", head: true }),
    db.from("events").select("company"),
    db
      .from("review_items")
      .select("*", { count: "exact", head: true })
      .eq("resolved", false),
  ]);

  if (photoError) throw photoError;
  if (videoError) throw videoError;
  if (eventError) throw eventError;
  if (companyError) throw companyError;
  if (reviewError) throw reviewError;

  const companies = new Set((companyRows ?? []).map((r) => r.company as string))
    .size;

  return {
    photos: photos ?? 0,
    videos: videos ?? 0,
    events: events ?? 0,
    companies,
    missingMetadata: missing,
    needsReview: needsReview ?? 0,
  };
}

/** Dashboard stats limited to a set of accessible asset IDs (standard users). */
export async function getDashboardStatsScoped(
  assetIds: string[] | null,
): Promise<DashboardStats> {
  if (assetIds === null) return getDashboardStats();
  if (assetIds.length === 0) {
    return {
      photos: 0,
      videos: 0,
      events: 0,
      companies: 0,
      missingMetadata: 0,
      needsReview: 0,
    };
  }

  const db = await createDataClient();
  const { data, error } = await db
    .from("assets")
    .is("deleted_at", null)
    .select("id, media_type, event_id")
    .in("id", assetIds);
  if (error) throw error;

  let photos = 0;
  let videos = 0;
  const eventIds = new Set<string>();
  for (const row of data ?? []) {
    if (row.media_type === "photo") photos += 1;
    if (row.media_type === "video") videos += 1;
    if (row.event_id) eventIds.add(row.event_id as string);
  }

  let companies = 0;
  if (eventIds.size > 0) {
    const { data: events, error: eventError } = await db
      .from("events")
      .select("company")
      .in("id", Array.from(eventIds));
    if (eventError) throw eventError;
    companies = new Set((events ?? []).map((e) => e.company as string)).size;
  }

  return {
    photos,
    videos,
    events: eventIds.size,
    companies,
    missingMetadata: 0,
    needsReview: 0,
  };
}
