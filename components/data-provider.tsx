"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type {
  ActivityLog,
  Asset,
  Collection,
  EventRecord,
  NamingRules,
  ProcessingJob,
  ReviewItem,
} from "@/lib/types";
import { LocaleProvider } from "@/components/locale-provider";
import { translate } from "@/lib/i18n";
import { executeAction } from "@/lib/action-result";
import type { CatalogData } from "@/lib/catalog-types";
import {
  getCatalogAction,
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
} from "@/lib/actions/data";

export interface UploadFileMeta {
  name: string;
  size: number;
  type: string;
  previewUrl?: string;
}

interface NewEventInput {
  field_values?: Record<string, unknown>;
  company: string;
  event_name: string;
  start_date: string | null;
  end_date: string | null;
  instructor: string | null;
  details: string | null;
  tags: string[];
}

interface DataContextValue {
  preferences: CatalogData["preferences"];
  fieldDefinitions: CatalogData["fieldDefinitions"];
  events: EventRecord[];
  assets: Asset[];
  collections: Collection[];
  jobs: ProcessingJob[];
  reviewCount: number;
  reviews: ReviewItem[];
  activity: ActivityLog[];
  tags: string[];
  namingRules: NamingRules;
  revision: number;
  isPending: boolean;
  // selectors
  getEvent: (id: string | null) => EventRecord | undefined;
  getAsset: (id: string) => Asset | undefined;
  getCollection: (id: string) => Collection | undefined;
  effectiveTags: (asset: Asset) => { inherited: string[]; direct: string[] };
  // local asset cache helpers for pages that load paginated results
  mergeAssets: (assets: Asset[]) => void;
  replaceAssets: (assets: Asset[]) => void;
  // mutations
  setNamingRules: (rules: NamingRules) => Promise<void>;
  toggleFavourite: (id: string) => Promise<void>;
  setFavourite: (ids: string[], value: boolean) => Promise<void>;
  addTag: (ids: string[], tag: string) => Promise<void>;
  removeTag: (ids: string[], tag: string) => Promise<void>;
  addToCollection: (ids: string[], collectionId: string) => Promise<void>;
  removeFromCollection: (ids: string[], collectionId: string) => Promise<void>;
  moveAssets: (ids: string[], targetEventId: string) => Promise<void>;
  renameAsset: (id: string, name: string) => Promise<void>;
  bulkRename: (ids: string[]) => Promise<number>;
  createEvent: (input: NewEventInput) => Promise<EventRecord>;
  updateEvent: (id: string, patch: Partial<EventRecord>) => Promise<void>;
  nextSequence: (eventId: string) => Promise<number>;
  createCollection: (
    name: string,
    description: string | null,
  ) => Promise<Collection>;
  renameCollection: (
    id: string,
    name: string,
    description: string | null,
  ) => Promise<void>;
  resolveReview: (id: string) => Promise<void>;
  reload: () => Promise<void>;
  refreshCatalog: (catalog: CatalogData) => void;
}

const DataContext = createContext<DataContextValue | null>(null);

function sortTags(tags: string[]) {
  return Array.from(new Set(tags.filter(Boolean))).sort();
}

