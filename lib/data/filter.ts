import type { Asset, Collection, EventRecord, ReviewItem } from "@/lib/types";

export interface FilterParams {
  company?: string;
  event?: string;
  year?: string;
  instructor?: string;
  type?: string; // "photo" | "video"
  favourite?: string; // "1"
  collection?: string;
  tag?: string;
  review?: string; // "1"
  uploadedAfter?: string;
  uploadedBefore?: string;
  field?: string;
  fieldValue?: string;
  q?: string;
}

export function parseFilters(sp: URLSearchParams): FilterParams {
  const get = (k: string) => sp.get(k) ?? undefined;
  return {
    company: get("company"),
    event: get("event"),
    year: get("year"),
    instructor: get("instructor"),
    type: get("type"),
    favourite: get("favourite"),
    collection: get("collection"),
    tag: get("tag"),
    review: get("review"),
    q: get("q"),
    uploadedAfter: get("uploadedAfter"),
    uploadedBefore: get("uploadedBefore"),
    field: get("field"),
    fieldValue: get("fieldValue"),
  };
}

export function activeFilterCount(f: FilterParams): number {
  return (
    Object.entries(f).filter(([k, v]) => v && k !== "q").length + (f.q ? 1 : 0)
  );
}

export function applyFilters(
  assets: Asset[],
  {
    filters,
    events,
    reviews,
    effectiveTags,
  }: {
    filters: FilterParams;
    events: EventRecord[];
    reviews: ReviewItem[];
    effectiveTags: (a: Asset) => { inherited: string[]; direct: string[] };
  },
): Asset[] {
  const eventById = new Map(events.map((e) => [e.id, e]));
  const reviewedAssetIds = new Set(
    reviews
      .filter((r) => !r.resolved && r.entity_type === "asset")
      .map((r) => r.entity_id),
  );
  const reviewedEventIds = new Set(
    reviews
      .filter((r) => !r.resolved && r.entity_type === "event")
      .map((r) => r.entity_id),
  );

  return assets.filter((a) => {
    const ev = a.event_id ? eventById.get(a.event_id) : undefined;
    if (filters.company && ev?.company !== filters.company) return false;
    if (filters.event && a.event_id !== filters.event) return false;
    if (filters.year && String(ev?.year ?? "") !== filters.year) return false;
    if (filters.instructor && ev?.instructor !== filters.instructor)
      return false;
    if (filters.type && a.media_type !== filters.type) return false;
    if (filters.favourite === "1" && !a.is_favourite) return false;
    if (filters.collection && !a.collection_ids.includes(filters.collection))
      return false;
    if (filters.tag) {
      const { inherited, direct } = effectiveTags(a);
      if (![...inherited, ...direct].includes(filters.tag)) return false;
    }
    if (
      filters.review === "1" &&
      !(
        reviewedAssetIds.has(a.id) ||
        (a.event_id !== null && reviewedEventIds.has(a.event_id))
      )
    )
      return false;
    if (filters.q) {
      const q = filters.q.toLowerCase();
      const hay =
        `${a.display_filename} ${a.original_filename} ${ev?.company ?? ""} ${ev?.event_name ?? ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
