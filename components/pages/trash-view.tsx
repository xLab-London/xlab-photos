"use client";
import { useEffect, useState } from "react";
import { useT } from "@/components/use-t";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  listTrashAction,
  restoreAssetsAction,
  purgeAssetsAction,
  getCatalogAction,
} from "@/lib/actions/data";
import { useData } from "@/components/data-provider";
import { formatBytes } from "@/lib/format";
import { toast } from "sonner";
export function TrashView() {
  const t = useT(),
    { refreshCatalog } = useData(),
    [page, setPage] = useState(1),
    [revision, setRevision] = useState(0),
    [data, setData] = useState<Awaited<
      ReturnType<typeof listTrashAction>
    > | null>(null),
    [error, setError] = useState(""),
    [purge, setPurge] = useState<string | null>(null),
    [confirmation, setConfirmation] = useState(""),
    [pending, setPending] = useState(false);
  useEffect(() => {
    let active = true;
    setData(null);
    void listTrashAction(page)
      .then((r) => {
        if (active) {
          if (page > 1 && !r.items.length) {
            setPage((p) => p - 1);
            return;
          }
          setData(r);
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [page, revision]);
  const act = async (fn: () => Promise<void>) => {
    setPending(true);
    try {
      await fn();
      setPurge(null);
      setConfirmation("");
      setRevision((n) => n + 1);
      refreshCatalog(await getCatalogAction());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("Failed"));
    } finally {
      setPending(false);
    }
  };
  return (
    <div>
      <PageHeader
        title={t("Trash")}
        description={t(
          "Files stay here until you explicitly delete them. They still use storage.",
        )}
      />
      <div className="space-y-4 p-6">
        {error && <p role="alert">{error}</p>}
        {!data ? (
          <p>{t("Loading…")}</p>
        ) : (
          <>
            <p>{data.total}</p>
            {!data.items.length ? (
              <p>{t("No files in trash")}</p>
            ) : (
              <ul className="divide-y rounded border">
                {data.items.map((a) => (
                  <li
                    key={a.id}
                    className="flex flex-wrap items-center gap-3 p-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="break-words">{a.display_filename}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatBytes(a.file_size)}
                      </p>
                    </div>
                    <Button
                      variant="outline"
                      disabled={pending}
                      onClick={() =>
                        void act(() => restoreAssetsAction([a.id]))
                      }
                    >
                      {t("Restore")}
                    </Button>
                    <Button
                      variant="destructive"
                      disabled={pending}
                      onClick={() => {
                        setPurge(a.id);
                        setConfirmation("");
                      }}
                    >
                      {t("Delete permanently")}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex gap-2">
              <Button
                variant="outline"
                disabled={page <= 1 || pending}
                onClick={() => setPage((p) => p - 1)}
              >
                {t("Previous")}
              </Button>
              <Button
                variant="outline"
                disabled={page * data.pageSize >= data.total || pending}
                onClick={() => setPage((p) => p + 1)}
              >
                {t("Next")}
              </Button>
            </div>
          </>
        )}
      </div>
      <Dialog
        open={Boolean(purge)}
        onOpenChange={(o) => {
          if (!o && !pending) setPurge(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("Delete permanently")}</DialogTitle>
            <DialogDescription>
              {t(
                "This permanently deletes the selected originals and previews. Existing backups expire according to the retention policy.",
              )}
            </DialogDescription>
          </DialogHeader>
          <label>
            {t("Type DELETE to confirm")}
            <Input
              value={confirmation}
              onChange={(e) => setConfirmation(e.target.value)}
              autoComplete="off"
            />
          </label>
          <DialogFooter>
            <Button
              variant="outline"
              disabled={pending}
              onClick={() => setPurge(null)}
            >
              {t("Cancel")}
            </Button>
            <Button
              variant="destructive"
              disabled={pending || confirmation !== "DELETE"}
              onClick={() =>
                purge &&
                void act(() => purgeAssetsAction([purge], confirmation))
              }
            >
              {t("Delete permanently")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
