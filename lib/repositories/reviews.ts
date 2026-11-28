import "server-only"

import { createDataClient } from "@/lib/db/data"
import type { ReviewItem, ReviewReason } from "@/lib/types"
import { mapReview, type ReviewRow } from "@/lib/repositories/mappers"
import type { EventRecord } from "@/lib/types"
import { listFieldDefinitions } from "@/lib/repositories/fields"
import { fieldValueIsPresent, parseFieldValue } from "@/lib/fields/validation"

export async function listReviews(limit = 100): Promise<ReviewItem[]> {
  const db = await createDataClient()
  const { data, error } = await db
    .from("review_items")
    .select("*")
    .eq("resolved", false)
    .order("created_at", { ascending: false })
    .limit(limit)
  if (error) throw error
  return ((data ?? []) as ReviewRow[]).map(mapReview)
}

export async function createReviewItem(input: {
  reason: ReviewReason
  entity_type: "asset" | "event"
  entity_id: string
  note: string
}): Promise<ReviewItem> {
  const db = await createDataClient()
  const { data, error } = await db
    .from("review_items")
    .insert({
      reason: input.reason,
      entity_type: input.entity_type,
      entity_id: input.entity_id,
      note: input.note,
      resolved: false,
    })
    .select("*")
    .single()
  if (error) throw error
  return mapReview(data as ReviewRow)
}

export async function resolveReview(id: string): Promise<void> {
  const db = await createDataClient()
  const { error } = await db
    .from("review_items")
    .update({ resolved: true, resolved_at: new Date().toISOString() })
    .eq("id", id)
  if (error) throw error
}

export async function ensureEventReviewItems(event: EventRecord): Promise<void> {
  const fields = await listFieldDefinitions("event").catch(() => [])
  const checks: Array<{ reason: ReviewReason; ok: boolean; note: string }> = []

  for (const field of fields) {
    if (!field.required) continue
    const raw = event.field_values?.[field.key] ?? (field.key === "company" ? event.company : field.key === "instructor" ? event.instructor : null)
    let ok = Boolean(raw && String(raw).trim())
    try {
      ok = fieldValueIsPresent(parseFieldValue(field.fieldType, raw, field.options))
    } catch {
      ok = false
    }
    const reason: ReviewReason =
      field.key === "company"
        ? "missing_company"
        : field.key === "instructor"
          ? "missing_instructor"
          : "missing_required_field"
    checks.push({ reason, ok, note: `${field.label} eksik` })
  }

  if (!fields.some((field) => field.key === "company")) {
    checks.push({
      reason: "missing_company",
      ok: Boolean(event.company?.trim()),
      note: "Şirket adı eksik",
    })
  }

  checks.push(
    { reason: "missing_event_name", ok: Boolean(event.event_name?.trim()), note: "Etkinlik adı eksik" },
    { reason: "missing_date", ok: Boolean(event.start_date), note: "Başlangıç tarihi eksik" },
  )

  const db = await createDataClient()
  for (const check of checks) {
    const { data } = await db
      .from("review_items")
      .select("id")
      .eq("entity_type", "event")
      .eq("entity_id", event.id)
      .eq("reason", check.reason)
      .eq("resolved", false)
      .maybeSingle()

    if (check.ok) {
      if (data?.id) await resolveReview(data.id as string)
      continue
    }
    if (data) continue
    await createReviewItem({
      reason: check.reason,
      entity_type: "event",
      entity_id: event.id,
      note: check.note,
    })
  }
}
