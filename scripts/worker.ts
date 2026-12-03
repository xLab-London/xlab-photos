import { runWithDatabaseContext, withTenant } from "../lib/db/pool";
import { processDriveImport } from "../lib/integrations/drive-worker";
import { mediaQueue, type MediaJob } from "../lib/jobs/queue";
import { DatabaseClient } from "../lib/db/query";
import { storageProvider } from "../lib/storage/provider";
import { buildThumbnailPath, buildDerivativePath } from "../lib/storage/paths";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { imageInput, imagePixelLimit } from "../lib/jobs/image-input";
import pg from "pg";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createWriteStream } from "node:fs";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const exec = promisify(execFile),
  boss = await mediaQueue(),
  storage = storageProvider();
sharp.concurrency(1);
const dispatcher = new pg.Pool({
  connectionString: process.env.QUEUE_DATABASE_URL,
  max: 2,
});
async function dispatch() {
  const c = await dispatcher.connect();
  try {
    await c.query("BEGIN");
    const batch = await c.query(
      "SELECT * FROM public.media_outbox ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 10",
    );
    for (const row of batch.rows) {
      await boss.send(
        "media",
        {
          assetId: row.asset_id,
          workspaceId: row.workspace_id,
          userId: row.user_id,
          operation: row.operation,
        },
        {
          singletonKey: `${row.workspace_id}:${row.asset_id}:${row.operation}`,
        },
      );
      await c.query("DELETE FROM public.media_outbox WHERE id=$1", [row.id]);
    }
    await c.query("COMMIT");
  } catch (error) {
    await c.query("ROLLBACK");
    console.error(
      "Outbox dispatch failed",
      error instanceof Error ? error.message : "unknown",
    );
  } finally {
    c.release();
  }
}
let dispatching = false;
const timer = setInterval(() => {
  if (!dispatching) {
    dispatching = true;
    void dispatch().finally(() => {
      dispatching = false;
    });
  }
}, 2000);

await boss.work<MediaJob>(
  "media",
  { batchSize: 1, localConcurrency: 1, burstWhenReadyExceeds: 1 },
  async (jobs) => {
    for (const { data: job } of jobs) {
      const db = new DatabaseClient({
        userId: job.userId,
        workspaceId: job.workspaceId,
      });
      if (job.operation === "drive_import") {
        await runWithDatabaseContext(db.context, () =>
          processDriveImport(job.assetId),
        );
        continue;
      }
      const asset = await db
        .from("assets")
        .select()
        .eq("id", job.assetId)
        .maybeSingle();
      if (asset.error) throw asset.error;
      if (!asset.data || asset.data.deleted_at || asset.data.erasure_intent_id)
        continue;
      if (asset.data.status !== "ready") throw new Error("Asset is not ready");
      const legacy = !asset.data.storage_path.startsWith(`${job.workspaceId}/`),
        prefix = legacy ? undefined : job.workspaceId;
      if (job.operation === "thumbnail") {
        const key = buildThumbnailPath(job.assetId, prefix);
        if (await storage.head(key)) continue;
        let output: Buffer;
        if (asset.data.media_type === "video") {
          const directory = await mkdtemp(join(tmpdir(), "xlab-video-"));
          try {
            const response = await fetch(
              await storage.signedRead(asset.data.storage_path, 600),
            );
            if (!response.ok || !response.body)
              throw new Error("Original download failed");
            const input = join(directory, "input"),
              poster = join(directory, "poster.jpg");
            await pipeline(
              Readable.fromWeb(response.body as any),
              createWriteStream(input),
            );
            await exec(
              "ffmpeg",
              [
                "-nostdin",
                "-y",
                "-i",
                input,
                "-frames:v",
                "1",
                "-vf",
                "scale=960:-2",
                poster,
              ],
              { timeout: 240000, maxBuffer: 1024 * 1024 },
            );
            output = await readFile(poster);
          } finally {
            await rm(directory, { recursive: true, force: true });
          }
        } else
          output = await sharp(
            await imageInput(await storage.read(asset.data.storage_path)),
            { limitInputPixels: imagePixelLimit },
          )
            .rotate()
            .resize(960, 960, { fit: "inside", withoutEnlargement: true })
            .jpeg({ quality: 80 })
            .toBuffer();
        await withTenant(db.context, async (c) => {
          await c.query("SELECT pg_advisory_xact_lock_shared(700329118)");
          const r = await c.query(
            "SELECT id FROM assets WHERE id=$1 AND deleted_at IS NULL AND erasure_intent_id IS NULL FOR UPDATE",
            [job.assetId],
          );
          if (r.rowCount) await storage.write(key, output, "image/jpeg");
        });
      } else {
        if (asset.data.media_type !== "photo")
          throw new Error("Compression supports still images");
        const existing = await db
          .from("asset_derivatives")
          .select("id")
          .eq("asset_id", job.assetId)
          .eq("type", "web_optimised");
        if (existing.error) throw existing.error;
        if (existing.data.length) continue;
        const id = randomUUID(),
          output = await sharp(
            await imageInput(await storage.read(asset.data.storage_path)),
            { limitInputPixels: imagePixelLimit },
          )
            .rotate()
            .webp({ quality: 82 })
            .toBuffer(),
          key = buildDerivativePath(
            job.assetId,
            id,
            "webp",
            "web_optimised",
            job.workspaceId,
          );
        await withTenant(db.context, async (c) => {
          await c.query("SELECT pg_advisory_xact_lock_shared(700329118)");
          const r = await c.query(
            "SELECT id FROM assets WHERE id=$1 AND deleted_at IS NULL AND erasure_intent_id IS NULL FOR UPDATE",
            [job.assetId],
          );
          if (!r.rowCount) return;
          await storage.write(key, output, "image/webp");
          try {
            await c.query(
              "INSERT INTO asset_derivatives(workspace_id,id,asset_id,type,storage_bucket,storage_path,mime_type,file_size) VALUES($1,$2,$3,'web_optimised','media',$4,'image/webp',$5)",
              [job.workspaceId, id, job.assetId, key, output.length],
            );
          } catch (error) {
            await storage.remove(key);
            throw error;
          }
        });
      }
    }
  },
);
console.log("Media worker ready; one CPU image/video job at a time");
for (const signal of ["SIGTERM", "SIGINT"])
  process.once(signal, async () => {
    clearInterval(timer);
    await boss.stop({ graceful: true, timeout: 30000 });
    await dispatcher.end();
    process.exit(0);
  });
