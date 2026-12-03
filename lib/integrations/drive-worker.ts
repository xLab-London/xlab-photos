import { createHash } from "node:crypto";
import { mkdtemp, stat, rm } from "node:fs/promises";
import { createWriteStream, createReadStream } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { getDriveToken, driveMetadata } from "./drive";
import { createDataClient } from "@/lib/db/data";
import { withTenant } from "@/lib/db/pool";
import {
  getAssetById,
  prepareUploads,
  finalizeUpload,
} from "@/lib/repositories/assets";
import { addToCollection } from "@/lib/repositories/collections";
export async function processDriveImport(assetId: string) {
  const db = await createDataClient(),
    r = await withTenant(db.context, (c) =>
      c.query(
        "SELECT * FROM drive_import_items WHERE asset_id=$1 AND user_id=$2",
        [assetId, db.context.userId],
      ),
    ),
    item = r.rows[0];
  if (!item || item.status === "completed") return;
  const asset = await getAssetById(assetId);
  if (!asset) throw new Error("Import file unavailable");
  const directory = await mkdtemp(join(tmpdir(), "xlab-drive-"));
  try {
    await withTenant(db.context, (c) =>
      c.query(
        "UPDATE drive_import_items SET status='processing',error=NULL WHERE id=$1",
        [item.id],
      ),
    );
    if (asset.status !== "ready") {
      const token = await getDriveToken(),
        metadata = await driveMetadata(item.source_file_id, token);
      if ((metadata.version ?? metadata.md5Checksum) !== item.source_version)
        throw new Error("Source changed. Select the latest file again.");
      const source = await fetch(
        "https://www.googleapis.com/drive/v3/files/" +
          encodeURIComponent(item.source_file_id) +
          "?alt=media&supportsAllDrives=true",
        {
          headers: { Authorization: "Bearer " + token },
          signal: AbortSignal.timeout(300000),
        },
      );
      if (!source.ok || !source.body) throw new Error("Drive download failed");
      let received = 0;
      const checksum = createHash("md5");
      const limit = new Transform({
        transform(chunk, _encoding, cb) {
          received += chunk.length;
          checksum.update(chunk);
          if (received > asset.file_size) cb(new Error("Source size changed"));
          else cb(null, chunk);
        },
      });
      const filename = join(directory, "original");
      await pipeline(
        Readable.fromWeb(source.body as any),
        limit,
        createWriteStream(filename),
      );
      if ((await stat(filename)).size !== asset.file_size)
        throw new Error("Incomplete Drive download");
      if (
        metadata.md5Checksum &&
        checksum.digest("hex") !== metadata.md5Checksum
      )
        throw new Error(
          "Source checksum changed. Select the latest file again.",
        );
      const after = await driveMetadata(item.source_file_id, token);
      if ((after.version ?? after.md5Checksum) !== item.source_version)
        throw new Error("Source changed. Select the latest file again.");
      const [prepared] = await prepareUploads(asset.event_id, [
        {
          clientId: item.id,
          originalFilename: asset.original_filename,
          mimeType: asset.mime_type,
          fileSize: asset.file_size,
        },
      ]);
      const uploaded = await fetch(prepared.signedUploadUrl, {
        method: "PUT",
        headers: {
          "Content-Type": asset.mime_type,
          "Content-Length": String(asset.file_size),
          "If-None-Match": "*",
        },
        body: Readable.toWeb(createReadStream(filename)) as any,
        duplex: "half",
        signal: AbortSignal.timeout(300000),
      } as RequestInit);
      if (!uploaded.ok && uploaded.status !== 412)
        throw new Error("Archive upload failed");
      await finalizeUpload(assetId, true);
    }
    if (item.album_id) await addToCollection([assetId], item.album_id);
    await withTenant(db.context, (c) =>
      c.query(
        "UPDATE drive_import_items SET status='completed',error=NULL WHERE id=$1",
        [item.id],
      ),
    );
  } catch (e) {
    await withTenant(db.context, (c) =>
      c.query(
        "UPDATE drive_import_items SET status='failed',error=$1 WHERE id=$2",
        [e instanceof Error ? e.message : "Import failed", item.id],
      ),
    );
    throw e;
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
