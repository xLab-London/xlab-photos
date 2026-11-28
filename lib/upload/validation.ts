import { UPLOAD_CONFIG } from "@/lib/config"
import { getExtension } from "@/lib/naming"

export interface FileValidationResult {
  ok: boolean
  error?: string
  extension: string
  mediaKind: "image" | "video" | "unknown"
}

const MIME_BY_EXT: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  avif: "image/avif",
  heic: "image/heic",
  heif: "image/heif",
  mp4: "video/mp4",
  mov: "video/quicktime",
}

export function normalizeMime(filename: string, mimeType: string): string {
  if (mimeType && UPLOAD_CONFIG.allowedMimeTypes.includes(mimeType as (typeof UPLOAD_CONFIG.allowedMimeTypes)[number])) {
    return mimeType
  }
  const ext = getExtension(filename)
  return MIME_BY_EXT[ext] ?? mimeType
}

export function validateUploadFile(file: { name: string; type: string; size: number }): FileValidationResult {
  const extension = getExtension(file.name)
  const mime = normalizeMime(file.name, file.type)
  const allowedExt = (UPLOAD_CONFIG.allowedExtensions as readonly string[]).includes(extension)
  const allowedMime = (UPLOAD_CONFIG.allowedMimeTypes as readonly string[]).includes(mime)

  if (!allowedExt || !allowedMime) {
    return {
      ok: false,
      error: `Desteklenmeyen dosya türü: ${file.name}. İzin verilenler: JPEG, PNG, WEBP, AVIF, HEIC/HEIF, MP4, MOV.`,
      extension,
      mediaKind: "unknown",
    }
  }

  const isVideo = mime.startsWith("video/")
  const max = isVideo ? UPLOAD_CONFIG.maxVideoBytes : UPLOAD_CONFIG.maxImageBytes
  if (file.size > max) {
    const maxMb = Math.round(max / (1024 * 1024))
    return {
      ok: false,
      error: `${file.name} çok büyük (maks. ${maxMb} MB).`,
      extension,
      mediaKind: isVideo ? "video" : "image",
    }
  }

  if (file.size <= 0) {
    return { ok: false, error: `${file.name} boş görünüyor.`, extension, mediaKind: isVideo ? "video" : "image" }
  }

  return { ok: true, extension, mediaKind: isVideo ? "video" : "image" }
}
