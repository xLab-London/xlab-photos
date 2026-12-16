import { createServer, type Server } from "node:http";
import { chmod, copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { buildThumbnailPath } from "../../lib/storage/paths";
import { storageProvider } from "../../lib/storage/provider";

const mode = process.env.THUMBNAIL_MODE;
const asset = JSON.parse(process.env.THUMBNAIL_FIXTURE_ASSET ?? "");
const resultPath = process.env.THUMBNAIL_RESULT_FILE ?? "";

async function installDecoderWrappers(): Promise<void> {
  const directory = path.join(process.env.MEDIA_ROOT ?? "", "decoder-wrappers");
  await mkdir(directory, { recursive: true });
  const source = path.join(path.dirname(new URL(import.meta.url).pathname), "ffmpeg-peak.py");
  for (const name of ["ffmpeg", "ffprobe"]) {
    const target = path.join(directory, name);
    await copyFile(source, target);
    await chmod(target, 0o755);
  }
  const ffmpeg = spawnSync("which", ["ffmpeg"], { encoding: "utf8" });
  const ffprobe = spawnSync("which", ["ffprobe"], { encoding: "utf8" });
  if (ffmpeg.status !== 0 || ffprobe.status !== 0) throw new Error("ffmpeg and ffprobe must be on PATH");
  process.env.REAL_FFMPEG = ffmpeg.stdout.trim();
  process.env.REAL_FFPROBE = ffprobe.stdout.trim();
  process.env.FFMPEG_PEAK_FILE = path.join(directory, "peak-kb");
  await writeFile(process.env.FFMPEG_PEAK_FILE, "0");
  process.env.PATH = `${directory}${path.delimiter}${process.env.PATH ?? ""}`;
}

async function listen(): Promise<{ server: Server; origin: string }> {
  const { GET } = await import("../../app/api/storage/local/route");
  const server = createServer(async (incoming, outgoing) => {
    const request = new Request(new URL(incoming.url ?? "/", "http://127.0.0.1"), { method: incoming.method });
    const response = await GET(request);
    const headers = Object.fromEntries(response.headers.entries());
    outgoing.writeHead(response.status, headers);
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Test storage server did not bind");
  return { server, origin: `http://127.0.0.1:${address.port}` };
}

async function run(): Promise<{ error: string | null; thumbnail: boolean; peakKb: number }> {
  await installDecoderWrappers();
  let server: Server | undefined;
  let error: string | null = null;
  try {
    if (mode === "worker") {
      const listening = await listen();
      server = listening.server;
      process.env.APP_BASE_URL = listening.origin;
      await import("../../scripts/worker");
      const handler = (globalThis as { __xlabMediaHandler?: (jobs: Array<{ data: Record<string, string> }>) => Promise<void> }).__xlabMediaHandler;
      if (!handler) throw new Error("Worker did not register a thumbnail handler");
      await handler([
        {
          data: {
            assetId: asset.id,
            workspaceId: asset.workspace_id,
            userId: asset.user_id,
            operation: "thumbnail",
          },
        },
      ]);
    } else if (mode === "maintenance") {
      await import("../../scripts/generate-video-thumbnails");
    } else {
      throw new Error("Unknown thumbnail mode");
    }
  } catch (caught) {
    error = caught instanceof Error ? caught.message : "thumbnail path failed";
  } finally {
    server?.close();
  }
  const thumbnailKey = buildThumbnailPath(asset.id, asset.workspace_id);
  const thumbnail = await storageProvider().head(thumbnailKey);
  const peakKb = Number(await readFile(process.env.FFMPEG_PEAK_FILE ?? "", "utf8"));
  return { error, thumbnail: Boolean(thumbnail), peakKb };
}

const result = await run();
await writeFile(resultPath, JSON.stringify(result));
process.exit(0);
