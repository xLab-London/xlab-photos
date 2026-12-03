export const FIELD_TYPES = [
  "text",
  "number",
  "date",
  "boolean",
  "single_select",
  "multi_select",
] as const;

export type FieldType = (typeof FIELD_TYPES)[number];

export interface FieldOptionInput {
  value: string;
  label: string;
}

export interface FieldDefinitionInput {
  key: string;
  label: string;
  fieldType: FieldType;
  required?: boolean;
  filterable?: boolean;
  includeInFilename?: boolean;
  options?: FieldOptionInput[];
}

export interface ParsedFieldValue {
  value_text: string | null;
  value_number: number | null;
  value_date: string | null;
  value_boolean: boolean | null;
  optionValues: string[];
}

const KEY_PATTERN = /^[a-z][a-z0-9_]*$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function assertFieldKey(key: string): string {
  const normalized = key.trim().toLowerCase().replace(/\s+/g, "_");
  if (!KEY_PATTERN.test(normalized)) {
    throw new Error(
      "Field key must start with a letter and use lowercase letters, numbers, or underscores",
    );
  }
  return normalized;
}

export function assertFieldDefinition(
  input: FieldDefinitionInput,
): FieldDefinitionInput {
  const key = assertFieldKey(input.key);
  const label = input.label.trim();
  if (!label) throw new Error("Field label is required");
  if (!FIELD_TYPES.includes(input.fieldType))
    throw new Error("Unsupported field type");
  const options = (input.options ?? []).map((option) => ({
    value: option.value.trim(),
    label: option.label.trim() || option.value.trim(),
  }));
  if (new Set(options.map((o) => o.value)).size !== options.length)
    throw new Error("Select options must have distinct values");
  if (
    (input.fieldType === "single_select" ||
      input.fieldType === "multi_select") &&
    options.length === 0
  ) {
    throw new Error("Select fields need at least one option");
  }
  if (
    input.fieldType !== "single_select" &&
    input.fieldType !== "multi_select" &&
    options.length > 0
  ) {
    throw new Error("Options are only valid for select fields");
  }
  return {
    ...input,
    key,
    label,
    options,
    required: Boolean(input.required),
    filterable: Boolean(input.filterable),
    includeInFilename: Boolean(input.includeInFilename),
  };
}

export function parseFieldValue(
  fieldType: FieldType,
  raw: unknown,
  options: FieldOptionInput[] = [],
): ParsedFieldValue {
  const empty: ParsedFieldValue = {
    value_text: null,
    value_number: null,
    value_date: null,
    value_boolean: null,
    optionValues: [],
  };
  if (raw == null || raw === "") return empty;

  if (fieldType === "text") {
    return { ...empty, value_text: String(raw).trim() };
  }
  if (fieldType === "number") {
    const value = typeof raw === "number" ? raw : Number(String(raw).trim());
    if (!Number.isFinite(value)) throw new Error("Expected a number");
    return { ...empty, value_number: value, value_text: String(value) };
  }
  if (fieldType === "date") {
    const value = String(raw).trim();
    if (
      !DATE_PATTERN.test(value) ||
      Number.isNaN(Date.parse(value + "T00:00:00Z")) ||
      new Date(value + "T00:00:00Z").toISOString().slice(0, 10) !== value
    )
      throw new Error("Expected a YYYY-MM-DD date");
    return { ...empty, value_date: value, value_text: value };
  }
  if (fieldType === "boolean") {
    const value = raw === true || raw === "true" || raw === "1";
    if (
      raw !== true &&
      raw !== false &&
      raw !== "true" &&
      raw !== "false" &&
      raw !== "1" &&
      raw !== "0"
    ) {
      throw new Error("Expected a boolean");
    }
    return {
      ...empty,
      value_boolean: value,
      value_text: value ? "true" : "false",
    };
  }

  const allowed = new Set(options.map((option) => option.value));
  if (
    fieldType === "multi_select" &&
    typeof raw === "string" &&
    raw.startsWith("[")
  ) {
    try {
      raw = JSON.parse(raw);
    } catch {
      throw new Error("Expected selected options");
    }
  }
  const values = Array.isArray(raw)
    ? raw.map((item) => String(item))
    : [String(raw)];
  const cleaned = values.map((value) => value.trim()).filter(Boolean);
  if (fieldType === "single_select" && cleaned.length > 1) {
    throw new Error("Single-select fields accept one option");
  }
  for (const value of cleaned) {
    if (!allowed.has(value)) throw new Error(`Unknown option: ${value}`);
  }
  return { ...empty, value_text: cleaned.join(", "), optionValues: cleaned };
}

export function fieldValueIsPresent(
  value: ParsedFieldValue | null | undefined,
): boolean {
  if (!value) return false;
  return Boolean(
    value.value_text?.trim() ||
      value.value_number != null ||
      value.value_date ||
      value.value_boolean != null ||
      value.optionValues.length > 0,
  );
}

/** Column/value pair used to verify the company and instructor backfill. */
export function coreFieldMatches(
  column: string | null,
  stored: string | null,
): boolean {
  const left = (column ?? "").trim();
  const right = (stored ?? "").trim();
  if (!left) return true;
  return left === right;
}
