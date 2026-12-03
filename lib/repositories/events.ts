import "server-only";

import { createDataClient } from "@/lib/db/data";
import { loadEventFieldValues } from "@/lib/repositories/fields";
import type { EventListItem } from "@/lib/catalog-types";
import type { EventRecord } from "@/lib/types";
import { mapEvent, type EventRow } from "@/lib/repositories/mappers";

function applyFieldValues(
  event: EventRecord,
  values: Record<string, string | null> | undefined,
): EventRecord {
  if (!values) return event;
  return {
    ...event,
    field_values: {
      ...values,
      company: event.company,
      instructor: event.instructor,
    },
  };
}

async function withFieldValues(events: EventRecord[]): Promise<EventRecord[]> {
  const values = await loadEventFieldValues(events.map((event) => event.id));
  return events.map((event) => applyFieldValues(event, values.get(event.id)));
}

function tagNameFromJoin(tags: unknown): string | null {
  if (!tags) return null;
  if (Array.isArray(tags)) {
    const first = tags[0] as { name?: string } | undefined;
    return first?.name ?? null;
  }
  if (typeof tags === "object" && tags !== null && "name" in tags) {
    return String((tags as { name: string }).name);
  }
  return null;
}

async function loadEventTags(
  eventIds: string[],
): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>();
  if (eventIds.length === 0) return map;
  const db = await createDataClient();
  const { data, error } = await db
    .from("event_tags")
    .select("event_id, tags(name)")
    .in("event_id", eventIds);
  if (error) throw error;
  for (const row of data ?? []) {
    const name = tagNameFromJoin(row.tags);
    if (!name) continue;
    const list = map.get(row.event_id) ?? [];
    list.push(name);
    map.set(row.event_id, list);
  }
  return map;
}

export async function listEvents(): Promise<EventRecord[]> {
  const db = await createDataClient();
  const { data, error } = await db
    .from("events")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) throw error;
  const rows = (data ?? []) as EventRow[];
  const tags = await loadEventTags(rows.map((r) => r.id));
  return withFieldValues(rows.map((r) => mapEvent(r, tags.get(r.id) ?? [])));
}

export async function getEventById(id: string): Promise<EventRecord | null> {
  const db = await createDataClient();
  const { data, error } = await db
    .from("events")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const tags = await loadEventTags([id]);
  const [event] = await withFieldValues([
    mapEvent(data as EventRow, tags.get(id) ?? []),
  ]);
  return event ?? null;
}

export async function createEvent(input: {
  company: string;
  event_name: string;
  start_date: string | null;
  end_date: string | null;
  instructor: string | null;
  details: string | null;
  tags: string[];
  legacy_source?: "google_drive" | null;
  legacy_source_id?: string | null;
  legacy_source_path?: string | null;
}): Promise<EventRecord> {
  const db = await createDataClient();
  const { data, error } = await db
    .from("events")
    .insert({
      company: input.company,
      event_name: input.event_name,
      start_date: input.start_date,
      end_date: input.end_date,
      instructor: input.instructor,
      details: input.details,
      status: "active",
      legacy_source: input.legacy_source ?? null,
      legacy_source_id: input.legacy_source_id ?? null,
      legacy_source_path: input.legacy_source_path ?? null,
    })
    .select("*")
    .single();
  if (error) throw error;
  const row = data as EventRow;

  if (input.tags.length > 0) {
    const { ensureTags, setEventTags } = await import(
      "@/lib/repositories/tags"
    );
    const tagIds = await ensureTags(input.tags);
    await setEventTags(row.id, tagIds);
  }

  return withFieldValues([mapEvent(row, input.tags)]).then(
    (events) => events[0],
  );
}

export async function getEventByLegacySourceId(
  legacySourceId: string,
): Promise<EventRecord | null> {
  const db = await createDataClient();
  const { data, error } = await db
    .from("events")
    .select("*")
    .eq("legacy_source", "google_drive")
    .eq("legacy_source_id", legacySourceId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const tags = await loadEventTags([data.id as string]);
  const [event] = await withFieldValues([
    mapEvent(data as EventRow, tags.get(data.id as string) ?? []),
  ]);
  return event ?? null;
}

export async function updateEvent(
  id: string,
  patch: Partial<{
    company: string;
    event_name: string;
    start_date: string | null;
    end_date: string | null;
    instructor: string | null;
    details: string | null;
    status: EventRecord["status"];
    tags: string[];
  }>,
): Promise<EventRecord> {
  const db = await createDataClient();
  const { tags, ...fields } = patch;
  if (Object.keys(fields).length > 0) {
    const { error } = await db.from("events").update(fields).eq("id", id);
    if (error) throw error;
  }
  const { listFieldDefinitions, saveFieldValues } = await import(
    "@/lib/repositories/fields"
  );
  const coreValues: Record<string, unknown> = {};
  for (const f of await listFieldDefinitions("event"))
    if (
      ["company", "instructor"].includes(f.key) &&
      fields[f.key as "company" | "instructor"] !== undefined
    )
      coreValues[f.key] = fields[f.key as "company" | "instructor"];
  if (Object.keys(coreValues).length)
    await saveFieldValues("event", id, coreValues);
  if (tags) {
    const { ensureTags, setEventTags } = await import(
      "@/lib/repositories/tags"
    );
    const tagIds = await ensureTags(tags);
    await setEventTags(id, tagIds);
  }
  const updated = await getEventById(id);
  if (!updated) throw new Error(`Event ${id} not found after update`);
  return updated;
}

export async function getEventAssetCounts(
  eventIds?: string[],
): Promise<Map<string, number>> {
  const db = await createDataClient();
  let query = db.from("assets").is("deleted_at", null).select("event_id");
  if (eventIds && eventIds.length > 0) query = query.in("event_id", eventIds);
  const { data, error } = await query;
  if (error) throw error;
  const map = new Map<string, number>();
  for (const row of data ?? []) {
    map.set(row.event_id, (map.get(row.event_id) ?? 0) + 1);
  }
  return map;
}

export async function getNextSequencePreview(eventId: string): Promise<number> {
  const db = await createDataClient();
  const { data, error } = await db
    .from("events")
    .select("sequence_counter")
    .eq("id", eventId)
    .single();
  if (error) throw error;
  return (data.sequence_counter as number) + 1;
}

export async function allocateSequences(
  eventId: string,
  count: number,
): Promise<number[]> {
  const db = await createDataClient();
  const { data, error } = await db.rpc("allocate_event_sequences", {
    p_event_id: eventId,
    p_count: count,
  });
  if (error) throw error;
  return data as number[];
}

export async function listEventsWithCounts(): Promise<EventListItem[]> {
  const events = await listEvents();
  if (events.length === 0) return [];
  const db = await createDataClient();
  const counts = await getEventAssetCounts(events.map((e) => e.id));

  // One cover photo per event: earliest created photo.
  const { data: covers, error } = await db
    .from("assets")
    .is("deleted_at", null)
    .select("id, event_id")
    .eq("media_type", "photo")
    .eq("status", "ready")
    .order("created_at", { ascending: true });
  if (error) throw error;

  const coverByEvent = new Map<string, string>();
  for (const row of covers ?? []) {
    if (!coverByEvent.has(row.event_id)) coverByEvent.set(row.event_id, row.id);
  }

  return events.map((event) => ({
    event,
    assetCount: counts.get(event.id) ?? 0,
    coverAssetId: coverByEvent.get(event.id) ?? null,
  }));
}
