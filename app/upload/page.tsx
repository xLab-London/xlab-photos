import { Suspense } from "react"
import { requireAdminPage } from "@/lib/auth/page-guards"
import { UploadView } from "@/components/pages/upload-view"

export default async function UploadPage() {
  await requireAdminPage()
  return (
    <Suspense fallback={null}>
      <UploadView />
    </Suspense>
  )
}
