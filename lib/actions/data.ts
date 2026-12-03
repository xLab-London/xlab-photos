"use server";

import { revalidatePath } from "next/cache";
import { isDatabaseConfigured } from "@/lib/platform/config";
import {
  ConfigurationError,
  loadCatalogForUser,
} from "@/lib/repositories/catalog";
import * as eventsRepo from "@/lib/repositories/events";
import * as assetsRepo from "@/lib/repositories/assets";
import * as tagsRepo from "@/lib/repositories/tags";
import * as collectionsRepo from "@/lib/repositories/collections";
import * as reviewsRepo from "@/lib/repositories/reviews";
import * as activityRepo from "@/lib/repositories/activity";
import * as jobsRepo from "@/lib/repositories/jobs";
import * as settingsRepo from "@/lib/repositories/settings";
import * as dashboardRepo from "@/lib/repositories/dashboard";
import { validateUploadFile, normalizeMime } from "@/lib/upload/validation";
import type { FilterParams } from "@/lib/data/filter";
import type { Asset, Collection, EventRecord, NamingRules } from "@/lib/types";
import { requireAdmin, requireSession, AuthError } from "@/lib/auth/session";
import {
  assertAssetAccess,
  assertCollectionAccess,
  listAccessibleCollectionIds,
  listAccessibleEventIds,
  listAccessibleAssetIds,
} from "@/lib/auth/permissions";
import { REVIEW_REASON_LABEL } from "@/lib/labels";
import { isAdmin } from "@/lib/auth/types";

function requireConfigured() {
  if (!isDatabaseConfigured()) {
    throw new ConfigurationError(
      "PostgreSQL is not configured. Set DATABASE_URL.",
    );
  }
}

function revalidateAll() {
  revalidatePath("/", "layout");
}

export async function getCatalogAction() {
  requireConfigured();
  const ctx = await requireSession();
  return loadCatalogForUser(ctx);
}

export async function getDashboardStatsAction() {
  requireConfigured();
  const ctx = await requireSession();
  if (isAdmin(ctx.profile)) {
    return dashboardRepo.getDashboardStats();
  }
  return dashboardRepo.getDashboardStatsScoped(
    await listAccessibleAssetIds(ctx),
  );
}

export async function listEventsWithCountsAction() {
  requireConfigured();
  const ctx = await requireSession();
  const items = await eventsRepo.listEventsWithCounts();
  if (isAdmin(ctx.profile)) return items;
  const eventIds = await listAccessibleEventIds(ctx);
  if (!eventIds || eventIds.length === 0) return [];
  const allow = new Set(eventIds);
  return items.filter((item) => allow.has(item.event.id));
}

export async function listAssetsPageAction(args: {
  filters?: FilterParams;
  page?: number;
  pageSize?: number;
  eventId?: string;
  collectionId?: string;
}) {
  requireConfigured();
  const ctx = await requireSession();
  if (!isAdmin(ctx.profile) && args.filters?.review === "1") {
    const page = Math.max(1, args.page ?? 1);
    const pageSize = args.pageSize ?? 60;
    return { assets: [], total: 0, page, pageSize };
  }
  const scopeCollectionIds = listAccessibleCollectionIds(ctx);

  if (args.collectionId && scopeCollectionIds !== "all") {
    assertCollectionAccess(ctx, args.collectionId, "view");
  }

  return assetsRepo.listAssetsPage({
    ...args,
    scopeCollectionIds,
  });
}

export async function getAssetAction(id: string) {
  requireConfigured();
  const ctx = await requireSession();
  await assertAssetAccess(ctx, id, "view");
  return assetsRepo.getAssetById(id);
}

export async function getNextSequenceAction(eventId: string) {
  requireConfigured();
  await requireAdmin();
  return eventsRepo.getNextSequencePreview(eventId);
}

