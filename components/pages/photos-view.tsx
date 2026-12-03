"use client";

import { useMemo } from "react";
import { useSearchParams } from "next/navigation";
import { useT } from "@/components/use-t";
import { PageHeader } from "@/components/page-header";
import { FilterBar } from "@/components/gallery/filter-bar";
import { Gallery } from "@/components/gallery/gallery";
import { parseFilters } from "@/lib/data/filter";
import { useAssetPage } from "@/components/gallery/use-asset-page";
import { Button } from "@/components/ui/button";

export function PhotosView() {
  const t = useT();
  const sp = useSearchParams();
  const openAsset = sp.get("asset");
  const filters = useMemo(
    () => parseFilters(new URLSearchParams(sp.toString())),
    [sp],
  );
  const { assets, total, loading, error, hasMore, loadMore, refresh } =
    useAssetPage({ filters });

  return (
    <div>
      <PageHeader
        title={t("Files")}
        description={
          loading && assets.length === 0
            ? t("Loading files…")
            : `${total.toLocaleString()} ${t("items")} · ${t("Filter your archive")}`
        }
      />
      <FilterBar />
      {error && (
        <div className="mx-6 mb-4 flex items-center justify-between rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm">
          <span>
            {t("Galeri yüklenemedi:")}
            {error}
          </span>
          <Button size="sm" variant="outline" onClick={refresh}>
            {t("Yeniden dene")}
          </Button>
        </div>
      )}
      <Gallery
        assets={assets}
        initialAssetId={openAsset}
        onLoadMore={hasMore ? loadMore : undefined}
        loadingMore={loading && assets.length > 0}
        loading={loading && assets.length === 0}
      />
    </div>
  );
}
