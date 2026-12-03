import { requireAdminPage } from "@/lib/auth/page-guards";
import { ImportView } from "@/components/pages/import-view";
export default async function ImportPage() {
  await requireAdminPage();
  return <ImportView />;
}
