export const SENTINEL_TOKENS = [
  "[SIRKET_YOK]",
  "[ETKINLIK_YOK]",
  "[EGITMEN_YOK]",
  "[DETAY_YOK]",
  "[SOYAD_YOK]",
  "[TARIH_YOK]",
  "[TAM_TARIH_YOK]",
  "[YIL_YOK]",
  "[AY_YOK]",
  "[GUN_YOK]",
  "[YIL_KONTROL]",
] as const

export type FolderKind = "Etkinlik klasörü" | "Alt klasör" | "Kısayol" | "Kısayol hedefi" | "Koleksiyon" | string

export interface FolderCatalogueRow {
  kayit: string
  company: string | null
  eventName: string | null
  instructor: string | null
  startDate: string | null
  endDate: string | null
  dateDisplay: string | null
  year: number | null
  details: string | null
  kind: FolderKind
  currentFolderName: string
  suggestedFolderName: string
  driveLink: string | null
  parentPath: string
  photoCount: number
  videoCount: number
  otherCount: number
  fileTotal: number
  subfolderCount: number
  missingInfo: string
  controlNote: string
  driveId: string | null
}

export interface FileSuggestionRow {
  fileKayit: string
  company: string | null
  eventName: string | null
  instructor: string | null
  eventDate: string | null
  originalFilename: string
  suggestedFilename: string
  folderKayit: string
  currentFolderName: string
  fileLink: string | null
  fileKind: "Fotoğraf" | "Video" | "Diğer" | string
  sizeBytes: number
  folderPath: string
  driveFileId: string | null
}

export interface Catalogue {
  folders: FolderCatalogueRow[]
  files: FileSuggestionRow[]
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

export function isSentinel(value: string | null | undefined): boolean {
  if (value == null) return true
  const v = String(value).trim()
  if (!v) return true
  if (SENTINEL_TOKENS.includes(v as (typeof SENTINEL_TOKENS)[number])) return true
  if (v.includes("[") && v.includes("_YOK]")) return true
  if (v.includes("[YIL_KONTROL]")) return true
  return false
}

export function cleanText(value: unknown): string | null {
  if (value == null) return null
  const s = String(value).trim()
  if (isSentinel(s)) return null
  return s
}

/** Excel serial date (days since 1899-12-30) → YYYY-MM-DD */
export function excelSerialToIso(serial: number): string {
  const utc = Date.UTC(1899, 11, 30) + Math.round(serial) * 86400000
  return new Date(utc).toISOString().slice(0, 10)
}

export function parseCatalogueDate(tarihBilgisi: unknown, serialOrSentinel: unknown): string | null {
  const display = cleanText(tarihBilgisi)
  if (display && ISO_DATE.test(display)) return display
  if (typeof serialOrSentinel === "number" && Number.isFinite(serialOrSentinel) && serialOrSentinel > 20000) {
    return excelSerialToIso(serialOrSentinel)
  }
  const asNum = typeof serialOrSentinel === "string" ? Number(serialOrSentinel) : NaN
  if (Number.isFinite(asNum) && asNum > 20000 && !isSentinel(String(serialOrSentinel))) {
    return excelSerialToIso(asNum)
  }
  return null
}

export function parseYear(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value > 1900 && value < 2100) {
    return Math.trunc(value)
  }
  const t = cleanText(value)
  if (!t) return null
  const n = Number(t)
  if (Number.isFinite(n) && n > 1900 && n < 2100) return Math.trunc(n)
  return null
}

