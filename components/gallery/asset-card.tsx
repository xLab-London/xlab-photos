"use client";

import { useT } from "@/components/use-t";
import {
  Check,
  Download,
  FolderPlus,
  MoreHorizontal,
  Star,
  Tag,
} from "lucide-react";
import type { Asset, EventRecord } from "@/lib/types";
import { useData } from "@/components/data-provider";
import { MediaThumbnail } from "@/components/media-thumbnail";
import {
  AddTagControl,
  AddToCollectionControl,
} from "@/components/gallery/actions";
import { downloadAsset } from "@/lib/download";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { useAuth } from "@/components/auth/auth-provider";

interface AssetCardProps {
  asset: Asset;
  event?: EventRecord;
  selected: boolean;
  onToggleSelect: (id: string, shiftKey: boolean) => void;
  onOpen: (id: string) => void;
}

export function AssetCard({
  asset,
  event,
  selected,
  onToggleSelect,
  onOpen,
}: AssetCardProps) {
  const t = useT();

  const { toggleFavourite, preferences } = useData();
  const { isAdmin, canDownloadAsset } = useAuth();
  const canDownload = canDownloadAsset(asset.collection_ids);

  return (
    <div
      className={cn(
        "group relative flex flex-col overflow-hidden rounded-lg border bg-card transition-all",
        selected
          ? "border-brand ring-1 ring-brand"
          : "border-border hover:border-foreground/20",
      )}
    >
      <button
        type="button"
        onClick={() => onOpen(asset.id)}
        className="relative block aspect-square w-full"
        aria-label={`${t("Open file")}: ${asset.display_filename}`}
      >
        <MediaThumbnail
          asset={asset}
          className="size-full"
          sizes="(max-width:768px) 45vw, 220px"
        />
        <span className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent opacity-0 transition-opacity group-hover:opacity-100" />
      </button>

      {/* Selection checkbox — always visible when selected, on hover otherwise */}
      <div
        className={cn(
          "absolute left-2 top-2 transition-opacity",
          selected ? "opacity-100" : "opacity-100",
        )}
      >
        <button
          type="button"
          onClick={(e) => onToggleSelect(asset.id, e.shiftKey)}
          aria-label={selected ? t("Seçimi kaldır") : t("Seç")}
          aria-pressed={selected}
          className="flex size-6 items-center justify-center rounded bg-background/80 backdrop-blur"
        >
          <span
            className={cn(
              "flex size-4 items-center justify-center rounded border",
              selected
                ? "border-brand bg-brand text-brand-foreground"
                : "border-foreground/40 bg-background/60",
            )}
          >
            {selected && <Check className="size-3" />}
          </span>
        </button>
      </div>

      {/* Favourite */}
      <button
        type="button"
        onClick={() => void toggleFavourite(asset.id).catch(() => undefined)}
        className={cn(
          "absolute right-2 top-2 flex size-7 items-center justify-center rounded-full bg-background/80 backdrop-blur transition-opacity",
          asset.is_favourite ? "opacity-100" : "opacity-100",
        )}
        aria-pressed={asset.is_favourite}
        aria-label={
          asset.is_favourite ? t("Favorilerden çıkar") : t("Favorilere ekle")
        }
      >
        <Star
          className={cn(
            "size-4",
            asset.is_favourite
              ? "fill-favorite text-favorite"
              : "text-foreground",
          )}
        />
      </button>

      {/* Hover quick actions */}
      <div className="pointer-events-none absolute inset-x-2 bottom-[52px] flex items-center justify-end gap-1 opacity-100 transition-opacity pointer-events-auto">
        {isAdmin && (
          <AddTagControl
            assetIds={[asset.id]}
            trigger={
              <button
                type="button"
                className="flex size-7 items-center justify-center rounded-full bg-background/90 text-foreground shadow-sm backdrop-blur hover:bg-background"
                aria-label={t("Etiket ekle")}
              >
                <Tag className="size-3.5" />
              </button>
            }
          />
        )}
        {isAdmin && (
          <AddToCollectionControl
            assetIds={[asset.id]}
            trigger={
              <button
                type="button"
                className="flex size-7 items-center justify-center rounded-full bg-background/90 text-foreground shadow-sm backdrop-blur hover:bg-background"
                aria-label={t("Albüme ekle")}
              >
                <FolderPlus className="size-3.5" />
              </button>
            }
          />
        )}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <button
                type="button"
                className="flex size-7 items-center justify-center rounded-full bg-background/90 text-foreground shadow-sm backdrop-blur hover:bg-background"
                aria-label={t("Daha fazla")}
              />
            }
          >
            <MoreHorizontal className="size-3.5" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => onOpen(asset.id)}>
              {t("Detayları aç")}
            </DropdownMenuItem>
            {canDownload && (
              <DropdownMenuItem onClick={() => downloadAsset(asset)}>
                <Download className="size-4" /> {t("İndir")}
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Meta footer */}
      <div className="flex flex-col gap-0.5 border-t border-border px-2.5 py-2">
        <span
          className="truncate text-xs font-medium"
          title={asset.display_filename}
        >
          {asset.display_filename}
        </span>
        <span className="truncate text-[11px] text-muted-foreground">
          {event && preferences.eventsEnabled
            ? `${event.company} · ${event.date_display}`
            : new Date(asset.created_at).toLocaleDateString(preferences.locale)}
        </span>
      </div>
    </div>
  );
}
