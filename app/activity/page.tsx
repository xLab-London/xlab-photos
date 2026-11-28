import { ActivityView } from "@/components/pages/activity-view"
import { requireAdminPage } from "@/lib/auth/page-guards"

export default async function ActivityPage() {
  await requireAdminPage()
  return <ActivityView />
}
