"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { CheckSquare, ImageOff, Loader2 } from "lucide-react";
import type { Asset } from "@/lib/types";
import Link from "next/link";
import { useAuth } from "@/components/auth/auth-provider";
import { useT } from "@/components/use-t";
import { useSearchParams } from "next/navigation";
import { useData } from "@/components/data-provider";
import { AssetCard } from "@/components/gallery/asset-card";
import { BulkBar } from "@/components/gallery/bulk-bar";
import { AssetDetailDrawer } from "@/components/gallery/asset-detail-drawer";
import { Button } from "@/components/ui/button";
import { formatCount } from "@/lib/format";

interface GalleryProps {
  assets: Asset[];
  initialAssetId?: string | null;
  emptyState?: ReactNode;
  onLoadMore?: () => void;
  loadingMore?: boolean;
  loading?: boolean;
  totalCount?: number;
}

export function Gallery({
  assets,
  initialAssetId,
  emptyState,
  onLoadMore,
  loadingMore,
  loading,
  totalCount,
}: GalleryProps) {
  const t = useT(),
    { isAdmin } = useAuth(),
    search = useSearchParams();
  const hasFilters = [...search.keys()].some((k) => k !== "asset");
  const { getEvent } = useData();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [openAsset, setOpenAsset] = useState<string | null>(
    initialAssetId ?? null,
  );
  const lastIndexRef = useRef<number | null>(null);

  useEffect(() => {
    setOpenAsset(initialAssetId ?? null);
  }, [initialAssetId]);

  const toggleSelect = useCallback(
    (id: string, shiftKey: boolean) => {
      setSelected((prev) => {
        const next = new Set(prev);
        const index = assets.findIndex((a) => a.id === id);
        if (shiftKey && lastIndexRef.current !== null) {
          const [from, to] = [lastIndexRef.current, index].sort(
            (a, b) => a - b,
          );
          for (let i = from; i <= to; i++) next.add(assets[i].id);
        } else if (next.has(id)) {
          next.delete(id);
        } else {
          next.add(id);
        }
        lastIndexRef.current = index;
        return next;
      });
    },
    [assets],
  );

  const clear = useCallback(() => setSelected(new Set()), []);
  const selectAllShown = useCallback(
    () => setSelected(new Set(assets.map((a) => a.id))),
    [assets],
  );

  const countLabel = totalCount ?? assets.length;

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 px-6 py-24 text-center">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
        <p className="text-sm text-muted-foreground">{t("Yükleniyor…")}</p>
      </div>
    );
  }

  if (assets.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 px-6 py-24 text-center">
        <div className="flex size-12 items-center justify-center rounded-full bg-muted">
          <ImageOff className="size-6 text-muted-foreground" />
        </div>
        {emptyState ?? (
          <>
            <p className="text-sm font-medium">
              {t(
                hasFilters
                  ? "No matching files"
                  : isAdmin
                    ? "No files yet"
                    : "No access",
              )}
            </p>
            <p className="max-w-sm text-sm text-muted-foreground">
              {t(
                hasFilters
                  ? "Try another search or clear the filters."
                  : isAdmin
                    ? "Upload your first photos or videos to get started."
                    : "Ask a workspace administrator for album access.",
              )}
            </p>
            {isAdmin && !hasFilters && (
              <Button nativeButton={false} render={<Link href="/upload" />}>
                {t("Upload")}
              </Button>
            )}
          </>
        )}
        <AssetDetailDrawer
          assetId={openAsset}
          onOpenChange={(o) => !o && setOpenAsset(null)}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 p-6 pb-24">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground tabular-nums">
          {formatCount(countLabel)} {t("öğe")}
          {selected.size > 0 &&
            ` · ${formatCount(selected.size)} ${t("selected")}`}
        </p>
        <Button variant="ghost" size="sm" onClick={selectAllShown}>
          <CheckSquare className="size-4" /> {t("Görünenleri seç")}
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
        {assets.map((asset) => (
          <AssetCard
            key={asset.id}
            asset={asset}
            event={getEvent(asset.event_id)}
            selected={selected.has(asset.id)}
            onToggleSelect={toggleSelect}
            onOpen={setOpenAsset}
          />
        ))}
      </div>

      {onLoadMore && (
        <div className="flex justify-center pt-2">
          <Button variant="outline" onClick={onLoadMore} disabled={loadingMore}>
            {loadingMore ? (
              <>
                <Loader2 className="size-4 animate-spin" /> {t("Yükleniyor…")}
              </>
            ) : (
              t("Load more")
            )}
          </Button>
        </div>
      )}

      <BulkBar selectedIds={[...selected]} onClear={clear} />
      <AssetDetailDrawer
        assetId={openAsset}
        onOpenChange={(o) => !o && setOpenAsset(null)}
      />
    </div>
  );
}
