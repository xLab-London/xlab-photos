"use client"

import Link from "next/link"
import { useEffect, useMemo, useRef, useState } from "react"
import { useSearchParams } from "next/navigation"
import { CheckCircle2, Film, ImageIcon, Plus, UploadCloud, X } from "lucide-react"
import { useData } from "@/components/data-provider"
import { PageHeader } from "@/components/page-header"
import { CreateEventDialog } from "@/components/events/create-event-dialog"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { generateDisplayFilename } from "@/lib/assets"
import { getExtension } from "@/lib/naming"
import { formatBytes } from "@/lib/format"
import { validateUploadFile, normalizeMime } from "@/lib/upload/validation"
import {
  abortUploadAction,
  completeUploadBatchAction,
  finalizeUploadAction,
  prepareUploadsAction,
} from "@/lib/actions/data"
import { toast } from "sonner"

interface PendingFile {
  id: string
  file: File
  previewUrl?: string
  error?: string
}

export function UploadView() {
  const { events, getEvent, namingRules, mergeAssets } = useData()
  const sp = useSearchParams()
  const lockedEventId = sp.get("event")
  const [eventId, setEventId] = useState<string>(lockedEventId ?? "")
  const [files, setFiles] = useState<PendingFile[]>([])
  const [uploading, setUploading] = useState(false)
  const [progress, setProgress] = useState(0)
  const [progressLabel, setProgressLabel] = useState("")
  const [done, setDone] = useState(false)
  const [doneCount, setDoneCount] = useState(0)
  const [seqStart, setSeqStart] = useState(1)
  const inputRef = useRef<HTMLInputElement>(null)

  const event = eventId ? getEvent(eventId) : undefined
  const eventItems = Object.fromEntries(events.map((e) => [e.id, `${e.company} — ${e.event_name}`]))

  useEffect(() => {
    let cancelled = false
    if (!eventId) {
      setSeqStart(1)
      return
    }
    void import("@/lib/actions/data").then(({ getNextSequenceAction }) =>
      getNextSequenceAction(eventId).then((n) => {
        if (!cancelled) setSeqStart(n)
      }),
    )
    return () => {
      cancelled = true
    }
  }, [eventId, files.length])

  const proposedNames = useMemo(() => {
    if (!event) return files.map(pf => pf.file.name)
    return files.map((pf, i) =>
      generateDisplayFilename({
        event,
        sequence: seqStart + i,
        extension: getExtension(pf.file.name) || "jpg",
        rules: namingRules,
      }),
    )
  }, [event, files, seqStart, namingRules])

  const addFiles = (list: FileList | null) => {
    if (!list) return
    const next: PendingFile[] = []
    for (const file of Array.from(list)) {
      const mime = normalizeMime(file.name, file.type)
      const validation = validateUploadFile({ name: file.name, type: mime, size: file.size })
      if (!validation.ok) {
        toast.error(validation.error)
        continue
      }
      next.push({
        id: `${file.name}-${file.size}-${Math.random().toString(36).slice(2)}`,
        file,
        previewUrl: file.type.startsWith("image") ? URL.createObjectURL(file) : undefined,
      })
    }
    if (next.length > 0) setFiles((prev) => [...prev, ...next])
  }

  const removeFile = (id: string) => setFiles((prev) => prev.filter((f) => f.id !== id))

  const startUpload = async () => {
    if (files.length === 0) return
    setUploading(true)
    setProgress(0)
    setProgressLabel("Hazırlanıyor...")

    try {
      const { prepared, jobId, errors } = await prepareUploadsAction(
        event?.id ?? null,
        files.map((pf) => ({
          name: pf.file.name,
          type: normalizeMime(pf.file.name, pf.file.type),
          size: pf.file.size,
        })),
      )

      for (const err of errors) toast.error(err)

      if (prepared.length === 0) {
        setUploading(false)
        toast.error("Yüklenecek geçerli dosya yok")
        return
      }

      let success = 0
      let failed = 0
      const total = prepared.length

      for (let i = 0; i < prepared.length; i++) {
        const item = prepared[i]
        const file = files.find(
          (pf) => pf.file.name === item.originalFilename && pf.file.size === item.fileSize,
        )?.file
        setProgressLabel(`Yükleniyor ${i + 1} / ${total}…`)
        if (!file) {
          await abortUploadAction(item.assetId)
          failed++
          setProgress(Math.round(((i + 1) / total) * 100))
          continue
        }

        try {
          const uploadRes = await fetch(item.signedUploadUrl, {
            method: "PUT",
            headers: {
              "Content-Type": normalizeMime(file.name, file.type),
              "If-None-Match": "*",
            },
            body: file,
          })
          if (!uploadRes.ok) {
            throw new Error(`Storage upload failed (${uploadRes.status})`)
          }

          const finalized = await finalizeUploadAction(item.assetId, true)
          if (!finalized.asset) {
            throw new Error(finalized.error ?? "Finalize failed")
          }
          mergeAssets([finalized.asset])
          success++
        } catch (err) {
          failed++
          const message = err instanceof Error ? err.message : "Upload failed"
          toast.error(`${file.name}: ${message}`)
          await finalizeUploadAction(item.assetId, false, message)
        }

        setProgress(Math.round(((i + 1) / total) * 100))
      }

      await completeUploadBatchAction({
        jobId,
        eventId: event?.id ?? null,
        successCount: success,
        errorCount: failed,
        eventLabel: event ? `${event.company} — ${event.event_name}` : "Arşiv",
      })

      setDoneCount(success)
      setUploading(false)

      if (success > 0 && failed === 0) {
        setDone(true)
        toast.success(`${success} dosya yüklendi`)
      } else if (success > 0) {
        setDone(true)
        toast.warning(`${success} başarılı, ${failed} başarısız`)
      } else {
        toast.error("Hiçbir dosya yüklenemedi")
      }
    } catch (err) {
      setUploading(false)
      toast.error(err instanceof Error ? err.message : "Yükleme başarısız")
    }
  }

  const reset = () => {
    setFiles([])
    setProgress(0)
    setProgressLabel("")
    setDone(false)
    setDoneCount(0)
  }

  if (done) {
    return (
      <div>
        <PageHeader title="Yükleme" />
        <div className="flex flex-col items-center gap-4 px-6 py-20 text-center">
          <div className="flex size-14 items-center justify-center rounded-full bg-success/10">
            <CheckCircle2 className="size-7 text-success" />
          </div>
          <div>
            <p className="text-lg font-semibold">Yükleme tamamlandı</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {doneCount} dosya arşivinize yüklendi.
            </p>
          </div>
          <div className="flex gap-2">
            <Button nativeButton={false} render={<Link href={event ? `/events/${event.id}` : "/photos"} />}>
              Fotoğrafları görüntüle
            </Button>
            <Button variant="outline" onClick={reset}>
              Yeni yükleme
            </Button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div>
      <PageHeader
        title="Yükleme"
        description="Fotoğraf ve videolarınızı arşivinize ekleyin. İsterseniz bir etkinliğe bağlayabilirsiniz."
      />

      <div className="mx-auto flex max-w-3xl flex-col gap-6 p-6">
        <section>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            1 · Etkinlik (isteğe bağlı)
          </p>
          {lockedEventId && event ? (
            <div className="flex items-center justify-between rounded-lg border border-border bg-card px-4 py-3">
              <div>
                <p className="text-sm font-medium">{event.event_name}</p>
                <p className="text-xs text-muted-foreground">
                  {event.company} · {event.date_display}
                </p>
              </div>
              <span className="rounded-full bg-secondary px-2 py-0.5 text-xs">Seçili</span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <Select value={eventId} onValueChange={(v) => setEventId(v ?? "")} items={eventItems}>
                <SelectTrigger className="h-9 min-w-[260px] flex-1">
                  <SelectValue placeholder="Etkinlik seçmeden yükle" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">Etkinlik seçmeden yükle</SelectItem>
                  {events.map((e) => (
                    <SelectItem key={e.id} value={e.id}>
                      {e.company} — {e.event_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <span className="text-xs text-muted-foreground">veya</span>
              <CreateEventDialog
                onCreated={(id) => setEventId(id)}
                trigger={
                  <Button variant="outline" size="sm" className="h-9">
                    <Plus className="size-4" /> Yeni etkinlik
                  </Button>
                }
              />
            </div>
          )}
        </section>

        <section>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            2 · Dosyaları ekleyin
          </p>
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              addFiles(e.dataTransfer.files)
            }}
            onClick={() => inputRef.current?.click()}
            className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-card px-6 py-12 text-center transition-colors hover:border-foreground/30 hover:bg-accent/40"
          >
            <UploadCloud className="size-8 text-muted-foreground" />
            <p className="text-sm font-medium">Dosyaları buraya sürükleyin</p>
            <p className="text-xs text-muted-foreground">
              JPEG, PNG, WEBP, HEIC/HEIF, MP4, MOV
            </p>
            <input
              ref={inputRef}
              type="file"
              multiple
              accept=".jpg,.jpeg,.png,.webp,.avif,.heic,.heif,.mp4,.mov,image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif,video/mp4,video/quicktime"
              className="hidden"
              onChange={(e) => addFiles(e.target.files)}
            />
          </div>
        </section>

        {files.length > 0 && (
          <section>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                3 · Önizleme ve otomatik adlandırma
              </p>
              {!event && <span className="text-xs text-muted-foreground">Özgün dosya adları kullanılacak</span>}
            </div>
            <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
              {files.map((pf, i) => {
                const isVideo = pf.file.type.startsWith("video")
                return (
                  <li key={pf.id} className="flex items-center gap-3 px-3 py-2.5">
                    <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded bg-muted">
                      {pf.previewUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={pf.previewUrl} alt="" className="size-full object-cover" />
                      ) : isVideo ? (
                        <Film className="size-4 text-muted-foreground" />
                      ) : (
                        <ImageIcon className="size-4 text-muted-foreground" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs text-muted-foreground line-through">{pf.file.name}</p>
                      <p className="truncate font-mono text-xs text-foreground">
                        {proposedNames[i]}
                      </p>
                    </div>
                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                      {formatBytes(pf.file.size)}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeFile(pf.id)}
                      className="shrink-0 rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
                      aria-label="Kaldır"
                    >
                      <X className="size-4" />
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        )}

        {uploading ? (
          <div className="flex flex-col gap-2">
            <Progress value={progress} />
            <p className="text-center text-xs text-muted-foreground">{progressLabel || `Yükleniyor... ${progress}%`}</p>
          </div>
        ) : (
          <div className="flex items-center justify-end gap-2">
            {files.length > 0 && (
              <Button variant="ghost" onClick={() => setFiles([])}>
                Temizle
              </Button>
            )}
            <Button onClick={() => void startUpload()} disabled={files.length === 0}>
              <UploadCloud className="size-4" />
              {files.length > 0 ? `${files.length} dosyayı yükle` : "Yükle"}
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}
