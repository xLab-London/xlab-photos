import { randomUUID } from "node:crypto"
import { openAsBlob } from "node:fs"
import { mkdtemp, rm, unlink } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { generateDisplayFilename } from "@/lib/assets"
import { DEFAULT_NAMING_RULES, getExtension } from "@/lib/naming"
import { STORAGE_BUCKET, buildOriginalPath } from "@/lib/storage/paths"
import { normalizeMime, validateUploadFile } from "@/lib/upload/validation"
import {
  loadCatalogue,
  resolveParentEventKayit,
  type FolderCatalogueRow,
} from "@/lib/migration/excel/catalogue"
import {
  downloadDriveFileToPath,
  getAssetMetadata,
  getDriveConfigStatus,
  type MigrationReport,
} from "@/lib/migration/google-drive"
import { migrationClient } from "@/lib/migration/db"
import { storageProvider } from "@/lib/storage/provider"
import type { NamingRules, ReviewReason } from "@/lib/types"

export interface RunMigrationOptions {
  excelPath: string
  dryRun?: boolean
  limitEvents?: number
  onlyKayit?: string
  resume?: boolean
}

function placeholderEventName(folder: FolderCatalogueRow): string {
  return folder.eventName ?? folder.currentFolderName ?? folder.kayit
}

function placeholderCompany(folder: FolderCatalogueRow): string {
  return folder.company ?? "Bilinmeyen şirket"
}

function reviewsForFolder(folder: FolderCatalogueRow): Array<{ reason: ReviewReason; note: string }> {
  const notes: Array<{ reason: ReviewReason; note: string }> = []
  if (!folder.company) notes.push({ reason: "missing_company", note: folder.missingInfo || "Şirket eksik" })
  if (!folder.eventName) notes.push({ reason: "missing_event_name", note: folder.missingInfo || "Etkinlik adı eksik" })
  if (!folder.startDate) notes.push({ reason: "missing_date", note: folder.missingInfo || "Tarih eksik / kısmi" })
  if (!folder.instructor) notes.push({ reason: "missing_instructor", note: folder.missingInfo || "Eğitmen eksik" })
  return notes
}