export async function createEventAction(input: {
  field_values?: Record<string, unknown>;
  company: string;
  event_name: string;
  start_date: string | null;
  end_date: string | null;
  instructor: string | null;
  details: string | null;
  tags: string[];
}): Promise<EventRecord> {
  requireConfigured();
  await requireAdmin();
  if (!(await settingsRepo.getArchivePreferences()).eventsEnabled)
    throw new Error("Enable optional events in Settings first");
  if (!input.event_name.trim()) throw new Error("Event name is required");
  const { listFieldDefinitions, saveFieldValues } =
    await import("@/lib/repositories/fields");
  const { parseFieldValue } = await import("@/lib/fields/validation");
  const fields = await listFieldDefinitions("event");
  for (const field of fields)
    if (input.field_values && field.key in input.field_values)
      parseFieldValue(
        field.fieldType,
        input.field_values[field.key],
        field.options,
      );
  let event = await eventsRepo.createEvent(input);
  if (input.field_values) {
    await saveFieldValues("event", event.id, input.field_values);
    event = (await eventsRepo.getEventById(event.id))!;
  }
  await reviewsRepo.ensureEventReviewItems(event);
  await activityRepo.logActivity({
    action_type: "event_created",
    entity_type: "event",
    entity_id: event.id,
    description: `${event.company} — ${event.event_name} etkinliği oluşturuldu`,
  });
  revalidateAll();
  return event;
}

export async function updateEventAction(
  id: string,
  patch: Partial<EventRecord>,
): Promise<EventRecord> {
  requireConfigured();
  await requireAdmin();
  const event = await eventsRepo.updateEvent(id, {
    company: patch.company,
    event_name: patch.event_name,
    start_date: patch.start_date,
    end_date: patch.end_date,
    instructor: patch.instructor,
    details: patch.details,
    status: patch.status,
    tags: patch.tags,
  });
  await reviewsRepo.ensureEventReviewItems(event);
  await activityRepo.logActivity({
    action_type: "event_updated",
    entity_type: "event",
    entity_id: id,
    description: "Etkinlik bilgileri güncellendi",
  });
  revalidateAll();
  return event;
}

export async function toggleFavouriteAction(id: string): Promise<Asset | null> {
  requireConfigured();
  const ctx = await requireSession();
  await assertAssetAccess(ctx, id, "view");
  const asset = await assetsRepo.getAssetById(id);
  if (!asset) return null;
  await assetsRepo.setFavourite([id], !asset.is_favourite, ctx.profile.id);
  revalidateAll();
  return assetsRepo.getAssetById(id);
}

export async function setFavouriteAction(
  ids: string[],
  value: boolean,
): Promise<void> {
  requireConfigured();
  const ctx = await requireSession();
  for (const id of ids) {
    await assertAssetAccess(ctx, id, "view");
  }
  await assetsRepo.setFavourite(ids, value, ctx.profile.id);
  await activityRepo.logActivity({
    action_type: "favourite",
    entity_type: "asset",
    entity_id: null,
    description: value
      ? `${ids.length} öğe favorilere eklendi`
      : `${ids.length} öğe favorilerden çıkarıldı`,
  });
  revalidateAll();
}

export async function addTagAction(ids: string[], tag: string): Promise<void> {
  requireConfigured();
  await requireAdmin();
  await tagsRepo.addAssetTags(ids, tag);
  await activityRepo.logActivity({
    action_type: "tag_added",
    entity_type: "asset",
    entity_id: null,
    description: `${ids.length} öğeye "${tag}" etiketi eklendi`,
  });
  revalidateAll();
}

export async function removeTagAction(
  ids: string[],
  tag: string,
): Promise<void> {
  requireConfigured();
  await requireAdmin();
  await tagsRepo.removeAssetTags(ids, tag);
  await activityRepo.logActivity({
    action_type: "tag_removed",
    entity_type: "asset",
    entity_id: null,
    description: `${ids.length} öğeden "${tag}" etiketi çıkarıldı`,
  });
  revalidateAll();
}

