import { NextResponse } from "next/server"
import { getAssetById } from "@/lib/repositories/assets"
import { getThumbnailUrl } from "@/lib/storage"
import { isDatabaseConfigured } from "@/lib/platform/config"
import { AuthError, requireSession } from "@/lib/auth/session"
import { assertAssetAccess } from "@/lib/auth/permissions"
import { clientKey, rateLimit } from "@/lib/security/rate-limit"

export const runtime = "nodejs"

export async function GET(
  _request: Request,
  context: { params: Promise<{ assetId: string }> },
) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "PostgreSQL is not configured" }, { status: 503 })
  }

  const limit = rateLimit(clientKey(_request, "media"), 120, 60_000)
  if (!limit.ok) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429, headers: { "Retry-After": String(limit.retryAfter) } })
  }

  try {
    const ctx = await requireSession()
    const { assetId } = await context.params
    await assertAssetAccess(ctx, assetId, "view")

    const asset = await getAssetById(assetId)
    if (!asset) {
      return NextResponse.json({ error: "Asset not found" }, { status: 404 })
    }
    if (asset.status !== "ready") {
      return NextResponse.json({ error: "Asset not ready" }, { status: 409 })
    }

    const url = await getThumbnailUrl(asset.id, asset.storage_path, asset.mime_type, null)
    if (!url) {
      return NextResponse.json({ error: "Preview unavailable" }, { status: 404 })
    }

    return NextResponse.redirect(url, 302)
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status })
    }
    throw err
  }
}
