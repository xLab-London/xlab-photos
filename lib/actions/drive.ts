"use server";
import { requireAdmin } from "@/lib/auth/session";
import { createDataClient } from "@/lib/db/data";
import { withTenant } from "@/lib/db/pool";
import {
  getDriveToken,
  driveMetadata,
  disconnectDrive,
} from "@/lib/integrations/drive";
import { driveEnabledForWorkspace } from "@/lib/integrations/drive-config";
import { prepareUploads, abortPendingUpload } from "@/lib/repositories/assets";
import { validateUploadFile, normalizeMime } from "@/lib/upload/validation";
import { revalidatePath } from "next/cache";
import { getCollectionById } from "@/lib/repositories/collections";
export async function driveStatusAction() {
  const ctx = await requireAdmin();
  const db = await createDataClient();
  const r = await withTenant(db.context, (c) =>
    c.query("SELECT id FROM drive_connections WHERE user_id=$1", [
      db.context.userId,
    ]),
  );
  return {
    configured: driveEnabledForWorkspace(ctx.workspaceId),
    connected: Boolean(r.rowCount),
  };
}
export async function drivePickerAction() {
  await requireAdmin();
  return {
    token: await getDriveToken(),
    apiKey: process.env.GOOGLE_PICKER_API_KEY!,
    appId: process.env.GOOGLE_CLOUD_PROJECT_NUMBER!,
  };
}
export async function disconnectDriveAction() {
  await requireAdmin();
  await disconnectDrive();
  revalidatePath("/import");
}
export async function listDriveImportsAction() {
  await requireAdmin();
  const db = await createDataClient();
  return (
    await withTenant(db.context, (c) =>
      c.query(
        "SELECT id,source_file_id,source_name,status,error,asset_id FROM drive_import_items ORDER BY created_at DESC LIMIT 100",
      ),
    )
  ).rows as Array<{
    id: string;
    source_file_id: string;
    source_name: string;
    status: string;
    error: string | null;
    asset_id: string | null;
  }>;
}
export async function importDriveFilesAction(
  ids: string[],
  albumId: string | null = null,
) {
  await requireAdmin();
  if (!Array.isArray(ids) || !ids.length) throw new Error("Select files");
  if (albumId && !(await getCollectionById(albumId)))
    throw new Error("Album unavailable");
  const token = await getDriveToken(),
    db = await createDataClient(),
    results: Array<{ id: string; name: string; error?: string }> = [];
  for (const sourceId of [...new Set(ids)]) {
    let pendingId: string | undefined, importId: string | undefined;
    try {
      const file = await driveMetadata(sourceId, token),
        mime = normalizeMime(file.name, file.mimeType),
        size = Number(file.size);
      const valid = validateUploadFile({ name: file.name, type: mime, size });
      if (!Number.isSafeInteger(size) || !valid.ok)
        throw new Error(valid.error ?? "Invalid file size");
      const version = file.version ?? file.md5Checksum;
      if (!version) throw new Error("Drive file version unavailable");
      const item = await withTenant(db.context, async (c) => {
        await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
          `${db.context.workspaceId}:${db.context.userId}:${file.id}:${version}`,
        ]);
        const old = await c.query(
          "SELECT * FROM drive_import_items WHERE user_id=$1 AND source_file_id=$2 AND source_version=$3 FOR UPDATE",
          [db.context.userId, file.id, version],
        );
        if (old.rows[0]) return old.rows[0];
        return (
          await c.query(
            "INSERT INTO drive_import_items(workspace_id,user_id,source_file_id,source_version,source_name,album_id) VALUES($1,$2,$3,$4,$5,$6) RETURNING *",
            [
              db.context.workspaceId,
              db.context.userId,
              file.id,
              version,
              file.name,
              albumId,
            ],
          )
        ).rows[0];
      });
      importId = item.id;
      if (item.status === "completed") {
        results.push({ id: item.id, name: file.name });
        continue;
      }
      const [prepared] = await prepareUploads(null, [
        {
          clientId: item.id,
          originalFilename: file.name,
          mimeType: mime,
          fileSize: size,
        },
      ]);
      pendingId = prepared.asset.id;
      await withTenant(db.context, async (c) => {
        await c.query(
          "UPDATE drive_import_items SET asset_id=$1,status='queued',error=NULL WHERE id=$2",
          [pendingId, item.id],
        );
        await c.query(
          "INSERT INTO media_outbox(asset_id,operation) VALUES($1,'drive_import') ON CONFLICT(asset_id,operation) DO NOTHING",
          [pendingId],
        );
      });
      results.push({ id: item.id, name: file.name });
    } catch (e) {
      if (importId)
        await withTenant(db.context, (c) =>
          c.query(
            "UPDATE drive_import_items SET status='failed',error=$1 WHERE id=$2",
            [e instanceof Error ? e.message : "Import failed", importId],
          ),
        ).catch(() => undefined);
      if (pendingId) await abortPendingUpload(pendingId).catch(() => undefined);
      results.push({
        id: sourceId,
        name: sourceId,
        error: e instanceof Error ? e.message : "Import failed",
      });
    }
  }
  revalidatePath("/import");
  return results;
}
