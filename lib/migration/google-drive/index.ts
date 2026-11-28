/**
 * Google Drive migration-only service layer.
 *
 * Google Drive is NOT part of the application's runtime architecture.
 * Nothing outside lib/migration/ may import this file. Drive is read-only.
 */

import { createWriteStream } from "node:fs"
import { pipeline } from "node:stream/promises"
import { google } from "googleapis"
import type { drive_v3 } from "googleapis"
import { Readable } from "node:stream"

export interface DriveConfigStatus {
  configured: boolean
  rootFolderId: string | null
  rootFolderName: string
  missing: string[]
}

const REQUIRED_ENV = [
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "GOOGLE_REFRESH_TOKEN",
  "GOOGLE_DRIVE_ROOT_FOLDER_ID",
] as const

const FILE_FIELDS =
  "id,name,mimeType,size,createdTime,modifiedTime,parents,thumbnailLink,webViewLink,shortcutDetails"

export function getDriveConfigStatus(): DriveConfigStatus {
  const missing = REQUIRED_ENV.filter((key) => !process.env[key])
  return {
    configured: missing.length === 0,
    rootFolderId: process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID ?? null,
    rootFolderName: process.env.GOOGLE_DRIVE_ROOT_FOLDER_NAME ?? "",
    missing: [...missing],
  }
}

export interface DriveFolder {
  id: string
  name: string
  webViewLink: string
}

export interface DriveFile {
  id: string
  name: string
  mimeType: string
  size: number
  createdTime: string
  modifiedTime: string
  parents: string[]
  thumbnailLink: string | null
  webViewLink: string
  shortcutTargetId?: string | null
}

function assertConfigured() {
  const status = getDriveConfigStatus()
  if (!status.configured) {
    throw new DriveNotConfiguredError(status.missing)
  }
}

export class DriveNotConfiguredError extends Error {
  missing: string[]
  constructor(missing: string[]) {
    super(`Google Drive is not configured. Missing: ${missing.join(", ")}`)
    this.name = "DriveNotConfiguredError"
    this.missing = missing
  }
}

function driveClient(): drive_v3.Drive {
  assertConfigured()
  const auth = new google.auth.OAuth2(process.env.GOOGLE_CLIENT_ID, process.env.GOOGLE_CLIENT_SECRET)
  auth.setCredentials({ refresh_token: process.env.GOOGLE_REFRESH_TOKEN })
  return google.drive({ version: "v3", auth })
}

function mapFile(file: drive_v3.Schema$File): DriveFile {
  return {
    id: file.id ?? "",
    name: file.name ?? "",
    mimeType: file.mimeType ?? "application/octet-stream",
    size: Number(file.size ?? 0),
    createdTime: file.createdTime ?? "",
    modifiedTime: file.modifiedTime ?? "",
    parents: file.parents ?? [],
    thumbnailLink: file.thumbnailLink ?? null,
    webViewLink: file.webViewLink ?? "",
    shortcutTargetId: file.shortcutDetails?.targetId ?? null,
  }
}

export async function listRootEventFolders(): Promise<DriveFolder[]> {
  const drive = driveClient()
  const rootId = process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID!
  const folders: DriveFolder[] = []
  let pageToken: string | undefined
  do {
    const { data } = await drive.files.list({
      q: `'${rootId}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
      fields: "nextPageToken, files(id, name, webViewLink)",
      pageSize: 1000,
      pageToken,
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
    })
    for (const f of data.files ?? []) {
      folders.push({ id: f.id ?? "", name: f.name ?? "", webViewLink: f.webViewLink ?? "" })
    }
    pageToken = data.nextPageToken ?? undefined
  } while (pageToken)
  return folders
}

export async function listEventAssets(driveFolderId: string): Promise<DriveFile[]> {
  const drive = driveClient()
  const files: DriveFile[] = []
  let pageToken: string | undefined
  do {
    const { data } = await drive.files.list({
      q: `'${driveFolderId}' in parents and trashed = false`,
      fields: `nextPageToken, files(${FILE_FIELDS})`,
      pageSize: 1000,
      pageToken,
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
    })
    for (const f of data.files ?? []) files.push(mapFile(f))
    pageToken = data.nextPageToken ?? undefined
  } while (pageToken)
  return files
}

export async function getAssetMetadata(driveFileId: string): Promise<DriveFile | null> {
  const drive = driveClient()
  try {
    const { data } = await drive.files.get({
      fileId: driveFileId,
      fields: FILE_FIELDS,
      supportsAllDrives: true,
    })
    return mapFile(data)
  } catch (err) {
    const status = (err as { code?: number }).code
    if (status === 404) return null
    throw err
  }
}

/** Download file bytes into memory. Prefer downloadDriveFileToPath for large files. */
export async function downloadDriveFile(driveFileId: string): Promise<Buffer> {
  const drive = driveClient()
  const res = await drive.files.get(
    { fileId: driveFileId, alt: "media", supportsAllDrives: true },
    { responseType: "stream" },
  )
  const stream = res.data as Readable
  const chunks: Buffer[] = []
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  }
  return Buffer.concat(chunks)
}

/** Stream a Drive file to a local path. Never writes back to Drive. Returns byte size. */
export async function downloadDriveFileToPath(driveFileId: string, destPath: string): Promise<number> {
  const drive = driveClient()
  const res = await drive.files.get(
    { fileId: driveFileId, alt: "media", supportsAllDrives: true },
    { responseType: "stream" },
  )
  const stream = res.data as Readable
  let bytes = 0
  stream.on("data", (chunk: Buffer | string) => {
    bytes += Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(chunk)
  })
  await pipeline(stream, createWriteStream(destPath))
  return bytes
}

export interface MigrationReport {
  eventsCreated: number
  assetsCreated: number
  assetsUploaded: number
  assetsSkipped: number
  reviewFlags: number
  errors: number
  errorMessages: string[]
}
