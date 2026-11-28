"use client"

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useOptimistic,
  useState,
  useTransition,
  type ReactNode,
} from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import type {
  ActivityLog,
  Asset,
  Collection,
  EventRecord,
  NamingRules,
  ProcessingJob,
  ReviewItem,
} from "@/lib/types"
import { DEFAULT_NAMING_RULES } from "@/lib/naming"
import type { CatalogData } from "@/lib/catalog-types"
import {
  addTagAction,
  addToCollectionAction,
  bulkRenameAction,
  createCollectionAction,
  createEventAction,
  moveAssetsAction,
  removeFromCollectionAction,
  removeTagAction,
  renameAssetAction,
  renameCollectionAction,
  resolveReviewAction,
  setFavouriteAction,
  setNamingRulesAction,
  toggleFavouriteAction,
  updateEventAction,
  getNextSequenceAction,
} from "@/lib/actions/data"

export interface UploadFileMeta {
  name: string
  size: number
  type: string
  previewUrl?: string
}

interface NewEventInput {
  company: string
  event_name: string
  start_date: string | null
  end_date: string | null
  instructor: string | null
  details: string | null
  tags: string[]
}

interface DataContextValue {
  events: EventRecord[]
  assets: Asset[]
  collections: Collection[]
  jobs: ProcessingJob[]
  reviews: ReviewItem[]
  activity: ActivityLog[]
  tags: string[]
  namingRules: NamingRules
  isPending: boolean
  // selectors
  getEvent: (id: string | null) => EventRecord | undefined
  getAsset: (id: string) => Asset | undefined
  getCollection: (id: string) => Collection | undefined
  effectiveTags: (asset: Asset) => { inherited: string[]; direct: string[] }
  // local asset cache helpers for pages that load paginated results
  mergeAssets: (assets: Asset[]) => void
  replaceAssets: (assets: Asset[]) => void
  // mutations
  setNamingRules: (rules: NamingRules) => Promise<void>
  toggleFavourite: (id: string) => Promise<void>
  setFavourite: (ids: string[], value: boolean) => Promise<void>
  addTag: (ids: string[], tag: string) => Promise<void>
  removeTag: (ids: string[], tag: string) => Promise<void>
  addToCollection: (ids: string[], collectionId: string) => Promise<void>
  removeFromCollection: (ids: string[], collectionId: string) => Promise<void>
  moveAssets: (ids: string[], targetEventId: string) => Promise<void>
  renameAsset: (id: string, name: string) => Promise<void>
  bulkRename: (ids: string[]) => Promise<number>
  createEvent: (input: NewEventInput) => Promise<EventRecord>
  updateEvent: (id: string, patch: Partial<EventRecord>) => Promise<void>
  nextSequence: (eventId: string) => Promise<number>
  createCollection: (name: string, description: string | null) => Promise<Collection>
  renameCollection: (id: string, name: string, description: string | null) => Promise<void>
  resolveReview: (id: string) => Promise<void>
  refreshCatalog: (catalog: CatalogData) => void
}

const DataContext = createContext<DataContextValue | null>(null)

function sortTags(tags: string[]) {
  return Array.from(new Set(tags.filter(Boolean))).sort()
}

