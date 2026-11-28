import { ProcessingView } from "@/components/pages/processing-view"
import { requireAdminPage } from "@/lib/auth/page-guards"

export default async function ProcessingPage() {
  await requireAdminPage()
  return <ProcessingView />
}
