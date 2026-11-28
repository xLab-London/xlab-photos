import { Suspense } from "react"
import { PhotosView } from "@/components/pages/photos-view"

export default function PhotosPage() {
  return (
    <Suspense fallback={null}>
      <PhotosView />
    </Suspense>
  )
}