export function DataProvider({
  children,
  initialCatalog,
}: {
  children: ReactNode
  initialCatalog: CatalogData
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [events, setEvents] = useState(initialCatalog.events)
  const [assets, setAssets] = useState<Asset[]>([])
  const [collections, setCollections] = useState(initialCatalog.collections)
  const [jobs, setJobs] = useState(initialCatalog.jobs)
  const [reviews, setReviews] = useState(initialCatalog.reviews)
  const [activity, setActivity] = useState(initialCatalog.activity)
  const [tags, setTags] = useState(initialCatalog.tags)
  const [namingRules, setNamingRulesState] = useState(initialCatalog.namingRules ?? DEFAULT_NAMING_RULES)

  const [optimisticAssets, applyOptimisticAssets] = useOptimistic(
    assets,
    (current: Asset[], update: (prev: Asset[]) => Asset[]) => update(current),
  )

  const refreshCatalog = useCallback((catalog: CatalogData) => {
    setEvents(catalog.events)
    setCollections(catalog.collections)
    setTags(catalog.tags)
    setReviews(catalog.reviews)
    setJobs(catalog.jobs)
    setActivity(catalog.activity)
    setNamingRulesState(catalog.namingRules)
  }, [])

  const mergeAssets = useCallback((incoming: Asset[]) => {
    setAssets((prev) => {
      const map = new Map(prev.map((a) => [a.id, a]))
      for (const a of incoming) map.set(a.id, a)
      return Array.from(map.values())
    })
  }, [])

  const replaceAssets = useCallback((incoming: Asset[]) => {
    setAssets(incoming)
  }, [])

  const eventById = useMemo(() => new Map(events.map((e) => [e.id, e])), [events])
  const getEvent = useCallback((id: string | null) => id ? eventById.get(id) : undefined, [eventById])
  const getAsset = useCallback(
    (id: string) => optimisticAssets.find((a) => a.id === id) ?? assets.find((a) => a.id === id),
    [optimisticAssets, assets],
  )
  const getCollection = useCallback((id: string) => collections.find((c) => c.id === id), [collections])

  const effectiveTags = useCallback(
    (asset: Asset) => {
      const ev = asset.event_id ? eventById.get(asset.event_id) : undefined
      const inherited = ev ? [...ev.tags, ev.company] : []
      return { inherited, direct: asset.tags }
    },
    [eventById],
  )

  const run = useCallback(
    async <T,>(fn: () => Promise<T>, opts?: { silent?: boolean; errorMessage?: string }): Promise<T | undefined> => {
      try {
        const result = await fn()
        startTransition(() => router.refresh())
        return result
      } catch (err) {
        const message = err instanceof Error ? err.message : opts?.errorMessage ?? "İşlem başarısız"
        if (!opts?.silent) toast.error(message)
        console.error(err)
        return undefined
      }
    },
    [router],
  )

  const setNamingRules = useCallback(
    async (rules: NamingRules) => {
      const prev = namingRules
      setNamingRulesState(rules)
      const saved = await run(() => setNamingRulesAction(rules), { errorMessage: "Adlandırma kuralları kaydedilemedi" })
      if (!saved) setNamingRulesState(prev)
    },
    [namingRules, run],
  )

  const toggleFavourite = useCallback(
    async (id: string) => {
      const prev = assets
      applyOptimisticAssets((list) =>
        list.map((a) => (a.id === id ? { ...a, is_favourite: !a.is_favourite } : a)),
      )
      setAssets((list) => list.map((a) => (a.id === id ? { ...a, is_favourite: !a.is_favourite } : a)))
      const updated = await run(() => toggleFavouriteAction(id))
      if (!updated) {
        setAssets(prev)
      } else {
        setAssets((list) => list.map((a) => (a.id === updated.id ? updated : a)))
      }
    },
    [assets, applyOptimisticAssets, run],
  )

  const setFavourite = useCallback(
    async (ids: string[], value: boolean) => {
      const set = new Set(ids)
      const prev = assets
      setAssets((list) => list.map((a) => (set.has(a.id) ? { ...a, is_favourite: value } : a)))
      const ok = await run(() => setFavouriteAction(ids, value))
      if (ok === undefined) setAssets(prev)
    },
    [assets, run],
  )

  const addTag = useCallback(
    async (ids: string[], tag: string) => {
      const set = new Set(ids)
      const prev = assets
      const prevTags = tags
      setAssets((list) =>
        list.map((a) => (set.has(a.id) && !a.tags.includes(tag) ? { ...a, tags: [...a.tags, tag] } : a)),
      )
      setTags((t) => sortTags([...t, tag]))
      const ok = await run(() => addTagAction(ids, tag))
      if (ok === undefined) {
        setAssets(prev)
        setTags(prevTags)
      }
    },
    [assets, tags, run],
  )

  const removeTag = useCallback(
    async (ids: string[], tag: string) => {
      const set = new Set(ids)
      const prev = assets
      setAssets((list) =>
        list.map((a) => (set.has(a.id) ? { ...a, tags: a.tags.filter((t) => t !== tag) } : a)),
      )
      const ok = await run(() => removeTagAction(ids, tag))
      if (ok === undefined) setAssets(prev)
    },
    [assets, run],
  )

  const addToCollection = useCallback(
    async (ids: string[], collectionId: string) => {
      const set = new Set(ids)
      const prevAssets = assets
      const prevCols = collections
      setAssets((list) =>
        list.map((a) =>
          set.has(a.id) && !a.collection_ids.includes(collectionId)
            ? { ...a, collection_ids: [...a.collection_ids, collectionId] }
            : a,
        ),
      )
      setCollections((list) =>
        list.map((c) =>
          c.id === collectionId
            ? {
                ...c,
                asset_ids: Array.from(new Set([...c.asset_ids, ...ids])),
                cover_asset_id: c.cover_asset_id ?? ids[0] ?? null,
              }
            : c,
        ),
      )
      const col = await run(() => addToCollectionAction(ids, collectionId))
      if (!col) {
        setAssets(prevAssets)
        setCollections(prevCols)
      } else {
        setCollections((list) => list.map((c) => (c.id === col.id ? col : c)))
      }
    },
    [assets, collections, run],
  )

  const removeFromCollection = useCallback(
    async (ids: string[], collectionId: string) => {
      const set = new Set(ids)
      const prevAssets = assets
      const prevCols = collections
      setAssets((list) =>
        list.map((a) =>
          set.has(a.id)
            ? { ...a, collection_ids: a.collection_ids.filter((c) => c !== collectionId) }
            : a,
        ),
      )
      setCollections((list) =>
        list.map((c) =>
          c.id === collectionId
            ? { ...c, asset_ids: c.asset_ids.filter((id) => !set.has(id)) }
            : c,
        ),
      )
      const ok = await run(() => removeFromCollectionAction(ids, collectionId))
      if (ok === undefined) {
        setAssets(prevAssets)
        setCollections(prevCols)
      }
    },
    [assets, collections, run],
  )

  const moveAssets = useCallback(
    async (ids: string[], targetEventId: string) => {
      const updated = await run(() => moveAssetsAction(ids, targetEventId), {
        errorMessage: "Taşıma başarısız",
      })
      if (updated) mergeAssets(updated)
    },
    [run, mergeAssets],
  )

  const renameAsset = useCallback(
    async (id: string, name: string) => {
      const prev = assets
      setAssets((list) => list.map((a) => (a.id === id ? { ...a, display_filename: name } : a)))
      const updated = await run(() => renameAssetAction(id, name))
      if (!updated) setAssets(prev)
      else setAssets((list) => list.map((a) => (a.id === updated.id ? updated : a)))
    },
    [assets, run],
  )

  const bulkRename = useCallback(
    async (ids: string[]) => {
      const renamed = await run(() => bulkRenameAction(ids))
      return renamed ?? 0
    },
    [run],
  )

  const createEvent = useCallback(
    async (input: NewEventInput) => {
      const event = await run(() => createEventAction(input), { errorMessage: "Etkinlik oluşturulamadı" })
      if (!event) throw new Error("Etkinlik oluşturulamadı")
      setEvents((prev) => [event, ...prev])
      setTags((t) => sortTags([...t, ...input.tags, input.company]))
      return event
    },
    [run],
  )

  const updateEvent = useCallback(
    async (id: string, patch: Partial<EventRecord>) => {
      const updated = await run(() => updateEventAction(id, patch), {
        errorMessage: "Etkinlik güncellenemedi",
      })
      if (updated) setEvents((prev) => prev.map((e) => (e.id === id ? updated : e)))
    },
    [run],
  )

  const nextSequence = useCallback(async (eventId: string) => {
    return (await getNextSequenceAction(eventId)) ?? 1
  }, [])

  const createCollection = useCallback(
    async (name: string, description: string | null) => {
      const col = await run(() => createCollectionAction(name, description), {
        errorMessage: "Koleksiyon oluşturulamadı",
      })
      if (!col) throw new Error("Koleksiyon oluşturulamadı")
      setCollections((prev) => [col, ...prev])
      return col
    },
    [run],
  )

  const renameCollection = useCallback(
    async (id: string, name: string, description: string | null) => {
      const col = await run(() => renameCollectionAction(id, name, description))
      if (col) setCollections((prev) => prev.map((c) => (c.id === id ? col : c)))
    },
    [run],
  )

  const resolveReview = useCallback(
    async (id: string) => {
      const prev = reviews
      setReviews((list) => list.map((r) => (r.id === id ? { ...r, resolved: true } : r)))
      const ok = await run(() => resolveReviewAction(id))
      if (ok === undefined) setReviews(prev)
    },
    [reviews, run],
  )

  const value: DataContextValue = {
    events,
    assets: optimisticAssets,
    collections,
    jobs,
    reviews,
    activity,
    tags,
    namingRules,
    isPending,
    getEvent,
    getAsset,
    getCollection,
    effectiveTags,
    mergeAssets,
    replaceAssets,
    setNamingRules,
    toggleFavourite,
    setFavourite,
    addTag,
    removeTag,
    addToCollection,
    removeFromCollection,
    moveAssets,
    renameAsset,
    bulkRename,
    createEvent,
    updateEvent,
    nextSequence,
    createCollection,
    renameCollection,
    resolveReview,
    refreshCatalog,
  }

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>
}

export function useData() {
  const ctx = useContext(DataContext)
  if (!ctx) throw new Error("useData must be used within DataProvider")
  return ctx
}
