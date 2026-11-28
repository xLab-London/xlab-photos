/**
 * Application configuration. Upload limits are overridable via env so
 * operators can tune without a code change.
 */

function intEnv(name: string, fallback: number): number {
  const raw = process.env[name]
  if (!raw) return fallback
  const n = Number(raw)
  return Number.isFinite(n) && n > 0 ? n : fallback
}

export const UPLOAD_CONFIG = {
  /** Max image upload size in bytes (default 40 MB). */
  maxImageBytes: intEnv("UPLOAD_MAX_IMAGE_BYTES", 40 * 1024 * 1024),
  /** Max video upload size in bytes (default 2 GB). */
  maxVideoBytes: intEnv("UPLOAD_MAX_VIDEO_BYTES", 2 * 1024 * 1024 * 1024),
  /** Allowed MIME types. */
  allowedMimeTypes: [
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/avif",
    "image/heic",
    "image/heif",
    "video/mp4",
    "video/quicktime",
  ] as const,
  /** Allowed extensions (lowercase, no dot). */
  allowedExtensions: ["jpg", "jpeg", "png", "webp", "avif", "heic", "heif", "mp4", "mov"] as const,
  /** Default gallery page size. */
  galleryPageSize: 48,
} as const

export type AllowedMimeType = (typeof UPLOAD_CONFIG.allowedMimeTypes)[number]