export async function addToCollectionAction(
  ids: string[],
  collectionId: string,
): Promise<Collection> {
  requireConfigured();
  await requireAdmin();
  const col = await collectionsRepo.addToCollection(ids, collectionId);
  await activityRepo.logActivity({
    action_type: "collection_updated",
    entity_type: "collection",
    entity_id: collectionId,
    description: `${ids.length} öğe "${col.name}" koleksiyonuna eklendi`,
  });
  revalidateAll();
  return col;
}

export async function removeFromCollectionAction(
  ids: string[],
  collectionId: string,
): Promise<void> {
  requireConfigured();
  await requireAdmin();
  await collectionsRepo.removeFromCollection(ids, collectionId);
  revalidateAll();
}

export async function moveAssetsAction(
  ids: string[],
  targetEventId: string,
): Promise<Asset[]> {
  requireConfigured();
  await requireAdmin();
  const updated = await assetsRepo.moveAssets(ids, targetEventId, true);
  const target = await eventsRepo.getEventById(targetEventId);
  await jobsRepo
    .createJob({
      type: ids.length > 1 ? "bulk_move" : "move",
      progressTotal: ids.length,
      metadata: { targetEventId, assetIds: ids },
    })
    .then(async (job) => {
      await jobsRepo.updateJobProgress(job.id, ids.length);
      await jobsRepo.completeJob(job.id, "completed");
    });
  await activityRepo.logActivity({
    action_type: "move",
    entity_type: "asset",
    entity_id: null,
    description: `${ids.length} öğe "${target?.company ?? ""} — ${target?.event_name ?? ""}" etkinliğine taşındı`,
  });
  revalidateAll();
  return updated;
}

export async function renameAssetAction(
  id: string,
  name: string,
): Promise<Asset> {
  requireConfigured();
  await requireAdmin();
  const asset = await assetsRepo.renameAsset(id, name);
  await jobsRepo
    .createJob({
      type: "rename",
      progressTotal: 1,
      metadata: { assetId: id, name },
    })
    .then(async (job) => {
      await jobsRepo.updateJobProgress(job.id, 1);
      await jobsRepo.completeJob(job.id, "completed");
    });
  await activityRepo.logActivity({
    action_type: "rename",
    entity_type: "asset",
    entity_id: id,
    description: `Dosya "${name}" olarak yeniden adlandırıldı`,
  });
  revalidateAll();
  return asset;
}

export async function bulkRenameAction(ids: string[]): Promise<number> {
  requireConfigured();
  await requireAdmin();
  const renamed = await assetsRepo.bulkRename(ids);
  await jobsRepo
    .createJob({
      type: "bulk_rename",
      progressTotal: ids.length,
      metadata: { assetIds: ids },
    })
    .then(async (job) => {
      await jobsRepo.updateJobProgress(job.id, renamed);
      await jobsRepo.completeJob(job.id, "completed");
    });
  await activityRepo.logActivity({
    action_type: "rename",
    entity_type: "asset",
    entity_id: null,
    description: `${ids.length} dosya adlandırma kuralıyla yeniden adlandırıldı`,
  });
  revalidateAll();
  return renamed;
}

export async function createCollectionAction(
  name: string,
  description: string | null,
): Promise<Collection> {
  requireConfigured();
  await requireAdmin();
  const col = await collectionsRepo.createCollection(name, description);
  await activityRepo.logActivity({
    action_type: "collection_created",
    entity_type: "collection",
    entity_id: col.id,
    description: `"${name}" koleksiyonu oluşturuldu`,
  });
  revalidateAll();
  return col;
}

export async function renameCollectionAction(
  id: string,
  name: string,
  description: string | null,
): Promise<Collection> {
  requireConfigured();
  await requireAdmin();
  const col = await collectionsRepo.renameCollection(id, name, description);
  revalidateAll();
  return col;
}

export async function resolveReviewAction(id: string): Promise<void> {
  requireConfigured();
  await requireAdmin();
  await reviewsRepo.resolveReview(id);
  await activityRepo.logActivity({
    action_type: "review_resolved",
    entity_type: "system",
    entity_id: id,
    description: "İnceleme öğesi çözüldü",
  });
  revalidateAll();
}

