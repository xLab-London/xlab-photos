import { Suspense } from "react"
import { redirect } from "next/navigation"
import { CollectionDetailView } from "@/components/pages/collection-detail-view"
import { requireSessionPage } from "@/lib/auth/page-guards"
import { assertCollectionAccess } from "@/lib/auth/permissions"
import { AuthError } from "@/lib/auth/session"

export default async function CollectionDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const ctx = await requireSessionPage()
  try {
    assertCollectionAccess(ctx, id, "view")
  } catch (err) {
    if (err instanceof AuthError) redirect("/collections")
    throw err
  }

  return (
    <Suspense fallback={null}>
      <CollectionDetailView collectionId={id} />
    </Suspense>
  )
}
