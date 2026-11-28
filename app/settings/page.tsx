import { requireAdminPage } from "@/lib/auth/page-guards"
import { getStorageStatus } from "@/lib/storage"
import { SettingsView } from "@/components/pages/settings-view"

export const metadata = { title: "Ayarlar — xLab Photos" }

export default async function SettingsPage() {
  await requireAdminPage()
  const storageStatus = getStorageStatus()
  return <SettingsView storageStatus={storageStatus} />
}
