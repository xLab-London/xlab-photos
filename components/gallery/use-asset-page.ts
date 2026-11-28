"use client"

import { useCallback, useEffect, useState } from "react"
import type { Asset } from "@/lib/types"
import type { FilterParams } from "@/lib/data/filter"
import { listAssetsPageAction } from "@/lib/actions/data"
import { UPLOAD_CONFIG } from "@/lib/config"
import { useData } from "@/components/data-provider"

export function useAssetPage(args: {
  filters?: FilterParams
  eventId?: string
  collectionId?: string
  pageSize?: number
}) {
  const { mergeAssets } = useData()
  const [assets, setAssets] = useState<Asset[]>([])
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const pageSize = args.pageSize ?? UPLOAD_CONFIG.galleryPageSize

  const filtersKey = JSON.stringify(args.filters ?? {})
  const eventId = args.eventId
  const collectionId = args.collectionId

  const load = useCallback(
    async (pageToLoad: number, append: boolean) => {
      setLoading(true)
      setError(null)
      try {
        const result = await listAssetsPageAction({
          filters: args.filters,
          page: pageToLoad,
          pageSize,
          eventId,
          collectionId,
        })
        setTotal(result.total)
        setPage(result.page)
        setAssets((prev) => {
          const next = append
            ? (() => {
                const map = new Map(prev.map((a) => [a.id, a]))
                for (const a of result.assets) map.set(a.id, a)
                return Array.from(map.values())
              })()
            : result.assets
          mergeAssets(result.assets)
          return next
        })
      } catch (err) {
        setError(err instanceof Error ? err.message : "Galeri yüklenemedi")
      } finally {
        setLoading(false)
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filtersKey, eventId, collectionId, pageSize, mergeAssets],
  )

  useEffect(() => {
    setAssets([])
    void load(1, false)
  }, [load])

  const loadMore = useCallback(() => {
    if (loading) return
    if (assets.length >= total) return
    void load(page + 1, true)
  }, [loading, assets.length, total, page, load])

  const refresh = useCallback(() => {
    void load(1, false)
  }, [load])

  return {
    assets,
    total,
    loading,
    error,
    hasMore: assets.length < total,
    loadMore,
    refresh,
    pageSize,
  }
}
