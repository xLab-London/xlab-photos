"use client";

import { useLocale } from "@/components/locale-provider";
import { useT } from "@/components/use-t";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Activity as ActivityIcon,
  ArrowLeft,
  Pencil,
  Upload,
} from "lucide-react";
import { useData } from "@/components/data-provider";
import { Gallery } from "@/components/gallery/gallery";
import { TagBadge } from "@/components/tag-badge";
import { EditEventDialog } from "@/components/events/edit-event-dialog";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatCount, formatDateTime } from "@/lib/format";
import { RelativeTime } from "@/components/relative-time";
import { useAssetPage } from "@/components/gallery/use-asset-page";
import { useAuth } from "@/components/auth/auth-provider";

export function EventDetailView({ eventId }: { eventId: string }) {
  const t = useT(),
    locale = useLocale();

  const { preferences, getEvent, activity } = useData();
  const { isAdmin } = useAuth();
  const sp = useSearchParams();
  const event = getEvent(eventId);
  const [editOpen, setEditOpen] = useState(sp.get("edit") === "1");
  const { assets, total, loading, hasMore, loadMore } = useAssetPage({
    eventId,
  });

  const photoCount = assets.filter((a) => a.media_type === "photo").length;
  const videoCount = assets.filter((a) => a.media_type === "video").length;

  const eventActivity = useMemo(
    () =>
      activity.filter(
        (a) =>
          a.entity_id === eventId ||
          (event &&
            a.description
              .toLowerCase()
              .includes(event.event_name.toLowerCase())),
      ),
    [activity, eventId, event],
  );

  if (!event) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 px-6 py-24 text-center">
        <p className="text-sm font-medium">{t("Etkinlik bulunamadı")}</p>
        <Button
          variant="outline"
          size="sm"
          nativeButton={false}
          render={<Link href="/events" />}
        >
          {t("Etkinliklere dön")}
        </Button>
      </div>
    );
  }

  return (
    <div>
      <div className="border-b border-border px-6 py-5">
        <Link
          href="/events"
          className="mb-3 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" /> {t("Etkinlikler")}
        </Link>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <p className="text-sm font-medium text-muted-foreground">
              {event.company}
            </p>
            <h1 className="text-xl font-semibold tracking-tight text-balance">
              {event.event_name}
            </h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
              <span>{event.date_display}</span>
              <span>
                {t("Eğitmen:")}
                {event.instructor ?? "—"}
              </span>
              <span>
                {formatCount(total)} {t("öğe")}
              </span>
              <span>
                {formatCount(photoCount)} {t("fotoğraf ·")}
                {formatCount(videoCount)} video
                {total > assets.length ? ` (${t("loaded page")})` : ""}
              </span>
            </div>
            {event.tags.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {event.tags.map((t) => (
                  <TagBadge key={t} label={t} variant="inherited" />
                ))}
              </div>
            )}
          </div>
          {isAdmin && preferences.eventsEnabled && (
            <div className="flex shrink-0 items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                nativeButton={false}
                render={<Link href={`/upload?event=${event.id}`} />}
              >
                <Upload className="size-4" /> {t("Yükle")}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setEditOpen(true)}
              >
                <Pencil className="size-4" /> {t("Düzenle")}
              </Button>
            </div>
          )}
        </div>
      </div>

      <Tabs defaultValue="photos" className="w-full">
        <div className="px-6 pt-4">
          <TabsList>
            <TabsTrigger value="photos">{t("Fotoğraflar")}</TabsTrigger>
            <TabsTrigger value="details">{t("Detaylar")}</TabsTrigger>
            {isAdmin && (
              <TabsTrigger value="activity">{t("Aktivite")}</TabsTrigger>
            )}
          </TabsList>
        </div>

        <TabsContent value="photos">
          <Gallery
            assets={assets}
            totalCount={total}
            loading={loading && assets.length === 0}
            loadingMore={loading && assets.length > 0}
            onLoadMore={hasMore ? loadMore : undefined}
            emptyState={
              <>
                <p className="text-sm font-medium">
                  {t("Bu etkinlikte görsel yok")}
                </p>
                <p className="text-sm text-muted-foreground">
                  {t("Yükle butonuyla bu etkinliğe fotoğraf ekleyin.")}
                </p>
              </>
            }
          />
        </TabsContent>

        <TabsContent value="details">
          <div className="grid grid-cols-1 gap-6 p-6 lg:grid-cols-2">
            <DetailCard title={t("Metadata")}>
              <DetailRow label={t("Şirket")} value={event.company} />
              <DetailRow label={t("Etkinlik")} value={event.event_name} />
              <DetailRow label={t("Tarih")} value={event.date_display} />
              <DetailRow label={t("Bitiş")} value={event.end_date ?? "—"} />
              <DetailRow
                label={t("Yıl")}
                value={event.year ? String(event.year) : "—"}
              />
              <DetailRow label={t("Eğitmen")} value={event.instructor ?? "—"} />
              <DetailRow label={t("Detay")} value={event.details ?? "—"} />
              <DetailRow label={t("Durum")} value={event.status} />
            </DetailCard>
            <DetailCard title={t("Kayıt Bilgisi")}>
              <DetailRow label={t("Etkinlik ID")} value={event.id} mono />
              <DetailRow
                label={t("Oluşturma")}
                value={formatDateTime(event.created_at, locale)}
              />
              <DetailRow
                label={t("Güncelleme")}
                value={formatDateTime(event.updated_at, locale)}
              />
              <DetailRow label={t("Öğe sayısı")} value={String(total)} />
            </DetailCard>
          </div>
        </TabsContent>

        <TabsContent value="activity">
          <div className="p-6">
            {eventActivity.length ? (
              <ul className="divide-y divide-border rounded-lg border border-border">
                {eventActivity.map((a) => (
                  <li key={a.id} className="flex items-start gap-3 px-4 py-3">
                    <ActivityIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm">{a.description}</span>
                      <span className="block text-xs text-muted-foreground">
                        <RelativeTime iso={a.created_at} />
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-12 text-center text-sm text-muted-foreground">
                {t("Bu etkinlik için aktivite kaydı yok.")}
              </p>
            )}
          </div>
        </TabsContent>
      </Tabs>

      <EditEventDialog
        event={event}
        open={editOpen}
        onOpenChange={setEditOpen}
      />
    </div>
  );
}

function DetailCard({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-lg border border-border bg-card">
      <h2 className="border-b border-border px-4 py-3 text-sm font-semibold">
        {title}
      </h2>
      <div className="flex flex-col gap-2 px-4 py-3">{children}</div>
    </section>
  );
}

function DetailRow({
  label,
  value,
  mono,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-4 text-sm">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span
        className={`min-w-0 break-words text-right font-medium ${mono ? "font-mono text-xs" : ""}`}
      >
        {value}
      </span>
    </div>
  );
}
