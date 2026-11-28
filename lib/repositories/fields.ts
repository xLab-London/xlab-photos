import "server-only"

import { createDataClient } from "@/lib/db/data"
import { requireWorkspaceId } from "@/lib/workspace"
import {
  assertFieldDefinition,
  parseFieldValue,
  type FieldDefinitionInput,
  type FieldType,
} from "@/lib/fields/validation"

export interface FieldDefinition {
  id: string
  key: string
  label: string
  entityType: "event" | "asset"
  fieldType: FieldType
  required: boolean
  filterable: boolean
  includeInFilename: boolean
  position: number
  options: Array<{ id: string; value: string; label: string }>
}

interface DefinitionRow {
  id: string
  key: string
  label: string
  entity_type: "event" | "asset"
  field_type: FieldType
  required: boolean
  filterable: boolean
  include_in_filename: boolean
  position: number
}

export async function listFieldDefinitions(entityType?: "event" | "asset"): Promise<FieldDefinition[]> {
  const db = await createDataClient()
  let query = db.from("custom_field_definitions").select("*").order("position")
  if (entityType) query = query.eq("entity_type", entityType)
  const { data, error } = await query
  if (error) throw error
  const rows = (data ?? []) as DefinitionRow[]
  if (rows.length === 0) return []

  const { data: options, error: optionError } = await db
    .from("custom_field_options")
    .select("id, field_id, value, label, position")
    .in(
      "field_id",
      rows.map((row) => row.id),
    )
    .order("position")
  if (optionError) throw optionError

  return rows.map((row) => ({
    id: row.id,
    key: row.key,
    label: row.label,
    entityType: row.entity_type,
    fieldType: row.field_type,
    required: row.required,
    filterable: row.filterable,
    includeInFilename: row.include_in_filename,
    position: row.position,
    options: (options ?? [])
      .filter((option) => option.field_id === row.id)
      .map((option) => ({
        id: option.id as string,
        value: option.value as string,
        label: option.label as string,
      })),
  }))
}

export async function createFieldDefinition(input: FieldDefinitionInput & { entityType: "event" | "asset" }): Promise<FieldDefinition> {
  const parsed = assertFieldDefinition(input)
  const db = await createDataClient()
  const workspaceId = await requireWorkspaceId()
  const { data, error } = await db
    .from("custom_field_definitions")
    .insert({
      workspace_id: workspaceId,
      entity_type: input.entityType,
      key: parsed.key,
      label: parsed.label,
      field_type: parsed.fieldType,
      required: parsed.required,
      filterable: parsed.filterable,
      include_in_filename: parsed.includeInFilename,
    })
    .select("*")
    .single()
  if (error) throw error

  if (parsed.options && parsed.options.length > 0) {
    const { error: optionError } = await db.from("custom_field_options").insert(
      parsed.options.map((option, index) => ({
        field_id: data.id,
        value: option.value,
        label: option.label,
        position: index,
      })),
    )
    if (optionError) throw optionError
  }

  const match = (await listFieldDefinitions(input.entityType)).find((field) => field.id === data.id)
  if (!match) throw new Error("Field was not created")
  return match
}

export async function upsertFieldValue(
  field: FieldDefinition,
  entityId: string,
  raw: unknown,
): Promise<void> {
  const parsed = parseFieldValue(field.fieldType, raw, field.options)
  const db = await createDataClient()
  const { data, error } = await db
    .from("custom_field_values")
    .upsert(
      {
        field_id: field.id,
        entity_type: field.entityType,
        entity_id: entityId,
        value_text: parsed.value_text,
        value_number: parsed.value_number,
        value_date: parsed.value_date,
        value_boolean: parsed.value_boolean,
      },
      { onConflict: "field_id,entity_id" },
    )
    .select("id")
    .single()
  if (error) throw error

  if (field.fieldType === "single_select" || field.fieldType === "multi_select") {
    await db.from("custom_field_value_options").delete().eq("value_id", data.id)
    const optionIds = field.options
      .filter((option) => parsed.optionValues.includes(option.value))
      .map((option) => option.id)
    if (optionIds.length > 0) {
      const { error: linkError } = await db.from("custom_field_value_options").insert(
        optionIds.map((optionId) => ({ value_id: data.id, option_id: optionId })),
      )
      if (linkError) throw linkError
    }
  }

  if (field.entityType === "event" && (field.key === "company" || field.key === "instructor")) {
    const column = field.key === "company" ? parsed.value_text ?? "" : parsed.value_text
    const { error: eventError } = await db
      .from("events")
      .update({ [field.key]: column })
      .eq("id", entityId)
    if (eventError) throw eventError
  }
}

export async function loadEventFieldValues(eventIds: string[]): Promise<Map<string, Record<string, string | null>>> {
  const map = new Map<string, Record<string, string | null>>()
  if (eventIds.length === 0) return map
  const db = await createDataClient()
  const { data, error } = await db
    .from("custom_field_values")
    .select("entity_id, value_text, custom_field_definitions(key)")
    .eq("entity_type", "event")
    .in("entity_id", eventIds)
  if (error) throw error
  for (const row of data ?? []) {
    const key = Array.isArray(row.custom_field_definitions)
      ? row.custom_field_definitions[0]?.key
      : (row.custom_field_definitions as { key?: string } | null)?.key
    if (!key) continue
    const values = map.get(row.entity_id as string) ?? {}
    values[key] = (row.value_text as string | null) ?? null
    map.set(row.entity_id as string, values)
  }
  return map
}
