import { ReviewView } from "@/components/pages/review-view"
import { requireAdminPage } from "@/lib/auth/page-guards"

export default async function ReviewPage() {
  await requireAdminPage()
  return <ReviewView />
}
