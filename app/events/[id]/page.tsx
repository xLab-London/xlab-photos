import { Suspense } from "react"
import { redirect } from "next/navigation"
import { EventDetailView } from "@/components/pages/event-detail-view"
import { requireSessionPage } from "@/lib/auth/page-guards"
import { listAccessibleEventIds } from "@/lib/auth/permissions"
import { isAdmin } from "@/lib/auth/types"

export default async function EventDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const ctx = await requireSessionPage()
  if (!isAdmin(ctx.profile)) {
    const eventIds = await listAccessibleEventIds(ctx)
    if (!eventIds || !eventIds.includes(id)) {
      redirect("/events")
    }
  }

  return (
    <Suspense fallback={null}>
      <EventDetailView eventId={id} />
    </Suspense>
  )
}
