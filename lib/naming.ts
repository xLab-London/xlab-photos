import type { EventRecord, NamingRules } from "./types"

export const DEFAULT_NAMING_RULES: NamingRules = {
  template: "{company}__{date}__{event}__{sequence}",
  sequencePadding: 4,
  includeInstructor: false,
}

const INVALID_FILENAME_CHARS = /[\\/:*?"<>|]/g

// Turns a human string into a filename-safe token while preserving Turkish
// characters. Collapses whitespace, strips invalid characters, and uses a
// single hyphen as the internal separator.
export function tokenize(value: string): string {
  return value
    .trim()
    .replace(INVALID_FILENAME_CHARS, "")
    .replace(/\s+/g, " ")
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
}

export function padSequence(seq: number, padding: number): string {
  return String(seq).padStart(padding, "0")
}

export function getExtension(filename: string): string {
  const idx = filename.lastIndexOf(".")
  if (idx <= 0) return ""
  return filename.slice(idx + 1).toLowerCase()
}

interface BuildNameArgs {
  event: Pick<EventRecord, "company" | "event_name" | "start_date" | "instructor">
  sequence: number
  extension: string
  rules?: NamingRules
  /** Extra filename tokens from custom fields, already tokenized or raw. */
  tokens?: Record<string, string | null | undefined>
}

// Builds the standardised display_filename stored on the asset row. This is
// purely a metadata value — it never renames the underlying Supabase Storage
// object at storage_path. Optional fields (date, instructor) are simply
// omitted when missing — never replaced with placeholder tokens.
export function clampSequencePadding(padding: number): number {
  if (!Number.isFinite(padding)) return DEFAULT_NAMING_RULES.sequencePadding
  return Math.min(8, Math.max(1, Math.trunc(padding)))
}

function renderTemplate(template: string, values: Record<string, string>): string {
  return template
    .split("__")
    .map((part) => {
      const token = part.match(/^\{([a-zA-Z0-9_]+)\}$/)
      if (!token) return part.trim()
      return values[token[1]] ?? ""
    })
    .filter(Boolean)
    .join("__")
}

export function buildDisplayFilename({
  event,
  sequence,
  extension,
  rules = DEFAULT_NAMING_RULES,
  tokens = {},
}: BuildNameArgs): string {
  let template = rules.template || DEFAULT_NAMING_RULES.template
  if (rules.includeInstructor && event.instructor && !template.includes("{instructor}")) {
    template = template.replace("{sequence}", "{instructor}__{sequence}")
  }

  const values: Record<string, string> = {
    company: event.company ? tokenize(event.company) : "",
    date: event.start_date ?? "",
    event: event.event_name ? tokenize(event.event_name) : "",
    instructor: rules.includeInstructor && event.instructor ? tokenize(event.instructor) : "",
    sequence: padSequence(sequence, clampSequencePadding(rules.sequencePadding)),
  }
  for (const [key, raw] of Object.entries(tokens)) {
    if (!raw?.trim() || key in values) continue
    values[key] = tokenize(raw)
  }

  const base = renderTemplate(template, values)
  const ext = extension ? `.${extension.toLowerCase().replace(/^\./, "")}` : ""
  return `${base}${ext}`
}
