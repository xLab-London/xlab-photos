"use client";

import { useState } from "react";
import {
  FolderPlus,
  MoveRight,
  Star,
  StarOff,
  Tag,
  TextCursorInput,
  X,
} from "lucide-react";
import { useT } from "@/components/use-t";
import { downloadAssets } from "@/lib/download";
import { trashAssetsAction, getCatalogAction } from "@/lib/actions/data";
import { toast } from "sonner";
import { useData } from "@/components/data-provider";
import { useAuth } from "@/components/auth/auth-provider";
import { Button } from "@/components/ui/button";
import {
  AddTagControl,
  AddToCollectionControl,
  BulkRenameDialog,
  MoveToEventDialog,
} from "@/components/gallery/actions";
import { formatCount } from "@/lib/format";

export function BulkBar({
  selectedIds,
  onClear,
}: {
  selectedIds: string[];
  onClear: () => void;
}) {
  const t = useT();
  const { setFavourite, preferences, assets, refreshCatalog, reload } =
    useData();
  const { isAdmin, canDownloadAsset } = useAuth();
  const [moveOpen, setMoveOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);

  if (selectedIds.length === 0) return null;

  return (
    <>
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-40 flex justify-center px-4">
        <div className="pointer-events-auto flex flex-wrap items-center gap-1 rounded-full border border-border bg-card/95 p-1.5 pl-4 shadow-lg backdrop-blur">
          <span className="mr-1 text-sm font-medium tabular-nums">
            {formatCount(selectedIds.length)} {t("seçili")}
          </span>
          <span className="mx-1 h-5 w-px bg-border" />

          {isAdmin && (
            <>
              <AddTagControl
                assetIds={selectedIds}
                trigger={
                  <Button variant="ghost" size="sm" className="rounded-full">
                    <Tag className="size-4" /> {t("Etiket")}
                  </Button>
                }
              />
              <AddToCollectionControl
                assetIds={selectedIds}
                trigger={
                  <Button variant="ghost" size="sm" className="rounded-full">
                    <FolderPlus className="size-4" /> {t("Albüm")}
                  </Button>
                }
              />
            </>
          )}
          <Button
            variant="ghost"
            size="sm"
            className="rounded-full"
            onClick={() =>
              void setFavourite(selectedIds, true).catch(() => undefined)
            }
          >
            <Star className="size-4" /> {t("Favori")}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="rounded-full"
            onClick={() =>
              void setFavourite(selectedIds, false).catch(() => undefined)
            }
          >
            <StarOff className="size-4" />
          </Button>
          {isAdmin && (
            <>
              {preferences.eventsEnabled && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="rounded-full"
                  onClick={() => setMoveOpen(true)}
                >
                  <MoveRight className="size-4" /> {t("Taşı")}
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                className="rounded-full"
                onClick={() => setRenameOpen(true)}
              >
                <TextCursorInput className="size-4" /> {t("Adlandır")}
              </Button>
            </>
          )}

          {selectedIds.every((id) => {
            const asset = assets.find((a) => a.id === id);
            return asset && canDownloadAsset(asset.collection_ids);
          }) && (
            <Button
              variant="outline"
              onClick={() => downloadAssets(selectedIds)}
            >
              {t("Download selected")}
            </Button>
          )}
          {isAdmin && (
            <Button
              variant="outline"
              onClick={async () => {
                if (!confirm(t("Move to trash") + "?")) return;
                try {
                  await trashAssetsAction(selectedIds);
                  refreshCatalog(await getCatalogAction());
                  onClear();
                  await reload();
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : t("Failed"));
                }
              }}
            >
              {t("Move to trash")}
            </Button>
          )}
          <span className="mx-1 h-5 w-px bg-border" />
          <Button
            variant="ghost"
            size="icon"
            className="size-8 rounded-full"
            onClick={onClear}
            aria-label={t("Seçimi temizle")}
          >
            <X className="size-4" />
          </Button>
        </div>
      </div>

      {isAdmin && (
        <>
          <MoveToEventDialog
            assetIds={selectedIds}
            open={moveOpen}
            onOpenChange={setMoveOpen}
            onDone={onClear}
          />
          <BulkRenameDialog
            assetIds={selectedIds}
            open={renameOpen}
            onOpenChange={setRenameOpen}
            onDone={onClear}
          />
        </>
      )}
    </>
  );
}
