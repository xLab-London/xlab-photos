"use client"

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"
import { CheckSquare, ImageOff, Loader2 } from "lucide-react"
import type { Asset } from "@/lib/types"
import { useData } from "@/components/data-provider"
import { AssetCard } from "@/components/gallery/asset-card"
import { BulkBar } from "@/components/gallery/bulk-bar"
import { AssetDetailDrawer } from "@/components/gallery/asset-detail-drawer"
import { Button } from "@/components/ui/button"
import { formatCount } from "@/lib/format"

interface GalleryProps {
  assets: Asset[]
  initialAssetId?: string | null
  emptyState?: ReactNode
  onLoadMore?: () => void
  loadingMore?: boolean
  loading?: boolean
  totalCount?: number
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
  const { getEvent } = useData()
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [openAsset, setOpenAsset] = useState<string | null>(initialAssetId ?? null)
  const lastIndexRef = useRef<number | null>(null)

  useEffect(() => {
    if (initialAssetId) setOpenAsset(initialAssetId)
  }, [initialAssetId])

  const toggleSelect = useCallback(
    (id: string, shiftKey: boolean) => {
      setSelected((prev) => {
        const next = new Set(prev)
        const index = assets.findIndex((a) => a.id === id)
        if (shiftKey && lastIndexRef.current !== null) {
          const [from, to] = [lastIndexRef.current, index].sort((a, b) => a - b)
          for (let i = from; i <= to; i++) next.add(assets[i].id)
        } else if (next.has(id)) {
          next.delete(id)
        } else {
          next.add(id)
        }
        lastIndexRef.current = index
        return next
      })
    },
    [assets],
  )

  const clear = useCallback(() => setSelected(new Set()), [])
  const selectAllShown = useCallback(() => setSelected(new Set(assets.map((a) => a.id))), [assets])

  const countLabel = totalCount ?? assets.length

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 px-6 py-24 text-center">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
        <p className="text-sm text-muted-foreground">Yükleniyor…</p>
      </div>
    )
  }

  if (assets.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 px-6 py-24 text-center">
        <div className="flex size-12 items-center justify-center rounded-full bg-muted">
          <ImageOff className="size-6 text-muted-foreground" />
        </div>
        {emptyState ?? (
          <>
            <p className="text-sm font-medium">Görsel bulunamadı</p>
            <p className="max-w-sm text-sm text-muted-foreground">
              Seçili filtrelerle eşleşen görsel yok. Filtreleri temizleyerek tüm arşivi görüntüleyin.
            </p>
          </>
        )}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4 p-6 pb-24">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground tabular-nums">
          {formatCount(countLabel)} öğe
          {selected.size > 0 && ` · ${formatCount(selected.size)} seçili`}
        </p>
        <Button variant="ghost" size="sm" onClick={selectAllShown}>
          <CheckSquare className="size-4" /> Görünenleri seç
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
                <Loader2 className="size-4 animate-spin" /> Yükleniyor…
              </>
            ) : (
              "Daha fazla yükle"
            )}
          </Button>
        </div>
      )}

      <BulkBar selectedIds={[...selected]} onClear={clear} />
      <AssetDetailDrawer assetId={openAsset} onOpenChange={(o) => !o && setOpenAsset(null)} />
    </div>
  )
}
