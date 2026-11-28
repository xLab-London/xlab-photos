import "server-only"

import { createDataClient } from "@/lib/db/data"
import type { JobType, ProcessingJob } from "@/lib/types"
import { mapJob, type JobRow } from "@/lib/repositories/mappers"

export async function listJobs(limit = 50): Promise<ProcessingJob[]> {
  const db = await createDataClient()
  const { data, error } = await db
    .from("processing_jobs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit)
  if (error) throw error
  return ((data ?? []) as JobRow[]).map(mapJob)
}

export async function createJob(input: {
  type: JobType
  progressTotal?: number
  metadata?: Record<string, unknown>
}): Promise<ProcessingJob> {
  const db = await createDataClient()
  const { data, error } = await db
    .from("processing_jobs")
    .insert({
      type: input.type,
      status: "processing",
      progress_current: 0,
      progress_total: input.progressTotal ?? 0,
      started_at: new Date().toISOString(),
      metadata: input.metadata ?? {},
    })
    .select("*")
    .single()
  if (error) throw error
  return mapJob(data as JobRow)
}

export async function updateJobProgress(
  id: string,
  progressCurrent: number,
  errorCount = 0,
): Promise<void> {
  const db = await createDataClient()
  const { error } = await db
    .from("processing_jobs")
    .update({ progress_current: progressCurrent, error_count: errorCount })
    .eq("id", id)
  if (error) throw error
}

export async function completeJob(
  id: string,
  status: "completed" | "completed_with_errors" | "failed" = "completed",
  errorCount = 0,
): Promise<void> {
  const db = await createDataClient()
  const { error } = await db
    .from("processing_jobs")
    .update({
      status,
      error_count: errorCount,
      completed_at: new Date().toISOString(),
    })
    .eq("id", id)
  if (error) throw error
}