export async function setNamingRulesAction(
  rules: NamingRules,
): Promise<NamingRules> {
  requireConfigured();
  await requireAdmin();
  const padding = Math.min(
    8,
    Math.max(1, Math.trunc(rules.sequencePadding || 4)),
  );
  const saved = await settingsRepo.setNamingRules({
    ...rules,
    sequencePadding: padding,
  });
  revalidateAll();
  return saved;
}

export interface PrepareUploadResult {
  clientId: string;
  alreadyReady: boolean;
  assetId: string;
  signedUploadUrl: string;
  token: string;
  path: string;
  displayFilename: string;
  originalFilename: string;
  fileSize: number;
  error?: string;
}

export async function prepareUploadsAction(
  eventId: string | null,
  files: Array<{ clientId?: string; name: string; type: string; size: number }>,
): Promise<{
  prepared: PrepareUploadResult[];
  jobId: string | null;
  errors: string[];
}> {
  requireConfigured();
  await requireAdmin();
  const errors: string[] = [];
  const valid: Array<{
    clientId: string;
    originalFilename: string;
    mimeType: string;
    fileSize: number;
  }> = [];

  for (const file of files) {
    const clientId = file.clientId ?? crypto.randomUUID();
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        clientId,
      )
    )
      throw new Error("Invalid upload identity");
    const mime = normalizeMime(file.name, file.type);
    const result = validateUploadFile({
      name: file.name,
      type: mime,
      size: file.size,
    });
    if (!result.ok) {
      errors.push(result.error ?? `${file.name} geçersiz`);
      continue;
    }
    valid.push({
      clientId,
      originalFilename: file.name,
      mimeType: mime,
      fileSize: file.size,
    });
  }

  if (valid.length === 0) {
    return { prepared: [], jobId: null, errors };
  }

  const job = await jobsRepo.createJob({
    type: "upload",
    progressTotal: valid.length,
    metadata: { eventId },
  });

  try {
    const prepared = await assetsRepo.prepareUploads(eventId, valid);
    return {
      prepared: prepared.map((p) => ({
        clientId: p.clientId!,
        alreadyReady: p.asset.status === "ready",
        assetId: p.asset.id,
        signedUploadUrl: p.signedUploadUrl,
        token: p.token,
        path: p.path,
        displayFilename: p.asset.display_filename,
        originalFilename: p.asset.original_filename,
        fileSize: p.asset.file_size,
      })),
      jobId: job.id,
      errors,
    };
  } catch (err) {
    await jobsRepo.completeJob(job.id, "failed", valid.length);
    throw err;
  }
}

export async function finalizeUploadAction(
  assetId: string,
  ok: boolean,
  errorMessage?: string,
): Promise<{ asset: Asset | null; error?: string }> {
  requireConfigured();
  await requireAdmin();
  try {
    const asset = await assetsRepo.finalizeUpload(assetId, ok, errorMessage);
    return { asset };
  } catch (err) {
    return {
      asset: null,
      error: err instanceof Error ? err.message : "Finalize failed",
    };
  }
}

export async function completeUploadBatchAction(args: {
  jobId: string | null;
  eventId: string | null;
  successCount: number;
  errorCount: number;
  eventLabel: string;
}): Promise<void> {
  requireConfigured();
  await requireAdmin();
  if (args.jobId) {
    await jobsRepo.updateJobProgress(
      args.jobId,
      args.successCount,
      args.errorCount,
    );
    await jobsRepo.completeJob(
      args.jobId,
      args.errorCount > 0
        ? args.successCount > 0
          ? "completed_with_errors"
          : "failed"
        : "completed",
      args.errorCount,
    );
  }
  if (args.successCount > 0) {
    await activityRepo.logActivity({
      action_type: "upload",
      entity_type: args.eventId ? "event" : "system",
      entity_id: args.eventId ?? undefined,
      description: `${args.eventLabel}: ${args.successCount} dosya yüklendi`,
    });
  }
  revalidateAll();
}

