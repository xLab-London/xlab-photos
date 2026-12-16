import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { imagePixelLimit } from "../lib/jobs/image-input";
import { UPLOAD_CONFIG } from "../lib/config";
import { validateUploadFile } from "../lib/upload/validation";
import { buildOriginalPath } from "../lib/storage/paths";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const signingSecret = "placeholder-storage-signing-secret-32";

interface Fixture {
  width: number;
  height: number;
  file: Buffer;
}

function encode(width: number, height: number, destination: string): void {
  execFileSync(
    "ffmpeg",
    [
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-f",
      "lavfi",
      "-i",
      `color=c=black:s=${width}x${height}:r=1:d=1`,
      "-frames:v",
      "1",
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-preset",
      "ultrafast",
      destination,
    ],
    { timeout: 60_000 },
  );
}

function dimensions(file: string): { width: number; height: number } {
  const output = execFileSync(
    "ffprobe",
    ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", file],
    { encoding: "utf8", timeout: 30_000 },
  ).trim();
  const [width, height] = output.split(",").map(Number);
  if (!width || !height) throw new Error(`Could not read frame dimensions from ${file}`);
  return { width, height };
}

async function fixture(width: number, height: number): Promise<Fixture> {
  const directory = await mkdtemp(path.join(tmpdir(), "xlab-frame-"));
  const file = path.join(directory, "frame.mp4");
  encode(width, height, file);
  const actual = dimensions(file);
  const body = await readFile(file);
  await rm(directory, { recursive: true, force: true });
  return { width: actual.width, height: actual.height, file: body };
}

async function runPath(mode: "worker" | "maintenance", sample: Fixture): Promise<{ error: string | null; thumbnail: boolean; peakKb: number }> {
  const media = await mkdtemp(path.join(tmpdir(), "xlab-media-"));
  const workspaceId = "00000000-0000-4000-8000-000000000001";
  const assetId = mode === "worker" ? "00000000-0000-4000-8000-000000000101" : "00000000-0000-4000-8000-000000000102";
  const storagePath = buildOriginalPath(assetId, "mp4", workspaceId);
  await mkdir(path.join(media, path.dirname(storagePath)), { recursive: true });
  await writeFile(path.join(media, storagePath), sample.file);
  const resultFile = path.join(media, "result.json");
  const asset = {
    id: assetId,
    workspace_id: workspaceId,
    user_id: "00000000-0000-4000-8000-000000000201",
    storage_path: storagePath,
    media_type: "video",
    status: "ready",
    deleted_at: null,
    erasure_intent_id: null,
  };
  const child = spawnSync(
    process.execPath,
    [
      "--conditions=react-server",
      "--import",
      "tsx",
      "--import",
      fileURLToPath(new URL("./support/register-hooks.mjs", import.meta.url)),
      fileURLToPath(new URL("./support/run-thumbnail-path.ts", import.meta.url)),
    ],
    {
      cwd: root,
      encoding: "utf8",
      timeout: 90_000,
      env: {
        ...process.env,
        THUMBNAIL_MODE: mode,
        THUMBNAIL_FIXTURE_ASSET: JSON.stringify(asset),
        THUMBNAIL_RESULT_FILE: resultFile,
        MEDIA_ROOT: media,
        STORAGE_PROVIDER: "local",
        STORAGE_SIGNING_SECRET: signingSecret,
        APP_BASE_URL: "http://127.0.0.1:9",
        QUEUE_DATABASE_URL: "postgres://127.0.0.1:9/none",
        DATABASE_URL: "postgres://127.0.0.1:9/none",
      },
    },
  );
  let parsed: { error: string | null; thumbnail: boolean; peakKb: number } | null = null;
  try {
    parsed = JSON.parse(await readFile(resultFile, "utf8"));
  } catch {
    parsed = null;
  }
  await rm(media, { recursive: true, force: true });
  assert.equal(
    child.status,
    0,
    `thumbnail path exited ${child.status}: ${child.stderr || child.stdout}`,
  );
  assert.ok(parsed, "thumbnail path did not report a result");
  return parsed;
}

function fullFrameBytes(sample: Fixture): number {
  return (sample.width * sample.height * 3) / 2;
}

let overBudget: Fixture;
let withinBudget: Fixture;

test.before(async () => {
  execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
  overBudget = await fixture(16000, 12500);
  withinBudget = await fixture(320, 240);
  assert.ok(overBudget.width * overBudget.height > imagePixelLimit);
  assert.ok(withinBudget.width * withinBudget.height < imagePixelLimit);
  assert.ok(overBudget.file.length < UPLOAD_CONFIG.maxVideoBytes);
});

test("upload validation accepts a small video whose frame exceeds the still-image pixel budget", () => {
  const result = validateUploadFile({ name: "frame.mp4", type: "video/mp4", size: overBudget.file.length });
  assert.equal(result.ok, true);
  assert.equal(result.mediaKind, "video");
});

test("worker poster generation does not decode a video frame above the still-image pixel budget", async () => {
  const within = await runPath("worker", withinBudget);
  assert.equal(within.thumbnail, true, within.error ?? "in-budget video produced no poster");
  assert.ok(within.peakKb > 0, "decoder memory was not observed");

  const over = await runPath("worker", overBudget);
  const ceiling = fullFrameBytes(overBudget) / 2;
  assert.ok(
    !over.thumbnail && over.peakKb * 1024 < ceiling,
    `over-budget video was fully decoded: thumbnail=${over.thumbnail} peakKb=${over.peakKb} ceilingBytes=${ceiling} error=${over.error ?? ""}`,
  );
});

test("maintenance poster generation does not decode a video frame above the still-image pixel budget", async () => {
  const within = await runPath("maintenance", withinBudget);
  assert.equal(within.thumbnail, true, within.error ?? "in-budget video produced no poster");
  assert.ok(within.peakKb > 0, "decoder memory was not observed");

  const over = await runPath("maintenance", overBudget);
  const ceiling = fullFrameBytes(overBudget) / 2;
  assert.ok(
    !over.thumbnail && over.peakKb * 1024 < ceiling,
    `over-budget video was fully decoded: thumbnail=${over.thumbnail} peakKb=${over.peakKb} ceilingBytes=${ceiling} error=${over.error ?? ""}`,
  );
});
