"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  Download,
  FolderPlus,
  MoveRight,
  Pencil,
  Star,
  Tag as TagIcon,
  TextCursorInput,
} from "lucide-react";
import { useData } from "@/components/data-provider";
import { MediaThumbnail } from "@/components/media-thumbnail";
import { TagBadge } from "@/components/tag-badge";
import {
  AddTagControl,
  AddToCollectionControl,
  MoveToEventDialog,
} from "@/components/gallery/actions";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatBytes, formatDateTime } from "@/lib/format";
import { generateDisplayFilename } from "@/lib/assets";
import { downloadAsset } from "@/lib/download";
import { getExtension } from "@/lib/naming";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { FieldValuesEditor } from "@/components/field-values";
import { useLocale } from "@/components/locale-provider";
import { useT } from "@/components/use-t";
import { getAssetAction, trashAssetsAction } from "@/lib/actions/data";
import { useAuth } from "@/components/auth/auth-provider";

function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-1.5 text-sm">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 break-words text-right font-medium">
        {children}
      </span>
    </div>
  );
}

export function AssetDetailDrawer({
  assetId,
  onOpenChange,
}: {
  assetId: string | null;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useT(),
    locale = useLocale();
  const {
    getAsset,
    getEvent,
    assets,
    effectiveTags,
    toggleFavourite,
    removeTag,
    renameAsset,
    namingRules,
    mergeAssets,
    preferences,
    fieldDefinitions,
    reload,
  } = useData();
  const { isAdmin, canDownloadAsset, canViewCollection } = useAuth();
  const asset = assetId ? getAsset(assetId) : undefined;
  const [loadError, setLoadError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    setLoadError(null);
    if (assetId)
      void getAssetAction(assetId)
        .then((found) => {
          if (!active) return;
          if (found) mergeAssets([found]);
          else setLoadError("File not found");
        })
        .catch(() => {
          if (active) setLoadError("File unavailable or access denied");
        });
    return () => {
      active = false;
    };
  }, [assetId, mergeAssets]);
  const event =
    asset && preferences.eventsEnabled ? getEvent(asset.event_id) : undefined;
  const canDownload = asset ? canDownloadAsset(asset.collection_ids) : false;
  const [moveOpen, setMoveOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameValue, setRenameValue] = useState("");

  const suggestedName = useMemo(() => {
    if (!asset) return "";
    if (!event || preferences.namingMode === "original")
      return asset.display_filename;
    return generateDisplayFilename({
      event,
      sequence: asset.sequence_number,
      extension: getExtension(asset.display_filename) || asset.file_extension,
      rules: namingRules,
    });
  }, [asset, event, assets, namingRules, preferences.namingMode]);

  useEffect(() => {
    if (renameOpen) setRenameValue(suggestedName);
  }, [renameOpen, suggestedName]);

  const { inherited, direct } = asset
    ? effectiveTags(asset)
    : { inherited: [], direct: [] };
  const allCollections = useData().collections.filter((c) =>
    asset?.collection_ids.includes(c.id),
  );
  const collections = isAdmin
    ? allCollections
    : allCollections.filter((c) => canViewCollection(c.id));

  const confirmRename = async () => {
    if (!asset || !renameValue.trim()) return;
    try {
      await renameAsset(asset.id, renameValue.trim());
    } catch {
      return;
    }
    toast.success(t("File renamed"));
    setRenameOpen(false);
  };

  return (
    <Sheet open={Boolean(assetId)} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-md"
      >
        {asset && !loadError ? (
          <>
            <SheetTitle className="sr-only">
              {asset.display_filename}
            </SheetTitle>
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
                <MediaThumbnail
                  asset={asset}
                  className="size-full"
                  sizes="480px"
                />
              )}
              <button
                type="button"
                onClick={() =>
                  void toggleFavourite(asset.id).catch(() => undefined)
                }
                className="absolute right-14 top-3 flex size-9 items-center justify-center rounded-full bg-background/85 backdrop-blur"
                aria-label={t("Favori")}
                aria-pressed={asset.is_favourite}
              >
                <Star
                  className={cn(
                    "size-4",
                    asset.is_favourite ? "fill-favorite text-favorite" : "",
                  )}
                />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto">
              <div className="border-b border-border px-5 py-4">
                <p className="break-words text-sm font-semibold">
                  {asset.display_filename}
                </p>
                {event && (
                  <Link
                    href={`/events/${event.id}`}
                    className="mt-1 inline-block text-xs text-brand hover:underline"
                  >
                    {event.company} — {event.event_name}
                  </Link>
                )}
              </div>

              {/* Quick actions */}
              {isAdmin && (
                <div className="grid grid-cols-4 gap-1 border-b border-border px-3 py-3">
                  <ActionButton
                    icon={TextCursorInput}
                    label={t("Adlandır")}
                    onClick={() => setRenameOpen(true)}
                  />
                  {preferences.eventsEnabled && (
                    <ActionButton
                      icon={MoveRight}
                      label={t("Taşı")}
                      onClick={() => setMoveOpen(true)}
                    />
                  )}
                  <AddTagControl
                    assetIds={[asset.id]}
                    trigger={
                      <button type="button" className={ACTION_CLS}>
                        <TagIcon className="size-4" />
                        {t("Etiket")}
                      </button>
                    }
                  />
                  <AddToCollectionControl
                    assetIds={[asset.id]}
                    trigger={
                      <button type="button" className={ACTION_CLS}>
                        <FolderPlus className="size-4" />
                        {t("Albüm")}
                      </button>
                    }
                  />
                </div>
              )}

              {/* Optional event metadata */}
              {event && (
                <div className="border-b border-border px-5 py-4">
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      {t("Metadata")}
                    </h3>
                    {isAdmin && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-xs"
                        nativeButton={false}
                        render={<Link href={`/events/${event.id}?edit=1`} />}
                      >
                        <Pencil className="size-3" /> {t("Düzenle")}
                      </Button>
                    )}
                  </div>
                  {preferences.visibleEventFields.includes("company") && (
                    <Row label={t("Şirket")}>{event.company}</Row>
                  )}
                  <Row label={t("Etkinlik")}>{event.event_name}</Row>
                  <Row label={t("Tarih")}>{event.date_display}</Row>
                  {preferences.visibleEventFields.includes("instructor") && (
                    <Row label={t("Eğitmen")}>{event.instructor ?? "—"}</Row>
                  )}
                  {event.details && (
                    <Row label={t("Detay")}>{event.details}</Row>
                  )}
                </div>
              )}
              {/* Tags */}
              <div className="border-b border-border px-5 py-4">
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {t("Etiketler")}
                </h3>
                {preferences.eventsEnabled && (
                  <p className="mb-1.5 text-[11px] text-muted-foreground">
                    {t("Etkinlikten miras")}
                  </p>
                )}
                <div className="mb-3 flex flex-wrap gap-1.5">
                  {inherited.length ? (
                    inherited.map((t) => (
                      <TagBadge key={t} label={t} variant="inherited" />
                    ))
                  ) : (
                    <span className="text-xs text-muted-foreground">—</span>
                  )}
                </div>
                <p className="mb-1.5 text-[11px] text-muted-foreground">
                  {t("Doğrudan")}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {direct.length ? (
                    direct.map((t) => (
                      <TagBadge
                        key={t}
                        label={t}
                        variant="direct"
                        onRemove={
                          isAdmin
                            ? () =>
                                void removeTag([asset.id], t).catch(
                                  () => undefined,
                                )
                            : undefined
                        }
                      />
                    ))
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      {t("Etiket yok")}
                    </span>
                  )}
                  {isAdmin && (
                    <AddTagControl
                      assetIds={[asset.id]}
                      trigger={
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 rounded-full border border-dashed border-border px-2 py-0.5 text-xs text-muted-foreground hover:text-foreground"
                        >
                          <TagIcon className="size-3" /> {t("Ekle")}
                        </button>
                      }
                    />
                  )}
                </div>
              </div>

              {/* Collections */}
              <div className="border-b border-border px-5 py-4">
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {t("Albümler")}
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
                    <span className="text-xs text-muted-foreground">
                      {t("Albüm yok")}
                    </span>
                  )}
                </div>
              </div>

              <div className="border-b p-5">
                {isAdmin ? (
                  <FieldValuesEditor
                    entityType="asset"
                    entityId={asset.id}
                    initial={asset.field_values ?? {}}
                  />
                ) : (
                  fieldDefinitions
                    .filter((f) => f.entityType === "asset")
                    .map((f) => (
                      <Row key={f.id} label={f.label}>
                        {asset.field_values?.[f.key] ?? "—"}
                      </Row>
                    ))
                )}
              </div>
              {isAdmin && (
                <div className="p-5">
                  <Button
                    variant="outline"
                    onClick={async () => {
                      if (!confirm(t("Move to trash") + "?")) return;
                      try {
                        await trashAssetsAction([asset.id]);
                        onOpenChange(false);
                        await reload();
                      } catch (e) {
                        toast.error(
                          e instanceof Error ? e.message : t("Failed"),
                        );
                      }
                    }}
                  >
                    {t("Move to trash")}
                  </Button>
                </div>
              )}
              {/* File info */}
              <div className="px-5 py-4">
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {t("Dosya Bilgisi")}
                </h3>
                <Row label={t("Orijinal ad")}>{asset.original_filename}</Row>
                <Row label={t("Görünen ad")}>{asset.display_filename}</Row>
                <Row label={t("Medya türü")}>
                  {asset.media_type === "video" ? "Video" : t("Fotoğraf")}
                </Row>
                <Row label={t("Boyut")}>{formatBytes(asset.file_size)}</Row>
                {asset.width && asset.height && (
                  <Row
                    label={t("Çözünürlük")}
                  >{`${asset.width} × ${asset.height}`}</Row>
                )}
                <Row label={t("Depolama durumu")}>
                  {asset.status === "ready" ? t("Depolandı") : asset.status}
                </Row>
                <Row label={t("Oluşturma")}>
                  {formatDateTime(asset.created_at, locale)}
                </Row>
                <Row label={t("Güncelleme")}>
                  {formatDateTime(asset.updated_at, locale)}
                </Row>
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
                  <Download className="size-4" /> {t("İndir")}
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
                      <DialogTitle>{t("Dosyayı Yeniden Adlandır")}</DialogTitle>
                      <DialogDescription>
                        {t("Yalnızca görünen dosya adı değişir.")}
                      </DialogDescription>
                    </DialogHeader>
                    <div className="flex flex-col gap-3">
                      <div>
                        <Label className="text-xs text-muted-foreground">
                          {t("Mevcut ad")}
                        </Label>
                        <p className="mt-1 break-words rounded-md bg-muted px-3 py-2 text-sm">
                          {asset.display_filename}
                        </p>
                      </div>
                      <div>
                        <Label
                          htmlFor="rename-input"
                          className="text-xs text-muted-foreground"
                        >
                          {t("Önerilen ad")}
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
                      <Button
                        variant="outline"
                        onClick={() => setRenameOpen(false)}
                      >
                        {t("İptal")}
                      </Button>
                      <Button onClick={confirmRename}>
                        {t("Yeniden Adlandır")}
                      </Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>
              </>
            )}
          </>
        ) : (
          <div className="p-6">
            <SheetTitle>{t("File")}</SheetTitle>
            <p role="status" className="mt-4">
              {loadError ?? t("Loading…")}
            </p>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

const ACTION_CLS =
  "flex w-full flex-col items-center gap-1 rounded-md px-1 py-2 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground";

function ActionButton({
  icon: Icon,
  label,
  onClick,
}: {
  icon: typeof Star;
  label: string;
  onClick: () => void;
}) {
  return (
    <button type="button" onClick={onClick} className={ACTION_CLS}>
      <Icon className="size-4" />
      {label}
    </button>
  );
}
