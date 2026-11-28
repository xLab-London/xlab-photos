"use client"

import { PageHeader } from "@/components/page-header"
import { Gallery } from "@/components/gallery/gallery"
import { useAssetPage } from "@/components/gallery/use-asset-page"
import { Button } from "@/components/ui/button"

export function FavouritesView() {
  const { assets, total, loading, error, hasMore, loadMore, refresh } = useAssetPage({
    filters: { favourite: "1" },
  })

  return (
    <div>
      <PageHeader
        title="Favoriler"
        description={
          loading && assets.length === 0
            ? "Favoriler yükleniyor…"
            : "Favori olarak işaretlediğiniz tüm görseller."
        }
      />
      {error && (
        <div className="mx-6 mb-4 flex items-center justify-between rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm">
          <span>{error}</span>
          <Button size="sm" variant="outline" onClick={refresh}>
            Yeniden dene
          </Button>
        </div>
      )}
      <Gallery
        assets={assets}
        totalCount={total}
        loading={loading && assets.length === 0}
        loadingMore={loading && assets.length > 0}
        onLoadMore={hasMore ? loadMore : undefined}
        emptyState={
          <>
            <p className="text-sm font-medium">Henüz favori yok</p>
            <p className="text-sm text-muted-foreground">
              Bir görselin üzerine gelip yıldız simgesine tıklayarak favorilere ekleyin.
            </p>
          </>
        }
      />
    </div>
  )
}
