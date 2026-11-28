import type { DerivativeType } from "@/lib/types"

/**
 * Pure, framework-agnostic path builders for the media storage layout.
 * Safe to import from Client Components — no network I/O, no credentials.
 *
 * Layout: a single private "media" bucket with prefixes, rather than
 * Company/Year/Event physical folders. Paths are system-generated and
 * stable; the user never sees or edits them. See lib/storage/index.ts for
 * the server-only functions that actually read/write these paths.
 */

export const STORAGE_BUCKET = "media"

function prefix(workspaceId?: string | null): string {
  return workspaceId ? `${workspaceId}/` : ""
}

export function buildOriginalPath(
  assetId: string,
  extension: string,
  workspaceId?: string | null,
): string {
  const ext = extension.replace(/^\./, "").toLowerCase()
  // Stable, event-independent path: moving an asset between events must not
  // relocate the Storage object. New objects are prefixed with the workspace id.
  return `${prefix(workspaceId)}originals/${assetId}.${ext}`
}

export function buildThumbnailPath(assetId: string, workspaceId?: string | null): string {
  // JPEG posters: widely supported by local ffmpeg builds (webp encoder often absent).
  return `${prefix(workspaceId)}thumbnails/${assetId}.jpg`
}

export function buildDerivativePath(
  assetId: string,
  derivativeId: string,
  extension = "jpg",
  type?: DerivativeType,
  workspaceId?: string | null,
): string {
  if (type === "thumbnail") return buildThumbnailPath(assetId, workspaceId)
  const ext = extension.replace(/^\./, "").toLowerCase()
  return `${prefix(workspaceId)}derivatives/${assetId}/${derivativeId}.${ext}`
}
