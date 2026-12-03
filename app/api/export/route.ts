import { Readable } from "node:stream";
import { requireSession, AuthError } from "@/lib/auth/session";
import { assertAssetAccess } from "@/lib/auth/permissions";
import { getAssetsByIds, getAssetById } from "@/lib/repositories/assets";
import { storageProvider } from "@/lib/storage/provider";
import { zip64 } from "@/lib/archive/zip";
import { appUrl } from "@/lib/platform/config";
export const runtime = "nodejs";
export async function POST(request: Request) {
  try {
    if (request.headers.get("origin") !== new URL(appUrl()).origin)
      return Response.json({ error: "Invalid origin" }, { status: 403 });
    const ctx = await requireSession(),
      body = await request.formData(),
      value = JSON.parse(String(body.get("ids") ?? "[]"));
    if (
      !Array.isArray(value) ||
      !value.length ||
      value.some((id) => typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id))
    )
      return Response.json(
        { error: "Select files to download" },
        { status: 400 },
      );
    const ids = [...new Set(value as string[])];
    for (const id of ids) await assertAssetAccess(ctx, id, "download");
    const assets = await getAssetsByIds(ids);
    if (
      assets.length !== ids.length ||
      assets.some((a) => a.deleted_at || a.status !== "ready")
    )
      return Response.json(
        { error: "Some files are unavailable" },
        { status: 409 },
      );
    const entries = assets.map((a) => ({
      name: a.display_filename,
      stream: async () => {
        // Recheck access and trash status when each original is opened.
        await assertAssetAccess(ctx, a.id, "download");
        const current = await getAssetById(a.id);
        if (!current) throw new Error("File unavailable");
        const url = await storageProvider().signedRead(a.storage_path, 120),
          r = await fetch(url, { cache: "no-store", signal: request.signal });
        if (!r.ok || !r.body) throw new Error("File read failed");
        return r.body as unknown as AsyncIterable<Uint8Array>;
      },
    }));
    return new Response(
      Readable.toWeb(Readable.from(zip64(entries))) as ReadableStream,
      {
        headers: {
          "Content-Type": "application/zip",
          "Content-Disposition": 'attachment; filename="xlab-photos.zip"',
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      },
    );
  } catch (e) {
    if (e instanceof AuthError)
      return Response.json({ error: e.message }, { status: e.status });
    return Response.json(
      { error: "Export could not be started" },
      { status: 400 },
    );
  }
}
