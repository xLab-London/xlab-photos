import "server-only";

import { createDataClient } from "@/lib/db/data";
import { loadFieldValues } from "@/lib/repositories/fields";
import { withTenant, scopedQuery } from "@/lib/db/pool";
import { storageProvider } from "@/lib/storage/provider";
import { UPLOAD_CONFIG } from "@/lib/config";
import type { FilterParams } from "@/lib/data/filter";
import type { Asset, NamingRules } from "@/lib/types";
import { generateDisplayFilename } from "@/lib/assets";
import { getExtension } from "@/lib/naming";
import { buildOriginalPath, STORAGE_BUCKET } from "@/lib/storage/paths";
import { requireWorkspaceId } from "@/lib/workspace";
import { allocateSequences, getEventById } from "@/lib/repositories/events";
import { loadAssetTagMap } from "@/lib/repositories/tags";
import { mapAsset, type AssetRow } from "@/lib/repositories/mappers";
import {
  getNamingRules,
  getArchivePreferences,
} from "@/lib/repositories/settings";

async function loadCollectionMap(
  assetIds: string[],
): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>();
  if (assetIds.length === 0) return map;
  const db = await createDataClient();
  const { data, error } = await db
    .from("collection_assets")
    .select("asset_id, collection_id")
    .in("asset_id", assetIds);
  if (error) throw error;
  for (const row of data ?? []) {
    const list = map.get(row.asset_id) ?? [];
    list.push(row.collection_id);
    map.set(row.asset_id, list);
  }
  return map;
}

async function favouriteIdSet(assetIds: string[]): Promise<Set<string>> {
  if (assetIds.length === 0) return new Set();
  try {
    const { getAccessContext } = await import("@/lib/auth/session");
    const ctx = await getAccessContext();
    if (!ctx) return new Set();
    const db = await createDataClient();
    const { data, error } = await db
      .from("asset_favourites")
      .select("asset_id")
      .eq("user_id", ctx.profile.id)
      .in("asset_id", assetIds);
    if (error) return new Set();
    return new Set((data ?? []).map((row) => row.asset_id as string));
  } catch {
    return new Set();
  }
}

async function hydrateAssets(rows: AssetRow[]): Promise<Asset[]> {
  const ids = rows.map((r) => r.id);
  const [tags, collections, favourites, fields] = await Promise.all([
    loadAssetTagMap(ids),
    loadCollectionMap(ids),
    favouriteIdSet(ids),
    loadFieldValues("asset", ids),
  ]);
  return rows.map((r) => ({
    ...mapAsset(
      { ...r, is_favourite: favourites.has(r.id) },
      tags.get(r.id) ?? [],
      collections.get(r.id) ?? [],
      null,
    ),
    field_values: fields.get(r.id) ?? {},
    deleted_at:
      (r as AssetRow & { deleted_at?: string | null }).deleted_at ?? null,
  }));
}

export async function getAssetById(
  id: string,
  includeDeleted = false,
): Promise<Asset | null> {
  const db = await createDataClient();
  let query = db.from("assets").select("*").eq("id", id);
  if (!includeDeleted) query = query.is("deleted_at", null);
  const { data, error } = await query.maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const [asset] = await hydrateAssets([data as AssetRow]);
  return asset ?? null;
}

