import type { Asset } from "@/lib/types"

/**
 * Downloads an asset original via the secure server route.
 * The route resolves storage_path and returns a signed URL with
 * Content-Disposition attachment using display_filename.
 */
export async function downloadAsset(asset: Asset): Promise<void> {
  const res = await fetch(`/api/media/${asset.id}/download`, { redirect: "follow" })
  if (!res.ok) {
    throw new Error(`Download failed (${res.status})`)
  }
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = asset.display_filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
