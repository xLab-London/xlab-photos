import "server-only";
import { mkdir, open, readFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { createDataClient } from "@/lib/db/data";
import { withTenant } from "@/lib/db/pool";
import { storageProvider } from "@/lib/storage/provider";
import { buildThumbnailPath } from "@/lib/storage/paths";
import { getAssetById } from "@/lib/repositories/assets";
import { isCommunity } from "@/lib/platform/config";
export const ARCHIVE_BACKUP_LOCK = 700329118;
export async function listTrash(page = 1) {
  const db = await createDataClient(),
    p = Math.max(1, Math.trunc(page) || 1);
  return withTenant(db.context, async (c) => {
    const total = Number(
      (
        await c.query(
          "SELECT count(*) FROM assets WHERE deleted_at IS NOT NULL",
        )
      ).rows[0].count,
    );
    const r = await c.query(
      "SELECT id,display_filename,file_size,deleted_at FROM assets WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC,id LIMIT 50 OFFSET $1",
      [(p - 1) * 50],
    );
    return {
      items: r.rows as Array<{
        id: string;
        display_filename: string;
        file_size: number;
        deleted_at: string;
      }>,
      total,
      page: p,
      pageSize: 50,
    };
  });
}
export async function setTrashed(ids: string[], trash: boolean) {
  const db = await createDataClient();
  await withTenant(db.context, async (c) => {
    const current = await c.query(
      "SELECT id,erasure_intent_id FROM assets WHERE id=ANY($1::uuid[]) FOR UPDATE",
      [ids],
    );
    if (current.rows.some((r) => r.erasure_intent_id))
      throw new Error(
        "Permanent deletion has started; retry permanent deletion to finish",
      );
    if (new Set(ids).size !== current.rowCount)
      throw new Error("Some files are unavailable");
    await c.query(
      "UPDATE assets SET deleted_at=$1,deleted_by=$2 WHERE id=ANY($3::uuid[])",
      [
        trash ? new Date().toISOString() : null,
        trash ? db.context.userId : null,
        ids,
      ],
    );
  });
}
/** Fsync an independent write-ahead erasure journal before touching original bytes.
 * Restore tooling must apply ALL intents, even when an earlier purge was interrupted. */
export async function purgeTrashed(ids: string[], confirmation: string) {
  if (confirmation !== "DELETE")
    throw new Error("Type DELETE to confirm permanent deletion");
  const root = process.env.DELETION_JOURNAL_ROOT;
  if (!root && !isCommunity)
    throw new Error("Permanent deletion requires a protected erasure journal");
  const journal = path.resolve(
      /* turbopackIgnore: true */ root ?? "data/deletions",
    ),
    db = await createDataClient(),
    storage = storageProvider();
  await mkdir(/* turbopackIgnore: true */ journal, {
    recursive: true,
    mode: 0o700,
  });
  for (const id of [...new Set(ids)]) {
    const intentId = await withTenant(db.context, async (c) => {
      await c.query("SELECT pg_advisory_xact_lock($1)", [ARCHIVE_BACKUP_LOCK]);
      const r = await c.query(
        "SELECT deleted_at,erasure_intent_id FROM assets WHERE id=$1 FOR UPDATE",
        [id],
      );
      if (!r.rows[0]?.deleted_at)
        throw new Error("Move the file to trash first");
      const intent = r.rows[0].erasure_intent_id ?? randomUUID();
      await c.query("UPDATE assets SET erasure_intent_id=$1 WHERE id=$2", [
        intent,
        id,
      ]);
      return intent;
    });
    await withTenant(db.context, async (c) => {
      await c.query("SELECT pg_advisory_xact_lock($1)", [ARCHIVE_BACKUP_LOCK]);
      const result = await c.query(
          "SELECT id,storage_path,deleted_at FROM assets WHERE id=$1 FOR UPDATE",
          [id],
        ),
        asset = result.rows[0];
      if (!asset) throw new Error("File unavailable");
      if (!asset.deleted_at) throw new Error("Move the file to trash first");
      const derivatives = await c.query(
        "SELECT storage_path FROM asset_derivatives WHERE asset_id=$1",
        [id],
      );
      const entry = {
        version: 1,
        operation: "erase",
        id: intentId,
        workspaceId: db.context.workspaceId,
        assetId: id,
        actorId: db.context.userId,
        createdAt: new Date().toISOString(),
        keys: [
          ...new Set([
            asset.storage_path,
            buildThumbnailPath(
              id,
              asset.storage_path.startsWith(db.context.workspaceId + "/")
                ? db.context.workspaceId
                : undefined,
            ),
            ...derivatives.rows.map((r) => r.storage_path),
          ]),
        ],
      };
      const filename = path.join(journal, entry.id + ".json");
      try {
        const file = await open(
          /* turbopackIgnore: true */ filename,
          "wx",
          0o600,
        );
        try {
          await file.writeFile(JSON.stringify(entry) + "\n");
          await file.sync();
        } finally {
          await file.close();
        }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
        const previous = JSON.parse(
          await readFile(/* turbopackIgnore: true */ filename, "utf8"),
        );
        if (
          previous.assetId !== id ||
          previous.workspaceId !== db.context.workspaceId
        )
          throw new Error("Erasure journal mismatch");
      }
      const directory = await open(/* turbopackIgnore: true */ journal, "r");
      try {
        await directory.sync();
      } finally {
        await directory.close();
      }
      // Keep a current journal outside database snapshots and the VPS disk. Restore
      // operators fetch this live prefix before restoring historical database/media.
      await storage.write(
        `erasure-journal/${db.context.workspaceId}/${entry.id}.json`,
        Buffer.from(JSON.stringify(entry)),
        "application/json",
      );
      for (const key of entry.keys) await storage.remove(key);
      await c.query(
        "DELETE FROM custom_field_values WHERE entity_type='asset' AND entity_id=$1",
        [id],
      );
      await c.query("DELETE FROM assets WHERE id=$1", [id]);
    });
  }
}
