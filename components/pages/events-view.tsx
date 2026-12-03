"use client";

import { useT } from "@/components/use-t";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Plus, Search } from "lucide-react";
import { useData } from "@/components/data-provider";
import { PageHeader } from "@/components/page-header";
import { CreateEventDialog } from "@/components/events/create-event-dialog";
import { TagBadge } from "@/components/tag-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatCount } from "@/lib/format";
import { listEventsWithCountsAction } from "@/lib/actions/data";
import { useAuth } from "@/components/auth/auth-provider";
import type { EventListItem } from "@/lib/catalog-types";

const ALL = "__all__";

export function EventsView() {
  const t = useT();

  const { events, preferences } = useData();
  const { isAdmin } = useAuth();
  const [company, setCompany] = useState(ALL);
  const [year, setYear] = useState(ALL);
  const [q, setQ] = useState("");
  const [items, setItems] = useState<EventListItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void listEventsWithCountsAction()
      .then((data) => {
        if (!cancelled) setItems(data);
      })
      .catch(console.error)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
  }, [events]);

  const companies = useMemo(
    () => Array.from(new Set(events.map((e) => e.company))).sort(),
    [events],
  );
  const years = useMemo(
    () =>
      Array.from(
        new Set(events.map((e) => e.year).filter(Boolean) as number[]),
      ).sort((a, b) => b - a),
    [events],
  );

  const filtered = useMemo(
    () =>
      items
        .filter((i) => (company === ALL ? true : i.event.company === company))
        .filter((i) => (year === ALL ? true : String(i.event.year) === year))
        .filter((i) =>
          q
            ? `${i.event.company} ${i.event.event_name}`
                .toLowerCase()
                .includes(q.toLowerCase())
            : true,
        )
        .sort((a, b) =>
          (b.event.start_date ?? "").localeCompare(a.event.start_date ?? ""),
        ),
    [items, company, year, q],
  );

  const companyItems = {
    [ALL]: "Tüm şirketler",
    ...Object.fromEntries(companies.map((c) => [c, c])),
  };
  const yearItems = {
    [ALL]: "Tüm yıllar",
    ...Object.fromEntries(years.map((y) => [String(y), String(y)])),
  };

  return (
    <div>
      <PageHeader
        title={t("Etkinlikler")}
        description={t("İsterseniz dosyaları etkinliklerle ilişkilendirin.")}
      >
        {isAdmin && preferences.eventsEnabled && (
          <CreateEventDialog
            redirectOnCreate
            trigger={
              <Button size="sm">
                <Plus className="size-4" /> {t("Yeni Etkinlik")}
              </Button>
            }
          />
        )}
      </PageHeader>

      <div className="flex flex-wrap items-center gap-2 border-b border-border px-6 py-3">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("Etkinlik ara...")}
            className="h-9 pl-8"
          />
        </div>
        <Select
          value={company}
          onValueChange={(v) => setCompany(v ?? ALL)}
          items={companyItems}
        >
          <SelectTrigger size="sm" className="h-9 min-w-[150px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(companyItems).map(([v, l]) => (
              <SelectItem key={v} value={v}>
                {l}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={year}
          onValueChange={(v) => setYear(v ?? ALL)}
          items={yearItems}
        >
          <SelectTrigger size="sm" className="h-9 min-w-[120px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(yearItems).map(([v, l]) => (
              <SelectItem key={v} value={v}>
                {l}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {loading && items.length === 0 ? (
        <p className="px-6 py-24 text-center text-sm text-muted-foreground">
          {t("Etkinlikler yükleniyor…")}
        </p>
      ) : filtered.length === 0 ? (
        <p className="px-6 py-24 text-center text-sm text-muted-foreground">
          {t("Etkinlik bulunamadı.")}
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-4 p-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map(({ event, assetCount, coverAssetId }) => (
            <Link
              key={event.id}
              href={`/events/${event.id}`}
              className="group flex flex-col overflow-hidden rounded-lg border border-border bg-card transition-all hover:border-foreground/20 hover:shadow-sm"
            >
              <div className="relative aspect-[16/10] w-full bg-muted">
                {coverAssetId ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={`/api/media/${coverAssetId}/preview`}
                    alt=""
                    className="size-full object-cover"
                    loading="lazy"
                  />
                ) : (
                  <div className="flex size-full items-center justify-center text-xs text-muted-foreground">
                    {t("Görsel yok")}
                  </div>
                )}
                <span className="absolute bottom-2 right-2 rounded-full bg-black/70 px-2 py-0.5 text-[11px] font-medium text-white">
                  {formatCount(assetCount)} {t("öğe")}
                </span>
              </div>
              <div className="flex flex-1 flex-col gap-2 p-3">
                <div>
                  <p className="truncate text-sm font-semibold">
                    {event.event_name}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {event.company} · {event.date_display}
                  </p>
                </div>
                {event.tags.length > 0 && (
                  <div className="mt-auto flex flex-wrap gap-1">
                    {event.tags.slice(0, 3).map((t) => (
                      <TagBadge key={t} label={t} variant="inherited" />
                    ))}
                  </div>
                )}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