export function DataProvider({
  children,
  initialCatalog,
}: {
  children: ReactNode;
  initialCatalog: CatalogData;
}) {
  const router = useRouter();
  const [catalog, setCatalog] = useState(initialCatalog);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [pending, setPending] = useState(0);
  const [revision, setRevision] = useState(0);
  const refreshId = useRef(0);
  const refreshCatalog = useCallback(
    (next: CatalogData) => setCatalog(next),
    [],
  );
  const mergeAssets = useCallback(
    (incoming: Asset[]) =>
      setAssets((prev) => {
        const map = new Map(prev.map((a) => [a.id, a]));
        for (const asset of incoming) map.set(asset.id, asset);
        return [...map.values()];
      }),
    [],
  );
  const replaceAssets = useCallback(
    (incoming: Asset[]) => setAssets(incoming),
    [],
  );
  const sync = useCallback(async () => {
    const id = ++refreshId.current;
    try {
      const next = await getCatalogAction();
      if (id === refreshId.current) setCatalog(next);
    } catch {
      toast.warning(
        translate(
          catalog.preferences.locale,
          "Changes saved. Refresh to reload the latest information.",
        ),
      );
    }
    setRevision((value) => value + 1);
    router.refresh();
  }, [router, catalog.preferences.locale]);
  const run = useCallback(
    async <T,>(fn: () => Promise<T>, apply?: (data: T) => void): Promise<T> => {
      setPending((n) => n + 1);
      try {
        const result = await executeAction(fn);
        if (!result.ok) {
          toast.error(result.error);
          throw new Error(result.error);
        }
        apply?.(result.data);
        await sync();
        return result.data;
      } finally {
        setPending((n) => n - 1);
      }
    },
    [sync],
  );
  const patch = useCallback(
    (ids: string[], change: (asset: Asset) => Asset) => {
      const selected = new Set(ids);
      setAssets((prev) =>
        prev.map((a) => (selected.has(a.id) ? change(a) : a)),
      );
    },
    [],
  );
  const eventById = useMemo(
    () => new Map(catalog.events.map((e) => [e.id, e])),
    [catalog.events],
  );
  const getEvent = useCallback(
    (id: string | null) => (id ? eventById.get(id) : undefined),
    [eventById],
  );
  const getAsset = useCallback(
    (id: string) => assets.find((a) => a.id === id),
    [assets],
  );
  const getCollection = useCallback(
    (id: string) => catalog.collections.find((c) => c.id === id),
    [catalog.collections],
  );
  const effectiveTags = useCallback(
    (asset: Asset) => {
      const event =
        catalog.preferences.eventsEnabled && asset.event_id
          ? eventById.get(asset.event_id)
          : undefined;
      return {
        inherited: event ? [...event.tags, event.company].filter(Boolean) : [],
        direct: asset.tags,
      };
    },
    [eventById, catalog.preferences.eventsEnabled],
  );
  const value: DataContextValue = {
    ...catalog,
    assets,
    revision,
    isPending: pending > 0,
    getEvent,
    getAsset,
    getCollection,
    effectiveTags,
    mergeAssets,
    replaceAssets,
    refreshCatalog,
    reload: sync,
    setNamingRules: async (rules) => {
      await run(() => setNamingRulesAction(rules));
    },
    toggleFavourite: async (id) => {
      await run(
        () => toggleFavouriteAction(id),
        (a) => {
          if (a) mergeAssets([a]);
        },
      );
    },
    setFavourite: async (ids, v) => {
      await run(
        () => setFavouriteAction(ids, v),
        () => patch(ids, (a) => ({ ...a, is_favourite: v })),
      );
    },
    addTag: async (ids, tag) => {
      await run(
        () => addTagAction(ids, tag),
        () => patch(ids, (a) => ({ ...a, tags: sortTags([...a.tags, tag]) })),
      );
    },
    removeTag: async (ids, tag) => {
      await run(
        () => removeTagAction(ids, tag),
        () =>
          patch(ids, (a) => ({ ...a, tags: a.tags.filter((t) => t !== tag) })),
      );
    },
    addToCollection: async (ids, id) => {
      await run(
        () => addToCollectionAction(ids, id),
        () =>
          patch(ids, (a) => ({
            ...a,
            collection_ids: [...new Set([...a.collection_ids, id])],
          })),
      );
    },
    removeFromCollection: async (ids, id) => {
      await run(
        () => removeFromCollectionAction(ids, id),
        () =>
          patch(ids, (a) => ({
            ...a,
            collection_ids: a.collection_ids.filter((c) => c !== id),
          })),
      );
    },
    moveAssets: async (ids, id) => {
      await run(() => moveAssetsAction(ids, id), mergeAssets);
    },
    renameAsset: async (id, name) => {
      await run(
        () => renameAssetAction(id, name),
        (a) => {
          if (a) mergeAssets([a]);
        },
      );
    },
    bulkRename: (ids) => run(() => bulkRenameAction(ids)),
    createEvent: (input) => run(() => createEventAction(input)),
    updateEvent: async (id, input) => {
      await run(() => updateEventAction(id, input));
    },
    nextSequence: getNextSequenceAction,
    createCollection: (name, description) =>
      run(() => createCollectionAction(name, description)),
    renameCollection: async (id, name, description) => {
      await run(() => renameCollectionAction(id, name, description));
    },
    resolveReview: async (id) => {
      await run(() => resolveReviewAction(id));
    },
  };
  return (
    <DataContext.Provider value={value}>
      <LocaleProvider locale={catalog.preferences.locale}>
        {children}
      </LocaleProvider>
    </DataContext.Provider>
  );
}

export function useData() {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error("useData must be used within DataProvider");
  return ctx;
}
