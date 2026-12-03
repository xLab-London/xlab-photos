"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { UploadCloud, X } from "lucide-react";
import { useData } from "@/components/data-provider";
import { useT } from "@/components/use-t";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CreateEventDialog } from "@/components/events/create-event-dialog";
import {
  prepareUploadsAction,
  finalizeUploadAction,
  completeUploadBatchAction,
  abortUploadAction,
  addToCollectionAction,
} from "@/lib/actions/data";
import { validateUploadFile, normalizeMime } from "@/lib/upload/validation";
import { generateDisplayFilename } from "@/lib/assets";
import { getExtension } from "@/lib/naming";
import { getNextSequenceAction } from "@/lib/actions/data";
import { formatBytes } from "@/lib/format";
import { toast } from "sonner";
interface PendingFile {
  id: string;
  file: File;
  status: "queued" | "uploading" | "complete" | "error";
  error?: string;
  displayName?: string;
  assetId?: string;
  preview?: string;
}
export function UploadView({ lockedEventId }: { lockedEventId?: string }) {
  const {
      events,
      collections,
      preferences,
      createCollection,
      mergeAssets,
      revision,
      namingRules,
      reload,
    } = useData(),
    t = useT();
  const [files, setFiles] = useState<PendingFile[]>([]),
    [eventId, setEventId] = useState(
      preferences.eventsEnabled ? (lockedEventId ?? "") : "",
    ),
    [albumId, setAlbumId] = useState(""),
    [albumName, setAlbumName] = useState(""),
    [uploading, setUploading] = useState(false);
  const previewUrls = useRef(new Set<string>());
  useEffect(
    () => () => {
      for (const url of previewUrls.current) URL.revokeObjectURL(url);
    },
    [],
  );
  const input = useRef<HTMLInputElement>(null),
    busy = useRef(false);
  const [sequence, setSequence] = useState(1);
  useEffect(() => {
    let active = true;
    if (eventId)
      void getNextSequenceAction(eventId)
        .then((n) => {
          if (active) setSequence(n);
        })
        .catch(() => undefined);
    else setSequence(1);
    return () => {
      active = false;
    };
  }, [eventId]);
  const event = events.find((e) => e.id === eventId);
  const previewNames = files.map((f, i) =>
    event && preferences.namingMode === "template"
      ? generateDisplayFilename({
          event,
          sequence: sequence + i,
          extension: getExtension(f.file.name),
          rules: namingRules,
        })
      : f.file.name,
  );
  const locked = uploading || files.some((f) => f.status === "complete");
  const addFiles = (list: FileList | null) => {
    if (!list || locked) return;
    const next: PendingFile[] = [];
    for (const file of Array.from(list)) {
      const v = validateUploadFile({
        name: file.name,
        type: normalizeMime(file.name, file.type),
        size: file.size,
      });
      if (!v.ok) {
        toast.error(v.error);
        continue;
      }
      const preview = file.type.startsWith("image/")
        ? URL.createObjectURL(file)
        : undefined;
      if (preview) previewUrls.current.add(preview);
      next.push({ id: crypto.randomUUID(), file, status: "queued", preview });
    }
    setFiles((prev) => [...prev, ...next]);
    if (input.current) input.current.value = "";
  };
  const update = (id: string, patch: Partial<PendingFile>) =>
    setFiles((prev) => prev.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  const start = async () => {
    if (busy.current) return;
    busy.current = true;
    setUploading(true);
    try {
      for (const item of files.filter((f) => f.status !== "complete")) {
        update(item.id, { status: "uploading", error: undefined });
        let assetId: string | undefined,
          jobId: string | null = null;
        try {
          const result = await prepareUploadsAction(eventId || null, [
            {
              clientId: item.id,
              name: item.file.name,
              type: normalizeMime(item.file.name, item.file.type),
              size: item.file.size,
            },
          ]);
          const prepared = result.prepared.find((p) => p.clientId === item.id);
          jobId = result.jobId;
          if (!prepared)
            throw new Error(
              result.errors.join("; ") || "File could not be prepared",
            );
          assetId = prepared.assetId;
          update(item.id, {
            displayName: prepared.displayFilename,
            assetId: prepared.assetId,
          });
          if (!prepared.alreadyReady) {
            const res = await fetch(prepared.signedUploadUrl, {
              method: "PUT",
              headers: {
                "Content-Type": normalizeMime(item.file.name, item.file.type),
                "If-None-Match": "*",
              },
              body: item.file,
            });
            if (!res.ok && res.status !== 412)
              throw new Error(`Upload failed (${res.status})`);
          }
          const finalized = await finalizeUploadAction(assetId, true);
          if (!finalized.asset || finalized.asset.status !== "ready")
            throw new Error(finalized.error ?? "File could not be verified");
          if (albumId) await addToCollectionAction([assetId], albumId);
          mergeAssets([finalized.asset]);
          update(item.id, { status: "complete" });
          await completeUploadBatchAction({
            jobId,
            eventId: eventId || null,
            successCount: 1,
            errorCount: 0,
            eventLabel:
              events.find((e) => e.id === eventId)?.event_name ?? "Archive",
          });
        } catch (e) {
          const error = e instanceof Error ? e.message : "Upload failed";
          update(item.id, { status: "error", error });
          // Keep the upload identity. A lost finalize response must never delete a ready file.
          if (jobId)
            await completeUploadBatchAction({
              jobId,
              eventId: eventId || null,
              successCount: 0,
              errorCount: 1,
              eventLabel: "Archive",
            }).catch(() => undefined);
        }
      }
    } finally {
      busy.current = false;
      setUploading(false);
      await reload();
    }
  };
  const createAlbum = async () => {
    try {
      const c = await createCollection(albumName.trim(), null);
      setAlbumId(c.id);
      setAlbumName("");
    } catch {}
  };
  const completed = files.filter((f) => f.status === "complete").length,
    errors = files.filter((f) => f.status === "error").length;
  return (
    <div>
      <PageHeader
        title={t("Upload")}
        description={t(
          "Files first. Organize them in an album whenever you like.",
        )}
      />
      <div className="mx-auto flex max-w-3xl flex-col gap-6 p-6">
        <section
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            addFiles(e.dataTransfer.files);
          }}
          className="flex flex-col items-center gap-3 rounded-lg border border-dashed bg-card p-10 text-center"
        >
          <UploadCloud className="size-8" />
          <p>{t("Drag photos and videos here")}</p>
          <p className="text-xs text-muted-foreground">
            JPEG, PNG, WEBP, AVIF, HEIC/HEIF, MP4, MOV
          </p>
          <input
            ref={input}
            type="file"
            multiple
            accept=".jpg,.jpeg,.png,.webp,.avif,.heic,.heif,.mp4,.mov"
            className="hidden"
            onChange={(e) => addFiles(e.target.files)}
          />
          <Button
            variant="outline"
            disabled={locked}
            onClick={() => input.current?.click()}
          >
            {t("Select files")}
          </Button>
        </section>
        <section className="space-y-3">
          <h2 className="font-medium">{t("Optional details")}</h2>
          <label className="flex flex-col gap-1 text-sm">
            {t("Albums")}
            <select
              aria-label={t("Albums")}
              value={albumId}
              disabled={locked}
              onChange={(e) => setAlbumId(e.target.value)}
              className="rounded border bg-background p-2"
            >
              <option value="">{t("No album")}</option>
              {collections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <div className="flex gap-2">
            <Input
              aria-label={t("Album name")}
              placeholder={t("New album")}
              value={albumName}
              disabled={locked}
              onChange={(e) => setAlbumName(e.target.value)}
            />
            <Button
              variant="outline"
              disabled={locked || !albumName.trim()}
              onClick={() => void createAlbum()}
            >
              {t("Create")}
            </Button>
          </div>
          {preferences.eventsEnabled && (
            <div className="flex flex-wrap items-end gap-2">
              <label className="flex flex-1 flex-col gap-1 text-sm">
                {t("Events")}
                <select
                  aria-label={t("Events")}
                  disabled={locked || Boolean(lockedEventId)}
                  value={eventId}
                  onChange={(e) => setEventId(e.target.value)}
                  className="rounded border bg-background p-2"
                >
                  <option value="">{t("No event")}</option>
                  {events.map((e) => (
                    <option key={e.id} value={e.id}>
                      {[e.company, e.event_name].filter(Boolean).join(" — ")}
                    </option>
                  ))}
                </select>
              </label>
              {!locked && (
                <CreateEventDialog
                  trigger={<Button variant="outline">{t("Create")}</Button>}
                  onCreated={setEventId}
                />
              )}
            </div>
          )}
          <p className="text-xs text-muted-foreground">
            {preferences.namingMode === "original" || !eventId
              ? t("Original filenames are preserved")
              : t("Use naming template")}
          </p>
        </section>
        {files.length > 0 && (
          <section className="space-y-2">
            <p role="status">
              {completed}/{files.length} {t("Completed")} · {errors}{" "}
              {t("Failed")}
            </p>
            <ul className="divide-y rounded border">
              {files.map((f, i) => (
                <li key={f.id} className="flex items-center gap-2 p-3">
                  {f.preview && (
                    <img
                      src={f.preview}
                      alt={f.file.name}
                      loading="lazy"
                      className="size-12 rounded object-cover"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">
                      {f.displayName ?? previewNames[i]}
                    </p>
                    {(f.displayName ?? previewNames[i]) !== f.file.name && (
                      <p className="truncate text-xs text-muted-foreground">
                        {f.file.name}
                      </p>
                    )}
                    <p className="text-xs text-muted-foreground">
                      {formatBytes(f.file.size)} ·{" "}
                      {t(
                        f.status === "complete"
                          ? "Completed"
                          : f.status === "error"
                            ? "Failed"
                            : f.status === "uploading"
                              ? "Uploading"
                              : "Waiting",
                      )}
                    </p>
                    {f.error && (
                      <p role="alert" className="text-xs text-destructive">
                        {f.error}
                      </p>
                    )}
                  </div>
                  {!locked && (
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={t("Remove")}
                      onClick={() => {
                        if (f.preview) {
                          URL.revokeObjectURL(f.preview);
                          previewUrls.current.delete(f.preview);
                        }
                        setFiles((prev) => prev.filter((x) => x.id !== f.id));
                      }}
                    >
                      <X className="size-4" />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          {completed > 0 && (
            <Button
              variant="outline"
              nativeButton={false}
              render={
                <Link href={albumId ? `/collections/${albumId}` : "/photos"} />
              }
            >
              {t("View files")}
            </Button>
          )}
          {!uploading && files.length > 0 && (
            <Button
              variant="ghost"
              onClick={async () => {
                try {
                  for (const f of files)
                    if (f.assetId && f.status !== "complete")
                      await abortUploadAction(f.assetId);
                  for (const url of previewUrls.current)
                    URL.revokeObjectURL(url);
                  previewUrls.current.clear();
                  setFiles([]);
                  setEventId(lockedEventId ?? "");
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : t("Failed"));
                }
              }}
            >
              {t("Clear")}
            </Button>
          )}
          <Button
            disabled={uploading || files.length === completed}
            onClick={() => void start()}
          >
            {t(errors ? "Retry failed files" : "Upload files")}
          </Button>
        </div>
      </div>
    </div>
  );
}
