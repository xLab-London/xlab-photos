import "server-only";

import { scopedQuery } from "@/lib/db/pool";
import { createDataClient } from "@/lib/db/data";
import type { ReviewItem, ReviewReason } from "@/lib/types";
import { mapReview, type ReviewRow } from "@/lib/repositories/mappers";
import type { EventRecord } from "@/lib/types";
import { listFieldDefinitions } from "@/lib/repositories/fields";
import { fieldValueIsPresent, parseFieldValue } from "@/lib/fields/validation";

export async function listReviews(limit = 100): Promise<ReviewItem[]> {
  const db = await createDataClient();
  const { data, error } = await db
    .from("review_items")
    .select("*")
    .eq("resolved", false)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return ((data ?? []) as ReviewRow[]).map(mapReview);
}

export async function createReviewItem(input: {
  reason: ReviewReason;
  entity_type: "asset" | "event";
  entity_id: string;
  note: string;
}): Promise<ReviewItem> {
  const db = await createDataClient();
  const { data, error } = await db
    .from("review_items")
    .insert({
      reason: input.reason,
      entity_type: input.entity_type,
      entity_id: input.entity_id,
      note: input.note,
      resolved: false,
    })
    .select("*")
    .single();
  if (error) throw error;
  return mapReview(data as ReviewRow);
}

export async function resolveReview(id: string): Promise<void> {
  const db = await createDataClient();
  const { error } = await db
    .from("review_items")
    .update({ resolved: true, resolved_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw error;
}

export async function ensureEventReviewItems(
  event: EventRecord,
): Promise<void> {
  const fields = await listFieldDefinitions("event");
  const missing: string[] = [];
  for (const field of fields.filter((f) => f.required)) {
    const raw =
      field.key === "company"
        ? event.company
        : field.key === "instructor"
          ? event.instructor
          : event.field_values?.[field.key];
    try {
      if (
        !fieldValueIsPresent(
          parseFieldValue(field.fieldType, raw, field.options),
        )
      )
        missing.push(field.label);
    } catch {
      missing.push(field.label);
    }
  }
  const checks: Array<{ reason: ReviewReason; ok: boolean; note: string }> = [
    {
      reason: "missing_required_field",
      ok: missing.length === 0,
      note: missing.join(", "),
    },
    {
      reason: "missing_event_name",
      ok: Boolean(event.event_name?.trim()),
      note: "Event name is missing",
    },
  ];
  const db = await createDataClient();
  for (const check of checks) {
    const { data } = await db
      .from("review_items")
      .select("id")
      .eq("entity_type", "event")
      .eq("entity_id", event.id)
      .eq("reason", check.reason)
      .eq("resolved", false)
      .maybeSingle();

    if (check.ok) {
      if (data?.id) await resolveReview(data.id as string);
      continue;
    }
    if (data) continue;
    await createReviewItem({
      reason: check.reason,
      entity_type: "event",
      entity_id: event.id,
      note: check.note,
    });
  }
}

export type ReviewCategory = "all" | "technical" | "metadata" | "history";
export async function listReviewsPage(
  page = 1,
  category: ReviewCategory = "all",
  reason: ReviewReason | "all" = "all",
) {
  const db = await createDataClient();
  const p = Math.max(1, Math.trunc(page) || 1),
    pageSize = 50;
  const params: unknown[] = [];
  let where = "WHERE NOT r.resolved";
  if (category !== "all") {
    params.push(category);
    where += ` AND private.review_category(r.reason::text,r.entity_type::text,r.entity_id)=$${params.length}`;
  }
  if (reason !== "all") {
    params.push(reason);
    where += ` AND r.reason::text=$${params.length}`;
  }
  const count = await scopedQuery(
    db.context,
    `SELECT count(*)::int AS total FROM review_items r ${where}`,
    params,
  );
  const rows = await scopedQuery(
    db.context,
    `SELECT r.*, private.review_category(r.reason::text,r.entity_type::text,r.entity_id) AS category, CASE WHEN r.entity_type='asset' THEN EXISTS(SELECT 1 FROM assets a WHERE a.id=r.entity_id) ELSE EXISTS(SELECT 1 FROM events e WHERE e.id=r.entity_id) END AS target_exists FROM review_items r ${where} ORDER BY r.created_at DESC,r.id LIMIT 50 OFFSET $${params.length + 1}`,
    [...params, (p - 1) * pageSize],
  );
  return {
    items: rows.rows.map((r) => ({
      ...mapReview(r as ReviewRow),
      category: r.category as ReviewCategory,
      targetExists: Boolean(r.target_exists),
    })),
    total: count.rows[0].total as number,
    page: p,
    pageSize,
  };
}
export async function countReviews(): Promise<number> {
  const db = await createDataClient();
  const { count, error } = await db
    .from("review_items")
    .select("*", { count: "exact", head: true })
    .eq("resolved", false);
  if (error) throw error;
  return count ?? 0;
}

export async function ensureAssetReviewItems(assetId: string) {
  const { getAssetById } = await import("@/lib/repositories/assets");
  const asset = await getAssetById(assetId);
  if (!asset) return;
  const fields = await listFieldDefinitions("asset"),
    db = await createDataClient();
  const missing = fields
    .filter((f) => f.required)
    .filter((f) => {
      try {
        return !fieldValueIsPresent(
          parseFieldValue(
            f.fieldType,
            f.fieldType === "multi_select"
              ? JSON.parse(asset.field_values?.[f.key] ?? "[]")
              : asset.field_values?.[f.key],
            f.options,
          ),
        );
      } catch {
        return true;
      }
    });
  const note = missing.map((f) => f.label).join(", ");
  const { data, error } = await db
    .from("review_items")
    .select("id")
    .eq("entity_type", "asset")
    .eq("entity_id", assetId)
    .eq("reason", "missing_required_field")
    .eq("resolved", false)
    .maybeSingle();
  if (error) throw error;
  if (!missing.length) {
    if (data) await resolveReview(data.id);
    return;
  }
  if (data) {
    const result = await db
      .from("review_items")
      .update({ note })
      .eq("id", data.id);
    if (result.error) throw result.error;
  } else
    await createReviewItem({
      entity_type: "asset",
      entity_id: assetId,
      reason: "missing_required_field",
      note,
    });
}

/** A newly required field immediately surfaces existing incomplete records. */
export async function reconcileRequiredReviews(kind: "asset" | "event") {
  const db = await createDataClient(),
    table = kind === "asset" ? "assets" : "events";
  await (
    await import("@/lib/db/pool")
  ).withTenant(db.context, async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
      db.context.workspaceId + ":required-reviews",
    ]);
    await c.query(
      `INSERT INTO review_items(workspace_id,reason,entity_type,entity_id,note) SELECT $1,'missing_required_field','${kind}',e.id,'Required information is missing' FROM ${table} e WHERE private.has_missing_required_fields('${kind}',e.id) AND NOT EXISTS(SELECT 1 FROM review_items r WHERE r.entity_type::text='${kind}' AND r.entity_id=e.id AND r.reason='missing_required_field' AND NOT r.resolved)`,
      [db.context.workspaceId],
    );
  });
}