export async function runMigration(options: RunMigrationOptions): Promise<MigrationReport> {
  const report: MigrationReport = {
    eventsCreated: 0,
    assetsCreated: 0,
    assetsUploaded: 0,
    assetsSkipped: 0,
    reviewFlags: 0,
    errors: 0,
    errorMessages: [],
  }

  const catalogue = await loadCatalogue(options.excelPath)
  const foldersByKayit = new Map(catalogue.folders.map((f) => [f.kayit, f]))

  console.log(`[migrate] catalogue folders=${catalogue.folders.length} files=${catalogue.files.length}`)

  let eventFolders = catalogue.folders.filter((f) => f.kind === "Etkinlik klasörü")
  if (options.onlyKayit) {
    eventFolders = eventFolders.filter((f) => f.kayit === options.onlyKayit)
    if (eventFolders.length === 0) {
      throw new Error(`No Etkinlik klasörü with Kayıt ${options.onlyKayit}`)
    }
  }
  if (options.limitEvents && options.limitEvents > 0) {
    eventFolders = eventFolders.slice(0, options.limitEvents)
  }

  const allowedKayit = new Set(eventFolders.map((f) => f.kayit))
  for (const f of catalogue.folders) {
    if (f.kind !== "Alt klasör") continue
    const parent = resolveParentEventKayit(f.kayit, foldersByKayit)
    if (parent && allowedKayit.has(parent)) allowedKayit.add(f.kayit)
  }

  const files = catalogue.files.filter((file) => allowedKayit.has(file.folderKayit))
  const uniqueFileIds = new Set(files.map((f) => f.driveFileId).filter(Boolean))

  console.log(
    `[migrate] selected event folders=${eventFolders.length} file rows=${files.length} unique drive ids=${uniqueFileIds.size}`,
  )

  const kindCounts = catalogue.folders.reduce<Record<string, number>>((acc, f) => {
    acc[f.kind] = (acc[f.kind] ?? 0) + 1
    return acc
  }, {})
  console.log("[migrate] folder kinds", kindCounts)

  if (options.dryRun) {
    const missingDates = eventFolders.filter((f) => !f.startDate).length
    const missingNames = eventFolders.filter((f) => !f.eventName).length
    const missingCompany = eventFolders.filter((f) => !f.company).length
    const missingInstructor = eventFolders.filter((f) => !f.instructor).length
    const otherFiles = files.filter((f) => f.fileKind === "Diğer").length
    const unmapped = files.filter((f) => !resolveParentEventKayit(f.folderKayit, foldersByKayit)).length
    const expectedPhotos = eventFolders.reduce((n, f) => n + f.photoCount, 0)
    const expectedVideos = eventFolders.reduce((n, f) => n + f.videoCount, 0)
    report.reviewFlags = missingDates + missingNames + missingCompany + missingInstructor + otherFiles + unmapped
    console.log(
      `[migrate:dry-run] missing_date=${missingDates} missing_event_name=${missingNames} missing_company=${missingCompany} missing_instructor=${missingInstructor} other_files=${otherFiles} unmapped_files=${unmapped} expected_photos=${expectedPhotos} expected_videos=${expectedVideos}`,
    )
    return report
  }

  const driveStatus = getDriveConfigStatus()
  if (!driveStatus.configured) {
    throw new Error(`Google Drive is not configured. Missing: ${driveStatus.missing.join(", ")}`)
  }

  const db = migrationClient()
  const { data: workspace, error: workspaceError } = await db
    .from("workspaces")
    .select("id")
    .eq("id", process.env.IMPORT_WORKSPACE_ID)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle()
  if (workspaceError || !workspace) {
    throw new Error("Workspace is not initialized. Apply database migrations before importing.")
  }
  const workspaceId = workspace.id as string

  const { data: namingRow } = await db.from("app_settings").select("value").eq("key", "naming_rules").maybeSingle()
  const raw = (namingRow?.value ?? {}) as Partial<NamingRules>
  const naming: NamingRules = {
    template: typeof raw.template === "string" ? raw.template : DEFAULT_NAMING_RULES.template,
    sequencePadding: typeof raw.sequencePadding === "number" ? raw.sequencePadding : DEFAULT_NAMING_RULES.sequencePadding,
    includeInstructor: raw.includeInstructor ?? DEFAULT_NAMING_RULES.includeInstructor,
  }

  const { data: job, error: jobError } = await db
    .from("processing_jobs")
    .insert({
      type: "migration_import",
      status: "processing",
      progress_current: 0,
      progress_total: uniqueFileIds.size,
      started_at: new Date().toISOString(),
      metadata: { excel: options.excelPath, onlyKayit: options.onlyKayit ?? null },
    })
    .select("id")
    .single()
  if (jobError) throw jobError
  const jobId = job.id as string

  const eventIdByKayit = new Map<string, string>()

  for (const folder of eventFolders) {
    if (!folder.driveId) {
      report.errors++
      report.errorMessages.push(`${folder.kayit}: missing Drive kimliği`)
      continue
    }
    const { data: existing } = await db
      .from("events")
      .select("id")
      .eq("legacy_source", "google_drive")
      .eq("legacy_source_id", folder.driveId)
      .maybeSingle()
    if (existing) {
      eventIdByKayit.set(folder.kayit, existing.id as string)
      continue
    }
    const { data: created, error: eventError } = await db
      .from("events")
      .insert({
        company: placeholderCompany(folder),
        event_name: placeholderEventName(folder),
        start_date: folder.startDate,
        end_date: folder.endDate,
        instructor: folder.instructor,
        details: folder.details,
        status: "active",
        legacy_source: "google_drive",
        legacy_source_id: folder.driveId,
        legacy_source_path: [folder.parentPath, folder.currentFolderName].filter(Boolean).join("/"),
      })
      .select("id")
      .single()
    if (eventError) throw eventError
    const eventId = created.id as string
    eventIdByKayit.set(folder.kayit, eventId)
    report.eventsCreated++
    for (const extra of reviewsForFolder(folder)) {
      await db.from("review_items").insert({
        reason: extra.reason,
        entity_type: "event",
        entity_id: eventId,
        note: `${folder.kayit}: ${extra.note}`,
        resolved: false,
      })
      report.reviewFlags++
    }
  }

  const collectionIdByKayit = new Map<string, string>()
  if (!options.onlyKayit) {
    const { data: existingCols } = await db.from("collections").select("id, name")
    for (const folder of catalogue.folders.filter((f) => f.kind === "Koleksiyon")) {
      const name = folder.currentFolderName || folder.eventName || folder.kayit
      const found = (existingCols ?? []).find((c) => c.name === name)
      if (found) {
        collectionIdByKayit.set(folder.kayit, found.id as string)
        continue
      }
      const { data: col, error: colError } = await db
        .from("collections")
        .insert({ name, description: folder.details })
        .select("id")
        .single()
      if (colError) throw colError
      collectionIdByKayit.set(folder.kayit, col.id as string)
    }
  }

  const importedAssetByDriveId = new Map<string, string>()
  let processed = 0
  const seenDriveIds = new Set<string>()

  for (const file of files) {
    if (!file.driveFileId) {
      report.errors++
      report.errorMessages.push(`${file.fileKayit}: missing Drive dosya kimliği`)
      continue
    }
    if (seenDriveIds.has(file.driveFileId)) {
      report.assetsSkipped++
      continue
    }
    seenDriveIds.add(file.driveFileId)

    const parentKayit = resolveParentEventKayit(file.folderKayit, foldersByKayit)
    const eventId = parentKayit ? eventIdByKayit.get(parentKayit) : undefined
    if (!eventId) {
      report.errors++
      report.errorMessages.push(`${file.fileKayit}: could not map to an Event (${file.folderKayit})`)
      continue
    }

    if (file.fileKind === "Diğer") {
      await db.from("review_items").insert({
        reason: "unknown_file_type",
        entity_type: "event",
        entity_id: eventId,
        note: `${file.originalFilename} (${file.fileKayit}) skipped — Diğer`,
        resolved: false,
      })
      report.reviewFlags++
      continue
    }

    const { data: existingAsset } = await db
      .from("assets")
      .select("id")
      .eq("legacy_source", "google_drive")
      .eq("legacy_source_id", file.driveFileId)
      .maybeSingle()
    if (existingAsset) {
      report.assetsSkipped++
      importedAssetByDriveId.set(file.driveFileId, existingAsset.id as string)
      processed++
      await db
        .from("processing_jobs")
        .update({ progress_current: processed, error_count: report.errors })
        .eq("id", jobId)
      continue
    }

    try {
      const { data: eventRow, error: evErr } = await db.from("events").select("*").eq("id", eventId).single()
      if (evErr || !eventRow) throw new Error(`Event ${eventId} missing`)

      const mime = normalizeMime(file.originalFilename, "")
      const validation = validateUploadFile({
        name: file.originalFilename,
        type: mime,
        size: file.sizeBytes || 1,
      })
      if (!validation.ok) {
        await db.from("review_items").insert({
          reason: "unknown_file_type",
          entity_type: "event",
          entity_id: eventId,
          note: validation.error ?? file.originalFilename,
          resolved: false,
        })
        report.reviewFlags++
        continue
      }

      const meta = await getAssetMetadata(file.driveFileId)
      if (!meta) {
        await db.from("review_items").insert({
          reason: "import_mapping_problem",
          entity_type: "event",
          entity_id: eventId,
          note: `Drive file not found: ${file.driveFileId} (${file.originalFilename})`,
          resolved: false,
        })
        report.reviewFlags++
        report.errors++
        continue
      }
      if (meta.mimeType.startsWith("application/vnd.google-apps")) {
        await db.from("review_items").insert({
          reason: "unknown_file_type",
          entity_type: "event",
          entity_id: eventId,
          note: `Skipped Google-native file ${file.originalFilename} (${meta.mimeType})`,
          resolved: false,
        })
        report.reviewFlags++
        continue
      }

      const extension = getExtension(file.originalFilename) || "bin"
      const tempDir = await mkdtemp(join(tmpdir(), "photo-manager-migrate-"))
      const tempPath = join(tempDir, `${file.fileKayit}.${extension}`)
      let downloadedBytes = 0
      try {
        downloadedBytes = await downloadDriveFileToPath(file.driveFileId, tempPath)
      } catch (downloadErr) {
        await rm(tempDir, { recursive: true, force: true })
        throw downloadErr
      }

      if (file.sizeBytes > 0 && downloadedBytes > 0) {
        const delta = Math.abs(downloadedBytes - file.sizeBytes) / file.sizeBytes
        if (delta > 0.05) {
          await db.from("review_items").insert({
            reason: "import_mapping_problem",
            entity_type: "event",
            entity_id: eventId,
            note: `Size mismatch ${file.originalFilename}: excel=${file.sizeBytes} downloaded=${downloadedBytes}`,
            resolved: false,
          })
          report.reviewFlags++
        }
      }

      const { data: sequences, error: seqError } = await db.rpc("allocate_event_sequences", {
        p_event_id: eventId,
        p_count: 1,
      })
      if (seqError) {
        await rm(tempDir, { recursive: true, force: true })
        throw seqError
      }
      const sequence = (sequences as number[])[0]
      const assetId = randomUUID()
      const displayFilename = generateDisplayFilename({
        event: {
          company: eventRow.company as string,
          event_name: eventRow.event_name as string,
          start_date: (eventRow.start_date as string | null) ?? null,
          instructor: (eventRow.instructor as string | null) ?? null,
        },
        sequence,
        extension,
        rules: naming,
      })
      const storagePath = buildOriginalPath(assetId, extension, workspaceId)
      const isVideo = mime.startsWith("video/") || ["mp4", "mov"].includes(extension)
      const contentType = mime || meta.mimeType

      const { error: insertError } = await db.from("assets").insert({
        id: assetId,
        event_id: eventId,
        storage_bucket: STORAGE_BUCKET,
        storage_path: storagePath,
        original_filename: file.originalFilename,
        display_filename: displayFilename,
        mime_type: contentType,
        media_type: isVideo ? "video" : "photo",
        file_extension: extension,
        file_size: downloadedBytes,
        status: "pending",
        sequence_number: sequence,
        legacy_source: "google_drive",
        legacy_source_id: file.driveFileId,
        legacy_source_path: [file.folderPath, file.originalFilename].filter(Boolean).join("/"),
      })
      if (insertError) {
        await rm(tempDir, { recursive: true, force: true })
        throw insertError
      }

      try {
        // openAsBlob defaults to application/octet-stream; Storage enforces allowed_mime_types.
        const blob = await openAsBlob(tempPath, { type: contentType })
        const uploadError = await storageProvider().write(storagePath, Buffer.from(await blob.arrayBuffer()), contentType).then(() => null).catch(error => error as Error)
        if (uploadError) {
          await db.from("assets").delete().eq("id", assetId)
          throw uploadError
        }

        const { error: readyError } = await db.from("assets").update({ status: "ready" }).eq("id", assetId)
        if (readyError) {
          await storageProvider().remove(storagePath)
          throw readyError
        }
      } finally {
        await unlink(tempPath).catch(() => undefined)
        await rm(tempDir, { recursive: true, force: true }).catch(() => undefined)
      }

      importedAssetByDriveId.set(file.driveFileId, assetId)
      report.assetsCreated++
      report.assetsUploaded++
    } catch (err) {
      report.errors++
      const message = err instanceof Error ? err.message : String(err)
      report.errorMessages.push(`${file.fileKayit}: ${message}`)
      console.error(`[migrate] ${file.fileKayit}`, err)
      await db.from("review_items").insert({
        reason: "upload_failed",
        entity_type: "event",
        entity_id: eventId,
        note: `${file.originalFilename}: ${message}`,
        resolved: false,
      })
      report.reviewFlags++
    }

    processed++
    await db
      .from("processing_jobs")
      .update({ progress_current: processed, error_count: report.errors })
      .eq("id", jobId)
  }

  if (collectionIdByKayit.size > 0) {
    for (const file of catalogue.files) {
      const colId = collectionIdByKayit.get(file.folderKayit)
      if (!colId || !file.driveFileId) continue
      const assetId = importedAssetByDriveId.get(file.driveFileId)
      if (!assetId) continue
      await db.from("collection_assets").upsert(
        { collection_id: colId, asset_id: assetId },
        { onConflict: "collection_id,asset_id", ignoreDuplicates: true },
      )
    }
  }

  const jobStatus =
    report.errors > 0 ? (report.assetsUploaded > 0 ? "completed_with_errors" : "failed") : "completed"
  await db
    .from("processing_jobs")
    .update({
      status: jobStatus,
      error_count: report.errors,
      completed_at: new Date().toISOString(),
    })
    .eq("id", jobId)

  await db.from("activity_logs").insert({
    action_type: "migration_completed",
    entity_type: "system",
    entity_id: jobId,
    description: `Arşiv aktarımı: ${report.eventsCreated} etkinlik, ${report.assetsUploaded} dosya yüklendi, ${report.assetsSkipped} atlandı, ${report.errors} hata`,
    metadata: { ...report, errorMessages: report.errorMessages.slice(0, 50) },
  })

  return report
}