export async function getAssetByLegacySourceId(
  legacySourceId: string,
): Promise<Asset | null> {
  const db = await createDataClient();
  const { data, error } = await db
    .from("assets")
    .select("*")
    .eq("legacy_source", "google_drive")
    .eq("legacy_source_id", legacySourceId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const [asset] = await hydrateAssets([data as AssetRow]);
  return asset ?? null;
}

export async function getAssetsByIds(ids: string[]): Promise<Asset[]> {
  if (ids.length === 0) return [];
  const db = await createDataClient();
  const { data, error } = await db.from("assets").select("*").in("id", ids);
  if (error) throw error;
  return hydrateAssets((data ?? []) as AssetRow[]);
}

export interface AssetPage {
  assets: Asset[];
  total: number;
  page: number;
  pageSize: number;
}

function applyAssetFilters(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  query: any,
  filters: FilterParams,
) {
  if (filters.event) query = query.eq("event_id", filters.event);
  if (filters.type) query = query.eq("media_type", filters.type);
  if (filters.q) {
    const q = filters.q.replace(/%/g, "\\%");
    query = query.or(
      `display_filename.ilike.%${q}%,original_filename.ilike.%${q}%`,
    );
  }
  return query;
}

export async function listAssetsPage(args: {
  filters?: FilterParams;
  page?: number;
  pageSize?: number;
  eventId?: string;
  collectionId?: string;
  /** When set, only assets in these collections are returned. "all" = unrestricted. */
  scopeCollectionIds?: string[] | "all";
  /** When set (non-null), further restrict to this asset id set. null = unrestricted. */
  scopeAssetIds?: string[] | null;
}): Promise<AssetPage> {
  const page = Math.max(1, Math.trunc(args.page ?? 1)),
    pageSize = Math.min(
      200,
      Math.max(1, Math.trunc(args.pageSize ?? UPLOAD_CONFIG.galleryPageSize)),
    );
  const filters = { ...args.filters },
    db = await createDataClient(),
    preferences = await getArchivePreferences();
  const params: unknown[] = [];
  const bind = (v: unknown) => {
    params.push(v);
    return `$${params.length}`;
  };
  const where = ["a.deleted_at IS NULL"];
  const eq = (column: string, value: unknown) =>
    where.push(`${column}=${bind(value)}`);
  if (args.eventId || filters.event)
    eq("a.event_id", args.eventId || filters.event);
  if (filters.type) eq("a.media_type", filters.type);
  if (args.scopeAssetIds)
    where.push(`a.id=ANY(${bind(args.scopeAssetIds)}::uuid[])`);
  if (args.scopeCollectionIds && args.scopeCollectionIds !== "all")
    where.push(
      `EXISTS(SELECT 1 FROM collection_assets ca WHERE ca.asset_id=a.id AND ca.collection_id=ANY(${bind(args.scopeCollectionIds)}::uuid[]))`,
    );
  if (args.collectionId || filters.collection)
    where.push(
      `EXISTS(SELECT 1 FROM collection_assets ca WHERE ca.asset_id=a.id AND ca.collection_id=${bind(args.collectionId || filters.collection)}::uuid)`,
    );
  if (
    preferences.eventsEnabled &&
    (filters.company || filters.instructor || filters.year)
  ) {
    const e = ["e.id=a.event_id"];
    if (filters.company) e.push(`e.company=${bind(filters.company)}`);
    if (filters.instructor) e.push(`e.instructor=${bind(filters.instructor)}`);
    if (filters.year) e.push(`e.year=${bind(Number(filters.year))}`);
    where.push(`EXISTS(SELECT 1 FROM events e WHERE ${e.join(" AND ")})`);
  }
  if (filters.uploadedAfter) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(filters.uploadedAfter))
      throw new Error("Invalid date");
    where.push(`a.created_at>=${bind(filters.uploadedAfter)}::date`);
  }
  if (filters.uploadedBefore) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(filters.uploadedBefore))
      throw new Error("Invalid date");
    where.push(
      `a.created_at<${bind(filters.uploadedBefore)}::date+interval '1 day'`,
    );
  }
  if (filters.favourite === "1")
    where.push(
      `EXISTS(SELECT 1 FROM asset_favourites f WHERE f.asset_id=a.id AND f.user_id=${bind(db.context.userId)}::uuid)`,
    );
  if (filters.tag) {
    const tag = bind(filters.tag);
    where.push(
      `(EXISTS(SELECT 1 FROM asset_tags x JOIN tags t ON t.id=x.tag_id WHERE x.asset_id=a.id AND t.name=${tag}) OR EXISTS(SELECT 1 FROM event_tags x JOIN tags t ON t.id=x.tag_id WHERE x.event_id=a.event_id AND t.name=${tag}))`,
    );
  }
  if (filters.review === "1")
    where.push(
      `EXISTS(SELECT 1 FROM review_items r WHERE NOT r.resolved AND private.review_category(r.reason::text,r.entity_type::text,r.entity_id)<>'history' AND ((r.entity_type='asset' AND r.entity_id=a.id) OR (r.entity_type='event' AND r.entity_id=a.event_id)))`,
    );
  if (filters.q) {
    const term = bind("%" + filters.q.replace(/[\\%_]/g, "\\$&") + "%");
    const search = [
      `a.display_filename ILIKE ${term}`,
      `a.original_filename ILIKE ${term}`,
      `EXISTS(SELECT 1 FROM asset_tags x JOIN tags t ON t.id=x.tag_id WHERE x.asset_id=a.id AND t.name ILIKE ${term})`,
      `EXISTS(SELECT 1 FROM event_tags x JOIN tags t ON t.id=x.tag_id WHERE x.event_id=a.event_id AND t.name ILIKE ${term})`,
      `EXISTS(SELECT 1 FROM collection_assets x JOIN collections c ON c.id=x.collection_id WHERE x.asset_id=a.id AND c.name ILIKE ${term})`,
      `EXISTS(SELECT 1 FROM custom_field_values v JOIN custom_field_definitions d ON d.id=v.field_id WHERE d.filterable AND ((v.entity_type='asset' AND v.entity_id=a.id)${preferences.eventsEnabled ? " OR (v.entity_type='event' AND v.entity_id=a.event_id)" : ""}) AND coalesce(v.value_text,v.value_number::text,v.value_date::text,v.value_boolean::text) ILIKE ${term})`,
    ];
    if (preferences.eventsEnabled)
      search.push(
        `EXISTS(SELECT 1 FROM events e WHERE e.id=a.event_id AND (e.company ILIKE ${term} OR e.event_name ILIKE ${term} OR e.instructor ILIKE ${term}))`,
      );
    where.push("(" + search.join(" OR ") + ")");
  }
  if (filters.field && filters.fieldValue !== undefined) {
    const { listFieldDefinitions } = await import("@/lib/repositories/fields");
    const field = (await listFieldDefinitions()).find(
      (f) =>
        f.id === filters.field &&
        f.filterable &&
        (f.entityType === "asset" || preferences.eventsEnabled),
    );
    if (!field) throw new Error("Field is not filterable");
    const { parseFieldValue } = await import("@/lib/fields/validation");
    const v = parseFieldValue(
      field.fieldType,
      filters.fieldValue,
      field.options,
    );
    const column =
      field.fieldType === "number"
        ? "value_number"
        : field.fieldType === "date"
          ? "value_date"
          : field.fieldType === "boolean"
            ? "value_boolean"
            : "value_text";
    const value =
      field.fieldType === "number"
        ? v.value_number
        : field.fieldType === "date"
          ? v.value_date
          : field.fieldType === "boolean"
            ? v.value_boolean
            : v.value_text;
    const pred = field.fieldType.endsWith("select")
      ? `EXISTS(SELECT 1 FROM custom_field_value_options vo JOIN custom_field_options o ON o.id=vo.option_id WHERE vo.value_id=v.id AND o.value=${bind(filters.fieldValue)})`
      : `v.${column}=${bind(value)}`;
    where.push(
      `EXISTS(SELECT 1 FROM custom_field_values v WHERE v.field_id=${bind(field.id)}::uuid AND v.entity_id=${field.entityType === "asset" ? "a.id" : "a.event_id"} AND ${pred})`,
    );
  }
  const predicate = where.join(" AND ");
  const result = await withTenant(db.context, async (client) => {
    const total = Number(
      (
        await client.query(
          `SELECT count(*) AS total FROM assets a WHERE ${predicate}`,
          params,
        )
      ).rows[0].total,
    );
    const data = await client.query(
      `SELECT a.* FROM assets a WHERE ${predicate} ORDER BY a.created_at DESC,a.id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, pageSize, (page - 1) * pageSize],
    );
    return { rows: data.rows as AssetRow[], total };
  });
  return {
    assets: await hydrateAssets(result.rows),
    total: result.total,
    page,
    pageSize,
  };
}

export async function setFavourite(
  ids: string[],
  value: boolean,
  userId: string,
): Promise<void> {
  if (ids.length === 0) return;
  const db = await createDataClient();
  if (value) {
    const { error } = await db.from("asset_favourites").upsert(
      ids.map((asset_id) => ({ asset_id, user_id: userId })),
      { onConflict: "asset_id,user_id", ignoreDuplicates: true },
    );
    if (error) throw error;
    return;
  }
  const { error } = await db
    .from("asset_favourites")
    .delete()
    .eq("user_id", userId)
    .in("asset_id", ids);
  if (error) throw error;
}

export async function renameAsset(
  id: string,
  displayFilename: string,
): Promise<Asset> {
  const db = await createDataClient();
  const { error } = await db
    .from("assets")
    .update({ display_filename: displayFilename })
    .eq("id", id);
  if (error) throw error;
  const asset = await getAssetById(id);
  if (!asset) throw new Error("Asset not found after rename");
  return asset;
}

export async function bulkRename(
  ids: string[],
  rules?: NamingRules,
): Promise<number> {
  if (ids.length === 0) return 0;
  const assets = await getAssetsByIds(ids);
  const naming = rules ?? (await getNamingRules());
  const db = await createDataClient();
  let renamed = 0;
  const seqByEvent = new Map<string, number>();

  for (const asset of assets) {
    const event = asset.event_id ? await getEventById(asset.event_id) : null;
    if (!event) continue;
    const next = (seqByEvent.get(event.id) ?? 0) + 1;
    seqByEvent.set(event.id, next);
    const name = generateDisplayFilename({
      event,
      sequence: asset.sequence_number,
      extension: getExtension(asset.display_filename) || asset.file_extension,
      rules: naming,
    });
    const { error } = await db
      .from("assets")
      .update({ display_filename: name })
      .eq("id", asset.id);
    if (error) throw error;
    renamed++;
  }
  return renamed;
}

export async function moveAssets(
  ids: string[],
  targetEventId: string,
  regenerateFilenames = true,
): Promise<Asset[]> {
  const target = await getEventById(targetEventId);
  if (!target) throw new Error("Target event not found");
  const assets = await getAssetsByIds(ids);
  if (assets.length === 0) return [];

  const sequences = await allocateSequences(targetEventId, assets.length);
  const naming = await getNamingRules();
  const preferences = await getArchivePreferences();
  const db = await createDataClient();
  const updated: Asset[] = [];

  for (let i = 0; i < assets.length; i++) {
    const asset = assets[i];
    const sequence = sequences[i];
    const patch: Record<string, unknown> = {
      event_id: targetEventId,
      sequence_number: sequence,
    };
    if (regenerateFilenames && preferences.namingMode === "template") {
      patch.display_filename = generateDisplayFilename({
        event: target,
        sequence,
        extension: getExtension(asset.display_filename) || asset.file_extension,
        rules: naming,
      });
    }
    const { error } = await db.from("assets").update(patch).eq("id", asset.id);
    if (error) throw error;
    const refreshed = await getAssetById(asset.id);
    if (refreshed) updated.push(refreshed);
  }
  return updated;
}

export interface PendingUploadInput {
  clientId?: string;
  originalFilename: string;
  mimeType: string;
  fileSize: number;
}

export interface PreparedUpload {
  clientId?: string;
  asset: Asset;
  signedUploadUrl: string;
  token: string;
  path: string;
}

export async function prepareUploads(
  eventId: string | null,
  files: PendingUploadInput[],
): Promise<PreparedUpload[]> {
  const event = eventId ? await getEventById(eventId) : null;
  if (eventId && !event) throw new Error("Event not found");
  const db = await createDataClient(),
    storage = storageProvider(),
    workspaceId = await requireWorkspaceId();
  const [naming, preferences] = await Promise.all([
    getNamingRules(),
    getArchivePreferences(),
  ]);
  const results: PreparedUpload[] = [];
  for (const file of files) {
    const clientId = file.clientId ?? crypto.randomUUID(),
      extension = getExtension(file.originalFilename) || "jpg";
    const row = await withTenant(db.context, async (c) => {
      await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
        workspaceId + clientId,
      ]);
      const old = (
        await c.query(
          "SELECT * FROM assets WHERE upload_client_id=$1 FOR UPDATE",
          [clientId],
        )
      ).rows[0] as AssetRow | undefined;
      if (old) {
        if (
          old.original_filename !== file.originalFilename ||
          old.file_size !== file.fileSize ||
          old.mime_type !== file.mimeType ||
          old.event_id !== eventId ||
          (old as AssetRow & { deleted_at?: string }).deleted_at
        )
          throw new Error("Upload identity does not match this file");
        return old;
      }
      const id = crypto.randomUUID(),
        sequence = eventId
          ? (
              await c.query(
                "SELECT public.allocate_event_sequences($1,1) AS numbers",
                [eventId],
              )
            ).rows[0].numbers[0]
          : 1;
      const display =
        event && preferences.namingMode === "template"
          ? generateDisplayFilename({
              event,
              sequence,
              extension,
              rules: naming,
            })
          : file.originalFilename;
      const r = await c.query(
        `INSERT INTO assets(id,workspace_id,upload_client_id,event_id,storage_bucket,storage_path,original_filename,display_filename,mime_type,media_type,file_extension,file_size,status,sequence_number) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'pending',$13) RETURNING *`,
        [
          id,
          workspaceId,
          clientId,
          eventId,
          STORAGE_BUCKET,
          buildOriginalPath(id, extension, workspaceId),
          file.originalFilename,
          display,
          file.mimeType,
          file.mimeType.startsWith("video/") ? "video" : "photo",
          extension,
          file.fileSize,
          sequence,
        ],
      );
      return r.rows[0] as AssetRow;
    });
    const [asset] = await hydrateAssets([row]);
    results.push({
      clientId,
      asset,
      signedUploadUrl:
        asset.status === "ready"
          ? ""
          : await storage.signedWrite(
              asset.storage_path,
              asset.file_size,
              asset.mime_type,
            ),
      token: "",
      path: asset.storage_path,
    });
  }
  return results;
}

export async function finalizeUpload(
  assetId: string,
  ok: boolean,
  errorMessage?: string,
): Promise<Asset | null> {
  const db = await createDataClient();
  const storage = storageProvider();
  const current = await getAssetById(assetId);
  if (!current) return null;
  if (current.status === "ready") {
    await (
      await import("@/lib/repositories/reviews")
    ).ensureAssetReviewItems(assetId);
    return current;
  }
  if (!ok) {
    const asset = current;
    if (asset) {
      await storage.remove(asset.storage_path).catch(() => undefined);
      await db.from("assets").delete().eq("id", assetId);
      const { createReviewItem } = await import("@/lib/repositories/reviews");
      await createReviewItem({
        reason: "upload_failed",
        entity_type: "asset",
        entity_id: assetId,
        note: errorMessage ?? "Upload failed",
      }).catch(() => undefined);
    }
    return null;
  }

  // Verify object exists
  const asset = await getAssetById(assetId);
  if (!asset) return null;
  const object = await storage.head(asset.storage_path);
  const exists = object && object.size === asset.file_size;
  if (!exists) {
    await db.from("assets").update({ status: "missing" }).eq("id", assetId);
    const { createReviewItem } = await import("@/lib/repositories/reviews");
    await createReviewItem({
      reason: "storage_object_missing",
      entity_type: "asset",
      entity_id: assetId,
      note: "Storage object missing after upload",
    });
    throw new Error("Storage object missing after upload");
  }

  await withTenant(db.context, async (client) => {
    await client.query("UPDATE assets SET status='ready' WHERE id=$1", [
      assetId,
    ]);
    await client.query(
      "INSERT INTO media_outbox(asset_id,operation) VALUES($1,'thumbnail') ON CONFLICT(asset_id,operation) DO NOTHING",
      [assetId],
    );
  });
  await (
    await import("@/lib/repositories/reviews")
  ).ensureAssetReviewItems(assetId);
  return getAssetById(assetId);
}

export async function abortPendingUpload(assetId: string): Promise<void> {
  const asset = await getAssetById(assetId);
  if (!asset || asset.status === "ready") return;
  const storage = storageProvider();
  const db = await createDataClient();
  await storage.remove(asset.storage_path);
  const removed = await db.from("assets").delete().eq("id", assetId);
  if (removed.error) throw removed.error;
}
