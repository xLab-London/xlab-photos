import { NextResponse } from "next/server"
import { getAssetById } from "@/lib/repositories/assets"
import { getSignedAssetUrl } from "@/lib/storage"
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
    await assertAssetAccess(ctx, assetId, "download")

    const asset = await getAssetById(assetId)
    if (!asset) {
      return NextResponse.json({ error: "Asset not found" }, { status: 404 })
    }
    if (asset.status !== "ready") {
      return NextResponse.json({ error: "Asset not ready" }, { status: 409 })
    }

    const url = await getSignedAssetUrl(asset.storage_path, 120, {
      download: asset.display_filename,
    })
    if (!url) {
      return NextResponse.json({ error: "Could not create download URL" }, { status: 500 })
    }

    return NextResponse.redirect(url, 302)
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status })
    }
    throw err
  }
}
