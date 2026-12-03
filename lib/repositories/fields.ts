import "server-only";

import { withTenant } from "@/lib/db/pool";
import { createDataClient } from "@/lib/db/data";
import { requireWorkspaceId } from "@/lib/workspace";
import {
  assertFieldDefinition,
  parseFieldValue,
  type FieldDefinitionInput,
  type FieldType,
} from "@/lib/fields/validation";

export interface FieldDefinition {
  id: string;
  key: string;
  label: string;
  entityType: "event" | "asset";
  fieldType: FieldType;
  required: boolean;
  filterable: boolean;
  includeInFilename: boolean;
  position: number;
  options: Array<{ id: string; value: string; label: string }>;
}

interface DefinitionRow {
  id: string;
  key: string;
  label: string;
  entity_type: "event" | "asset";
  field_type: FieldType;
  required: boolean;
  filterable: boolean;
  include_in_filename: boolean;
  position: number;
}

export async function listFieldDefinitions(
  entityType?: "event" | "asset",
): Promise<FieldDefinition[]> {
  const db = await createDataClient();
  let query = db.from("custom_field_definitions").select("*").order("position");
  if (entityType) query = query.eq("entity_type", entityType);
  const { data, error } = await query;
  if (error) throw error;
  const rows = (data ?? []) as DefinitionRow[];
  if (rows.length === 0) return [];

  const { data: options, error: optionError } = await db
    .from("custom_field_options")
    .select("id, field_id, value, label, position")
    .in(
      "field_id",
      rows.map((row) => row.id),
    )
    .order("position");
  if (optionError) throw optionError;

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
  }));
}

export async function createFieldDefinition(
  input: FieldDefinitionInput & { entityType: "event" | "asset" },
): Promise<FieldDefinition> {
  const parsed = assertFieldDefinition(input);
  if (
    input.entityType === "event" &&
    ["company", "instructor"].includes(parsed.key) &&
    parsed.fieldType !== "text"
  )
    throw new Error("Company and instructor fields use text values");
  const db = await createDataClient();
  const workspaceId = await requireWorkspaceId();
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
    .single();
  if (error) throw error;

  if (parsed.options && parsed.options.length > 0) {
    const { error: optionError } = await db.from("custom_field_options").insert(
      parsed.options.map((option, index) => ({
        field_id: data.id,
        value: option.value,
        label: option.label,
        position: index,
      })),
    );
    if (optionError) throw optionError;
  }

  const match = (await listFieldDefinitions(input.entityType)).find(
    (field) => field.id === data.id,
  );
  if (!match) throw new Error("Field was not created");
  return match;
}

export async function upsertFieldValue(
  field: FieldDefinition,
  entityId: string,
  raw: unknown,
): Promise<void> {
  return saveFieldValues(field.entityType, entityId, { [field.key]: raw });
}
export async function saveFieldValues(
  entityType: "asset" | "event",
  entityId: string,
  values: Record<string, unknown>,
) {
  const db = await createDataClient(),
    fields = await listFieldDefinitions(entityType);
  // Parse all values before any write; then commit values and option links atomically.
  const parsed = fields
    .filter((f) => Object.hasOwn(values, f.key))
    .map((field) => ({
      field,
      value: parseFieldValue(field.fieldType, values[field.key], field.options),
    }));
  await withTenant(db.context, async (client) => {
    const target = await client.query(
      `SELECT id FROM ${entityType === "asset" ? "assets" : "events"} WHERE id=$1 FOR UPDATE`,
      [entityId],
    );
    if (!target.rowCount) throw new Error("Record unavailable");
    for (const { field, value: v } of parsed) {
      const result = await client.query(
        `INSERT INTO custom_field_values(workspace_id,field_id,entity_type,entity_id,value_text,value_number,value_date,value_boolean) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(field_id,entity_id) DO UPDATE SET value_text=EXCLUDED.value_text,value_number=EXCLUDED.value_number,value_date=EXCLUDED.value_date,value_boolean=EXCLUDED.value_boolean RETURNING id`,
        [
          db.context.workspaceId,
          field.id,
          entityType,
          entityId,
          v.value_text,
          v.value_number,
          v.value_date,
          v.value_boolean,
        ],
      );
      const valueId = result.rows[0].id;
      await client.query(
        "DELETE FROM custom_field_value_options WHERE value_id=$1",
        [valueId],
      );
      for (const option of field.options.filter((o) =>
        v.optionValues.includes(o.value),
      ))
        await client.query(
          "INSERT INTO custom_field_value_options(workspace_id,value_id,option_id) VALUES($1,$2,$3)",
          [db.context.workspaceId, valueId, option.id],
        );
      if (
        entityType === "event" &&
        (field.key === "company" || field.key === "instructor")
      )
        await client.query(`UPDATE events SET ${field.key}=$1 WHERE id=$2`, [
          field.key === "company" ? (v.value_text ?? "") : v.value_text,
          entityId,
        ]);
    }
  });
}
export async function loadFieldValues(
  entityType: "event" | "asset",
  entityIds: string[],
): Promise<Map<string, Record<string, string | null>>> {
  const map = new Map<string, Record<string, string | null>>();
  if (!entityIds.length) return map;
  const db = await createDataClient();
  return withTenant(db.context, async (client) => {
    const rows = await client.query(
      `SELECT v.entity_id,d.key,d.field_type,v.value_text,v.value_number,v.value_date,v.value_boolean,coalesce((SELECT jsonb_agg(o.value ORDER BY o.position) FROM custom_field_value_options vo JOIN custom_field_options o ON o.id=vo.option_id WHERE vo.value_id=v.id),'[]'::jsonb) AS options FROM custom_field_values v JOIN custom_field_definitions d ON d.id=v.field_id WHERE v.entity_type=$1 AND v.entity_id=ANY($2::uuid[])`,
      [entityType, entityIds],
    );
    for (const row of rows.rows) {
      const value =
        row.field_type === "multi_select"
          ? JSON.stringify(row.options)
          : row.field_type === "single_select"
            ? (row.options[0] ?? row.value_text)
            : (row.value_number ??
              row.value_date ??
              row.value_boolean ??
              row.value_text);
      const entry = map.get(row.entity_id) ?? {};
      entry[row.key] = value == null ? null : String(value);
      map.set(row.entity_id, entry);
    }
    return map;
  });
}
export async function loadEventFieldValues(ids: string[]) {
  return loadFieldValues("event", ids);
}
