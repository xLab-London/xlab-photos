#!/usr/bin/env npx tsx
/**
 * One-time Google Drive + Excel catalogue import.
 * Usage:
 *   pnpm migrate:drive --excel "/path/to/catalogue.xlsx" --dry-run
 *   pnpm migrate:drive --excel "/path/to/catalogue.xlsx" --only-kayit K0004
 */

import { existsSync, readFileSync } from "node:fs"
import { resolve } from "node:path"

function loadEnvFile(filePath: string) {
  if (!existsSync(filePath)) return
  const text = readFileSync(filePath, "utf8")
  for (const line of text.split("\n")) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith("#")) continue
    const eq = trimmed.indexOf("=")
    if (eq <= 0) continue
    const key = trimmed.slice(0, eq).trim()
    let value = trimmed.slice(eq + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    if (process.env[key] === undefined) process.env[key] = value
  }
}

loadEnvFile(resolve(process.cwd(), ".env.local"))
loadEnvFile(resolve(process.cwd(), ".env"))

function argValue(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag)
  if (idx === -1) return undefined
  return process.argv[idx + 1]
}

function hasFlag(flag: string): boolean {
  return process.argv.includes(flag)
}

async function main() {
  if (hasFlag("--help")) {
    console.log("Optional Drive workbook import: --excel /path/catalogue.xlsx [--dry-run] [--only-kayit ID] [--limit-events N]. Requires DATABASE_URL, IMPORT_ACTOR_ID and IMPORT_WORKSPACE_ID. Google credentials are required only for a real import. Re-runs resume existing source IDs.")
    return
  }
  const excel = argValue("--excel")
  if (!excel) {
    console.error("Required: --excel /absolute/path/to/catalogue.xlsx")
    process.exit(1)
  }
  const excelPath = resolve(excel)
  if (!existsSync(excelPath)) {
    console.error(`Excel file not found: ${excelPath}`)
    process.exit(1)
  }

  const { runMigration } = await import("../lib/migration/run")
  const report = await runMigration({
    excelPath,
    dryRun: hasFlag("--dry-run"),
    onlyKayit: argValue("--only-kayit"),
    limitEvents: argValue("--limit-events") ? Number(argValue("--limit-events")) : undefined,
    resume: true,
  })

  console.log("[migrate] report", {
    eventsCreated: report.eventsCreated,
    assetsCreated: report.assetsCreated,
    assetsUploaded: report.assetsUploaded,
    assetsSkipped: report.assetsSkipped,
    reviewFlags: report.reviewFlags,
    errors: report.errors,
  })
  if (report.errorMessages.length) {
    console.log("[migrate] first errors:")
    for (const line of report.errorMessages.slice(0, 20)) console.log(" -", line)
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