function num(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

function cell(row: Record<string, unknown>, header: string): unknown {
  return row[header]
}

/** Explicit source-column mapping for the legacy catalogue workbook. */
export const FOLDER_FIELD_COLUMNS = {
  company: "Şirket",
  event_name: "Etkinlik",
  instructor: "Eğitmen / kişi",
  date_display: "Tarih bilgisi",
  start_date: "Başlangıç",
  end_date: "Bitiş",
  year: "Yıl",
  details: "Diğer detaylar",
} as const

export const FILE_FIELD_COLUMNS = {
  company: "Şirket",
  event_name: "Etkinlik",
  instructor: "Eğitmen / kişi",
  event_date: "Etkinlik tarihi",
} as const

export function mapFolderRow(row: Record<string, unknown>): FolderCatalogueRow {
  return {
    kayit: String(cell(row, "Kayıt") ?? "").trim(),
    company: cleanText(cell(row, FOLDER_FIELD_COLUMNS.company)),
    eventName: cleanText(cell(row, FOLDER_FIELD_COLUMNS.event_name)),
    instructor: cleanText(cell(row, FOLDER_FIELD_COLUMNS.instructor)),
    startDate: parseCatalogueDate(cell(row, FOLDER_FIELD_COLUMNS.date_display), cell(row, FOLDER_FIELD_COLUMNS.start_date)),
    endDate: parseCatalogueDate(null, cell(row, FOLDER_FIELD_COLUMNS.end_date)),
    dateDisplay: cleanText(cell(row, FOLDER_FIELD_COLUMNS.date_display)),
    year: parseYear(cell(row, FOLDER_FIELD_COLUMNS.year)),
    details: cleanText(cell(row, FOLDER_FIELD_COLUMNS.details)),
    kind: String(cell(row, "Kayıt türü") ?? "").trim(),
    currentFolderName: String(cell(row, "Mevcut klasör adı") ?? "").trim(),
    suggestedFolderName: String(cell(row, "Önerilen klasör adı") ?? "").trim(),
    driveLink: cleanText(cell(row, "Klasör / kısayol bağlantısı")),
    parentPath: String(cell(row, "Üst klasör yolu") ?? "").trim(),
    photoCount: num(cell(row, "Fotoğraf (doğrudan)")),
    videoCount: num(cell(row, "Video (doğrudan)")),
    otherCount: num(cell(row, "Diğer dosya (doğrudan)")),
    fileTotal: num(cell(row, "Dosya toplamı (doğrudan)")),
    subfolderCount: num(cell(row, "Alt klasör sayısı")),
    missingInfo: String(cell(row, "Eksik bilgiler") ?? "").trim(),
    controlNote: String(cell(row, "Kontrol notu") ?? "").trim(),
    driveId: cleanText(cell(row, "Drive kimliği")),
  }
}

export function mapFileRow(row: Record<string, unknown>): FileSuggestionRow {
  return {
    fileKayit: String(cell(row, "Dosya kaydı") ?? "").trim(),
    company: cleanText(cell(row, FILE_FIELD_COLUMNS.company)),
    eventName: cleanText(cell(row, FILE_FIELD_COLUMNS.event_name)),
    instructor: cleanText(cell(row, FILE_FIELD_COLUMNS.instructor)),
    eventDate: parseCatalogueDate(cell(row, FILE_FIELD_COLUMNS.event_date), cell(row, FILE_FIELD_COLUMNS.event_date)),
    originalFilename: String(cell(row, "Mevcut dosya adı") ?? "").trim(),
    suggestedFilename: String(cell(row, "Önerilen dosya adı") ?? "").trim(),
    folderKayit: String(cell(row, "Klasör kaydı") ?? "").trim(),
    currentFolderName: String(cell(row, "Mevcut klasör adı") ?? "").trim(),
    fileLink: cleanText(cell(row, "Dosya bağlantısı")),
    fileKind: String(cell(row, "Dosya türü") ?? "").trim(),
    sizeBytes: num(cell(row, "Boyut (bayt)")),
    folderPath: String(cell(row, "Klasör yolu") ?? "").trim(),
    driveFileId: cleanText(cell(row, "Drive dosya kimliği")),
  }
}

export async function loadCatalogue(excelPath: string): Promise<Catalogue> {
  const { createRequire } = await import("node:module")
  const require = createRequire(import.meta.url)
  const ExcelJS = require("exceljs") as typeof import("exceljs")
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.readFile(excelPath)

  const folderSheet = workbook.getWorksheet("Klasör Kataloğu")
  const fileSheet = workbook.getWorksheet("Dosya İsim Önerileri")
  if (!folderSheet) throw new Error('Missing sheet "Klasör Kataloğu"')
  if (!fileSheet) throw new Error('Missing sheet "Dosya İsim Önerileri"')

  const folders = rowsFromSheet(folderSheet).map(mapFolderRow).filter((r) => r.kayit)
  const files = rowsFromSheet(fileSheet).map(mapFileRow).filter((r) => r.fileKayit)
  return { folders, files }
}

function rowsFromSheet(sheet: import("exceljs").Worksheet): Record<string, unknown>[] {
  const headerRow = sheet.getRow(1)
  const headers: string[] = []
  headerRow.eachCell({ includeEmpty: false }, (cell, col) => {
    headers[col] = String(cell.value ?? "").trim()
  })
  const rows: Record<string, unknown>[] = []
  sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber === 1) return
    const obj: Record<string, unknown> = {}
    headers.forEach((header, col) => {
      if (!header) return
      obj[header] = unwrapCell(row.getCell(col).value)
    })
    rows.push(obj)
  })
  return rows
}

function unwrapCell(value: unknown): unknown {
  if (value == null) return null
  if (typeof value === "object" && value !== null && "text" in value && typeof (value as { text: string }).text === "string") {
    return (value as { text: string }).text
  }
  if (typeof value === "object" && value !== null && "result" in value) {
    return (value as { result: unknown }).result
  }
  if (typeof value === "object" && value !== null && "hyperlink" in value) {
    const v = value as { text?: unknown; hyperlink?: unknown }
    return v.text ?? v.hyperlink
  }
  return value
}

export function folderFullPath(folder: FolderCatalogueRow): string {
  return [folder.parentPath, folder.currentFolderName].filter(Boolean).join("/").replace(/\/+/g, "/")
}

export function resolveParentEventKayit(
  folderKayit: string,
  foldersByKayit: Map<string, FolderCatalogueRow>,
): string | null {
  let current = foldersByKayit.get(folderKayit)
  const seen = new Set<string>()
  while (current) {
    if (seen.has(current.kayit)) return null
    seen.add(current.kayit)
    if (current.kind === "Etkinlik klasörü") return current.kayit
    if (current.kind === "Koleksiyon" || current.kind === "Kısayol" || current.kind === "Kısayol hedefi") {
      return null
    }
    const parentPath = current.parentPath
    const parent =
      [...foldersByKayit.values()].find((f) => folderFullPath(f) === parentPath) ??
      [...foldersByKayit.values()].find(
        (f) => f.kind === "Etkinlik klasörü" && parentPath.endsWith(`/${f.currentFolderName}`),
      )
    if (!parent) return null
    current = parent
  }
  return null
}
