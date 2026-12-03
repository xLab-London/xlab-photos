import { requireAdminPage } from "@/lib/auth/page-guards";
import { TrashView } from "@/components/pages/trash-view";
export default async function TrashPage() {
  await requireAdminPage();
  return <TrashView />;
}
