"use client"

import Link from "next/link"
import { useEffect, useMemo, useState } from "react"
import {
  Download,
  FolderPlus,
  MoveRight,
  Pencil,
  Star,
  Tag as TagIcon,
  TextCursorInput,
} from "lucide-react"
import { useData } from "@/components/data-provider"
import { MediaThumbnail } from "@/components/media-thumbnail"
import { TagBadge } from "@/components/tag-badge"
import {
  AddTagControl,
  AddToCollectionControl,
  MoveToEventDialog,
} from "@/components/gallery/actions"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { formatBytes, formatDateTime } from "@/lib/format"
import { generateDisplayFilename } from "@/lib/assets"
import { downloadAsset } from "@/lib/download"
import { getExtension } from "@/lib/naming"
import { cn } from "@/lib/utils"
import { toast } from "sonner"
import { useAuth } from "@/components/auth/auth-provider"

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-1.5 text-sm">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 break-words text-right font-medium">{children}</span>
    </div>
  )
}

export function AssetDetailDrawer({
  assetId,
  onOpenChange,
}: {
  assetId: string | null
  onOpenChange: (open: boolean) => void
}) {
  const { getAsset, getEvent, assets, effectiveTags, toggleFavourite, removeTag, renameAsset, namingRules } = useData()
  const { isAdmin, canDownloadAsset, canViewCollection } = useAuth()
  const asset = assetId ? getAsset(assetId) : undefined
  const event = asset ? getEvent(asset.event_id) : undefined
  const canDownload = asset ? canDownloadAsset(asset.collection_ids) : false
  const [moveOpen, setMoveOpen] = useState(false)
  const [renameOpen, setRenameOpen] = useState(false)
  const [renameValue, setRenameValue] = useState("")

  const suggestedName = useMemo(() => {
    if (!asset || !event) return ""
    const siblings = assets.filter((a) => a.event_id === event.id)
    const index = siblings.findIndex((a) => a.id === asset.id)
    return generateDisplayFilename({
      event,
      sequence: index >= 0 ? index + 1 : 1,
      extension: getExtension(asset.display_filename) || asset.file_extension,
      rules: namingRules,
    })
  }, [asset, event, assets, namingRules])

  useEffect(() => {
    if (renameOpen) setRenameValue(suggestedName)
  }, [renameOpen, suggestedName])

  const { inherited, direct } = asset ? effectiveTags(asset) : { inherited: [], direct: [] }
  const allCollections = useData().collections.filter((c) => asset?.collection_ids.includes(c.id))
  const collections = isAdmin
    ? allCollections
    : allCollections.filter((c) => canViewCollection(c.id))

  const confirmRename = () => {
    if (!asset || !renameValue.trim()) return
    renameAsset(asset.id, renameValue.trim())
    toast.success("Dosya yeniden adlandırıldı")
    setRenameOpen(false)
  }

  return (
    <Sheet open={Boolean(asset)} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-md">
        {asset && event ? (
          <>
            <SheetTitle className="sr-only">{asset.display_filename}</SheetTitle>
            <div className="relative aspect-[4/3] w-full shrink-0 bg-muted">
              {asset.media_type === "video" && asset.status === "ready" ? (
                // eslint-disable-next-line jsx-a11y/media-has-caption
                <video
                  key={asset.id}
                  controls
                  playsInline
                  preload="metadata"
                  poster={`/api/media/${asset.id}/preview`}
                  className="size-full object-contain bg-black"
                  src={`/api/media/${asset.id}/playback`}
                />
              ) : (
                <MediaThumbnail asset={asset} className="size-full" sizes="480px" />
              )}
              <button
                type="button"
                onClick={() => toggleFavourite(asset.id)}
                className="absolute right-3 top-3 flex size-9 items-center justify-center rounded-full bg-background/85 backdrop-blur"
                aria-label="Favori"
              >
                <Star className={cn("size-4", asset.is_favourite ? "fill-favorite text-favorite" : "")} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto">
              <div className="border-b border-border px-5 py-4">
                <p className="break-words text-sm font-semibold">{asset.display_filename}</p>
                <Link
                  href={`/events/${event.id}`}
                  className="mt-1 inline-block text-xs text-brand hover:underline"
                >
                  {event.company} — {event.event_name}
                </Link>
              </div>

              {/* Quick actions */}
              {isAdmin && (
                <div className="grid grid-cols-4 gap-1 border-b border-border px-3 py-3">
                  <ActionButton icon={TextCursorInput} label="Adlandır" onClick={() => setRenameOpen(true)} />
                  <ActionButton icon={MoveRight} label="Taşı" onClick={() => setMoveOpen(true)} />
                  <AddTagControl
                    assetIds={[asset.id]}
                    trigger={
                      <button type="button" className={ACTION_CLS}>
                        <TagIcon className="size-4" />
                        Etiket
                      </button>
                    }
                  />
                  <AddToCollectionControl
                    assetIds={[asset.id]}
                    trigger={
                      <button type="button" className={ACTION_CLS}>
                        <FolderPlus className="size-4" />
                        Koleksiyon
                      </button>
                    }
                  />
                </div>
              )}

              {/* Metadata */}
              <div className="border-b border-border px-5 py-4">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Metadata
                  </h3>
                  {isAdmin && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      nativeButton={false}
                      render={<Link href={`/events/${event.id}?edit=1`} />}
                    >
                      <Pencil className="size-3" /> Düzenle
                    </Button>
                  )}
                </div>
                <Row label="Şirket">{event.company}</Row>
                <Row label="Etkinlik">{event.event_name}</Row>
                <Row label="Tarih">{event.date_display}</Row>
                <Row label="Eğitmen">{event.instructor ?? "—"}</Row>
                {event.details && <Row label="Detay">{event.details}</Row>}
              </div>

              {/* Tags */}
              <div className="border-b border-border px-5 py-4">
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Etiketler
                </h3>
                <p className="mb-1.5 text-[11px] text-muted-foreground">Etkinlikten miras</p>
                <div className="mb-3 flex flex-wrap gap-1.5">
                  {inherited.length ? (
                    inherited.map((t) => <TagBadge key={t} label={t} variant="inherited" />)
                  ) : (
                    <span className="text-xs text-muted-foreground">—</span>
                  )}
                </div>
                <p className="mb-1.5 text-[11px] text-muted-foreground">Doğrudan</p>
                <div className="flex flex-wrap gap-1.5">
                  {direct.length ? (
                    direct.map((t) => (
                      <TagBadge
                        key={t}
                        label={t}
                        variant="direct"
                        onRemove={isAdmin ? () => removeTag([asset.id], t) : undefined}
                      />
                    ))
                  ) : (
                    <span className="text-xs text-muted-foreground">Etiket yok</span>
                  )}
                  {isAdmin && (
                    <AddTagControl
                      assetIds={[asset.id]}
                      trigger={
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 rounded-full border border-dashed border-border px-2 py-0.5 text-xs text-muted-foreground hover:text-foreground"
                        >
                          <TagIcon className="size-3" /> Ekle
                        </button>
                      }
                    />
                  )}
                </div>
              </div>

              {/* Collections */}
              <div className="border-b border-border px-5 py-4">
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Koleksiyonlar
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {collections.length ? (
                    collections.map((c) => (
                      <Link
                        key={c.id}
                        href={`/collections/${c.id}`}
                        className="rounded-full bg-secondary px-2 py-0.5 text-xs font-medium hover:bg-accent"
                      >
                        {c.name}
                      </Link>
                    ))
                  ) : (
                    <span className="text-xs text-muted-foreground">Koleksiyon yok</span>
                  )}
                </div>
              </div>

              {/* File info */}
              <div className="px-5 py-4">
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Dosya Bilgisi
                </h3>
                <Row label="Orijinal ad">{asset.original_filename}</Row>
                <Row label="Görünen ad">{asset.display_filename}</Row>
                <Row label="Medya türü">{asset.media_type === "video" ? "Video" : "Fotoğraf"}</Row>
                <Row label="Boyut">{formatBytes(asset.file_size)}</Row>
                {asset.width && asset.height && (
                  <Row label="Çözünürlük">{`${asset.width} × ${asset.height}`}</Row>
                )}
                <Row label="Depolama durumu">
                  {asset.status === "ready" ? "Depolandı" : asset.status}
                </Row>
                <Row label="Oluşturma">{formatDateTime(asset.created_at)}</Row>
                <Row label="Güncelleme">{formatDateTime(asset.updated_at)}</Row>
              </div>
            </div>

            {/* Footer */}
            {canDownload && (
              <div className="flex items-center gap-2 border-t border-border px-5 py-3">
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full"
                  onClick={() => downloadAsset(asset)}
                >
                  <Download className="size-4" /> İndir
                </Button>
              </div>
            )}

            {isAdmin && (
              <>
                <MoveToEventDialog
                  assetIds={[asset.id]}
                  open={moveOpen}
                  onOpenChange={setMoveOpen}
                />

                <Dialog open={renameOpen} onOpenChange={setRenameOpen}>
                  <DialogContent>
                    <DialogHeader>
                      <DialogTitle>Dosyayı Yeniden Adlandır</DialogTitle>
                      <DialogDescription>
                        Depolanan dosya değişmez, yalnızca görünen ad (display_filename) güncellenir.
                      </DialogDescription>
                    </DialogHeader>
                    <div className="flex flex-col gap-3">
                      <div>
                        <Label className="text-xs text-muted-foreground">Mevcut ad</Label>
                        <p className="mt-1 break-words rounded-md bg-muted px-3 py-2 text-sm">
                          {asset.display_filename}
                        </p>
                      </div>
                      <div>
                        <Label htmlFor="rename-input" className="text-xs text-muted-foreground">
                          Önerilen ad
                        </Label>
                        <Input
                          id="rename-input"
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          className="mt-1 font-mono text-xs"
                        />
                      </div>
                    </div>
                    <DialogFooter>
                      <Button variant="outline" onClick={() => setRenameOpen(false)}>
                        İptal
                      </Button>
                      <Button onClick={confirmRename}>Yeniden Adlandır</Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>
              </>
            )}
          </>
        ) : (
          <SheetTitle className="sr-only">Detay</SheetTitle>
        )}
      </SheetContent>
    </Sheet>
  )
}

const ACTION_CLS =
  "flex w-full flex-col items-center gap-1 rounded-md px-1 py-2 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"

function ActionButton({
  icon: Icon,
  label,
  onClick,
}: {
  icon: typeof Star
  label: string
  onClick: () => void
}) {
  return (
    <button type="button" onClick={onClick} className={ACTION_CLS}>
      <Icon className="size-4" />
      {label}
    </button>
  )
}