export async function abortUploadAction(assetId: string): Promise<void> {
  requireConfigured();
  await requireAdmin();
  await assetsRepo.abortPendingUpload(assetId);
}

export async function listFieldDefinitionsAction() {
  requireConfigured();
  await requireSession();
  const { listFieldDefinitions } = await import("@/lib/repositories/fields");
  return listFieldDefinitions();
}

export async function createFieldDefinitionAction(input: {
  entityType: "event" | "asset";
  key: string;
  label: string;
  fieldType:
    "text" | "number" | "date" | "boolean" | "single_select" | "multi_select";
  required?: boolean;
  filterable?: boolean;
  includeInFilename?: boolean;
  options?: Array<{ value: string; label: string }>;
}) {
  requireConfigured();
  await requireAdmin();
  const { createFieldDefinition } = await import("@/lib/repositories/fields");
  const field = await createFieldDefinition(input);
  if (field.required)
    await reviewsRepo.reconcileRequiredReviews(field.entityType);
  revalidateAll();
  return field;
}

export async function saveEventFieldValuesAction(
  eventId: string,
  values: Record<string, unknown>,
) {
  requireConfigured();
  await requireAdmin();
  const { saveFieldValues } = await import("@/lib/repositories/fields");
  await saveFieldValues("event", eventId, values);
  const event = await eventsRepo.getEventById(eventId);
  if (event) await reviewsRepo.ensureEventReviewItems(event);
  revalidateAll();
}

export { AuthError };

export async function listReviewsPageAction(
  page = 1,
  category: "all" | "technical" | "metadata" | "history" = "all",
  reason: import("@/lib/types").ReviewReason | "all" = "all",
) {
  requireConfigured();
  await requireAdmin();
  if (!["all", "technical", "metadata", "history"].includes(category))
    throw new Error("Invalid category");
  if (reason !== "all" && !Object.hasOwn(REVIEW_REASON_LABEL, reason))
    throw new Error("Invalid review reason");
  return reviewsRepo.listReviewsPage(page, category, reason);
}

export async function setArchivePreferencesAction(
  input: import("@/lib/archive/preferences").ArchivePreferences,
) {
  requireConfigured();
  await requireAdmin();
  const result = await settingsRepo.setArchivePreferences(input);
  revalidateAll();
  return result;
}

export async function saveAssetFieldValuesAction(
  assetId: string,
  values: Record<string, unknown>,
) {
  requireConfigured();
  const ctx = await requireAdmin();
  await assertAssetAccess(ctx, assetId, "view");
  const { saveFieldValues } = await import("@/lib/repositories/fields");
  await saveFieldValues("asset", assetId, values);
  await reviewsRepo.ensureAssetReviewItems(assetId);
  revalidateAll();
  return assetsRepo.getAssetById(assetId);
}

export async function getArchiveSummaryAction() {
  const ctx = await requireAdmin(),
    { scopedQuery } = await import("@/lib/db/pool");
  const r = await scopedQuery(
    { userId: ctx.profile.id, workspaceId: ctx.workspaceId! },
    `SELECT w.name,w.plan,(SELECT coalesce(sum(a.file_size),0) FROM assets a) AS bytes,(SELECT count(*) FROM workspace_memberships m WHERE m.workspace_id=w.id) AS members,l.max_members,l.max_storage_bytes FROM workspaces w LEFT JOIN workspace_limits l ON l.workspace_id=w.id WHERE w.id=$1`,
    [ctx.workspaceId],
  );
  return r.rows[0] as {
    name: string;
    plan: string;
    bytes: number;
    members: number;
    max_members: number | null;
    max_storage_bytes: number | null;
  };
}
export async function setArchiveNameAction(name: string) {
  const ctx = await requireAdmin();
  if (!name.trim() || name.trim().length > 100)
    throw new Error("Enter an archive name (1–100 characters)");
  const { scopedQuery } = await import("@/lib/db/pool");
  const r = await scopedQuery(
    { userId: ctx.profile.id, workspaceId: ctx.workspaceId! },
    "UPDATE workspaces SET name=$1 WHERE id=$2",
    [name.trim(), ctx.workspaceId],
  );
  if (!r.rowCount) throw new Error("Workspace unavailable");
  revalidateAll();
}

export async function listTrashAction(page = 1) {
  await requireAdmin();
  return (await import("@/lib/archive/trash")).listTrash(page);
}
export async function trashAssetsAction(ids: string[]) {
  await requireAdmin();
  await (await import("@/lib/archive/trash")).setTrashed(ids, true);
  revalidateAll();
}
export async function restoreAssetsAction(ids: string[]) {
  await requireAdmin();
  await (await import("@/lib/archive/trash")).setTrashed(ids, false);
  revalidateAll();
}
export async function purgeAssetsAction(ids: string[], confirmation: string) {
  await requireAdmin();
  await (await import("@/lib/archive/trash")).purgeTrashed(ids, confirmation);
  revalidateAll();
}

export async function updateFieldFlagsAction(
  id: string,
  patch: { required?: boolean; filterable?: boolean },
) {
  await requireAdmin();
  const { createDataClient } = await import("@/lib/db/data"),
    db = await createDataClient(),
    values: Record<string, boolean> = {};
  for (const key of ["required", "filterable"] as const)
    if (key in patch) {
      if (typeof patch[key] !== "boolean")
        throw new Error("Invalid field flag");
      values[key] = patch[key]!;
    }
  if (!Object.keys(values).length) throw new Error("No field changes");
  const r = await db
    .from("custom_field_definitions")
    .update(values)
    .eq("id", id)
    .select("id,entity_type")
    .single();
  if (r.error) throw r.error;
  if (values.required)
    await reviewsRepo.reconcileRequiredReviews(r.data.entity_type);
  revalidateAll();
}

export async function saveArchiveSettingsAction(input: {
  name: string;
  preferences: import("@/lib/archive/preferences").ArchivePreferences;
  namingRules: NamingRules;
}) {
  const ctx = await requireAdmin(),
    { parseArchivePreferences } = await import("@/lib/archive/preferences"),
    { createDataClient } = await import("@/lib/db/data"),
    { withTenant } = await import("@/lib/db/pool");
  const name = input.name.trim(),
    template = input.namingRules.template.trim();
  if (!name || name.length > 100)
    throw new Error("Enter an archive name (1–100 characters)");
  if (!template || template.length > 500 || /[\\/\x00-\x1f]/.test(template))
    throw new Error(
      "Use a filename template without paths or control characters",
    );
  const preferences = parseArchivePreferences(input.preferences),
    namingRules = {
      ...input.namingRules,
      template,
      sequencePadding: Math.min(
        8,
        Math.max(1, Math.trunc(input.namingRules.sequencePadding || 4)),
      ),
    };
  const db = await createDataClient();
  await withTenant(db.context, async (c) => {
    const current = await c.query("SELECT name FROM workspaces WHERE id=$1", [
      ctx.workspaceId,
    ]);
    if (!current.rowCount) throw new Error("Workspace unavailable");
    if (current.rows[0].name !== name) {
      const changed = await c.query(
        "UPDATE workspaces SET name=$1 WHERE id=$2",
        [name, ctx.workspaceId],
      );
      if (!changed.rowCount) throw new Error("Workspace unavailable");
    }
    for (const [key, value] of [
      ["archive_preferences", preferences],
      ["naming_rules", namingRules],
    ] as const)
      await c.query(
        "INSERT INTO app_settings(workspace_id,key,value) VALUES($1,$2,$3) ON CONFLICT(workspace_id,key) DO UPDATE SET value=EXCLUDED.value,updated_at=now()",
        [ctx.workspaceId, key, JSON.stringify(value)],
      );
  });
  revalidateAll();
  return { preferences, namingRules };
}
