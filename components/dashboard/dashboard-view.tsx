"use client"

import Link from "next/link"
import { useEffect, useMemo, useState } from "react"
import {
  Activity as ActivityIcon,
  Building2,
  CalendarDays,
  ChevronRight,
  Film,
  Images,
  ListChecks,
} from "lucide-react"
import { useData } from "@/components/data-provider"
import { PageHeader } from "@/components/page-header"
import { StatCard } from "@/components/dashboard/stat-card"
import { JobStatusBadge } from "@/components/status-badge"
import { MediaThumbnail } from "@/components/media-thumbnail"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { formatCount } from "@/lib/format"
import { RelativeTime } from "@/components/relative-time"
import { JOB_TYPE_LABEL, REVIEW_REASON_LABEL } from "@/lib/labels"
import { getDashboardStatsAction, listAssetsPageAction } from "@/lib/actions/data"
import { useAuth } from "@/components/auth/auth-provider"
import type { Asset } from "@/lib/types"
import type { DashboardStats } from "@/lib/catalog-types"

function Panel({
  title,
  href,
  children,
}: {
  title: string
  href?: string
  children: React.ReactNode
}) {
  return (
    <section className="flex flex-col rounded-lg border border-border bg-card">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <h2 className="text-sm font-semibold">{title}</h2>
        {href && (
          <Link
            href={href}
            className="flex items-center gap-0.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
          >
            Tümü <ChevronRight className="size-3.5" />
          </Link>
        )}
      </div>
      <div className="min-h-0 flex-1">{children}</div>
    </section>
  )
}

export function DashboardView() {
  const { events, jobs, reviews, activity } = useData()
  const { isAdmin } = useAuth()
  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [recentAssets, setRecentAssets] = useState<Asset[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    Promise.all([
      getDashboardStatsAction(),
      listAssetsPageAction({ page: 1, pageSize: 12 }),
    ])
      .then(([s, page]) => {
        if (cancelled) return
        setStats(s)
        setRecentAssets(page.assets)
      })
      .catch(console.error)
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
  }, [events.length, jobs.length, reviews.length, activity.length])

  const recentEvents = useMemo(
    () => [...events].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 5),
    [events],
  )
  const latestJobs = useMemo(() => [...jobs].slice(0, 4), [jobs])
  const reviewItems = useMemo(() => reviews.filter((r) => !r.resolved).slice(0, 5), [reviews])
  const recentActivity = useMemo(() => activity.slice(0, 6), [activity])

  const kpi = stats ?? {
    photos: 0,
    videos: 0,
    events: events.length,
    companies: new Set(events.map((e) => e.company)).size,
    missingMetadata: 0,
    needsReview: reviews.filter((r) => !r.resolved).length,
  }

  return (
    <div>
      <PageHeader title="Dashboard" description="Arşivin genel durumu ve son işlemler.">
        {isAdmin && (
        <Button size="sm" nativeButton={false} render={<Link href="/upload" />}>
          Yükle
        </Button>
        )}
      </PageHeader>

      <div className="flex flex-col gap-6 p-6">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          <StatCard label="Toplam Fotoğraf" value={kpi.photos} icon={Images} href="/photos" />
          <StatCard label="Toplam Video" value={kpi.videos} icon={Film} href="/photos?type=video" />
          <StatCard label="Toplam Etkinlik" value={kpi.events} icon={CalendarDays} href="/events" />
          <StatCard label="Toplam Şirket" value={kpi.companies} icon={Building2} href="/events" />
          <StatCard
            label="Eksik Metadata"
            value={kpi.missingMetadata}
            icon={ListChecks}
            href="/review"
            tone="warning"
          />
          <StatCard
            label="İnceleme Bekleyen"
            value={kpi.needsReview}
            icon={ListChecks}
            href="/review"
            tone="warning"
          />
        </div>

        <Panel title="Son Eklenen Görseller" href="/photos">
          {loading && recentAssets.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-muted-foreground">Yükleniyor…</p>
          ) : recentAssets.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-muted-foreground">Henüz yüklenen görsel yok.</p>
          ) : (
            <div className="grid grid-cols-4 gap-2 p-4 sm:grid-cols-6 lg:grid-cols-12">
              {recentAssets.map((asset) => (
                <Link
                  key={asset.id}
                  href={`/photos?asset=${asset.id}`}
                  className="group relative aspect-square overflow-hidden rounded-md ring-offset-2 ring-offset-card transition-all hover:ring-2 hover:ring-brand"
                >
                  <MediaThumbnail asset={asset} className="size-full" sizes="120px" />
                </Link>
              ))}
            </div>
          )}
        </Panel>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Panel title="Son Etkinlikler" href="/events">
            {recentEvents.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-muted-foreground">Henüz etkinlik yok.</p>
            ) : (
              <ul className="divide-y divide-border">
                {recentEvents.map((event) => (
                  <li key={event.id}>
                    <Link
                      href={`/events/${event.id}`}
                      className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-accent/40"
                    >
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-secondary text-xs font-semibold">
                        {event.company.slice(0, 2).toUpperCase()}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{event.event_name}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {event.company} · {event.date_display}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Son İşlemler" href={isAdmin ? "/processing" : undefined}>
            {latestJobs.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-muted-foreground">Henüz işlem kaydı yok.</p>
            ) : (
              <ul className="divide-y divide-border">
                {latestJobs.map((job) => {
                  const pct = job.progress_total
                    ? Math.round((job.progress_current / job.progress_total) * 100)
                    : 0
                  return (
                    <li key={job.id} className="flex flex-col gap-2 px-4 py-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium">{JOB_TYPE_LABEL[job.type]}</span>
                        <JobStatusBadge status={job.status} />
                      </div>
                      <Progress value={pct} className="h-1.5" />
                      <div className="flex items-center justify-between text-xs text-muted-foreground tabular-nums">
                        <span>
                          {formatCount(job.progress_current)} / {formatCount(job.progress_total)}
                        </span>
                        <span>{pct}%</span>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </Panel>

          <Panel title="İnceleme Bekleyenler" href={isAdmin ? "/review" : undefined}>
            {reviewItems.length ? (
              <ul className="divide-y divide-border">
                {reviewItems.map((item) => (
                  <li key={item.id} className="flex items-start gap-3 px-4 py-3">
                    <span className="mt-0.5 rounded bg-warning/10 px-1.5 py-0.5 text-[11px] font-medium text-warning">
                      {REVIEW_REASON_LABEL[item.reason]}
                    </span>
                    <span className="min-w-0 flex-1 text-sm text-muted-foreground text-pretty">{item.note}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-4 py-8 text-center text-sm text-muted-foreground">İnceleme bekleyen öğe yok.</p>
            )}
          </Panel>

          <Panel title="Son Aktiviteler" href={isAdmin ? "/activity" : undefined}>
            {recentActivity.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-muted-foreground">Henüz aktivite yok.</p>
            ) : (
              <ul className="divide-y divide-border">
                {recentActivity.map((a) => (
                  <li key={a.id} className="flex items-start gap-3 px-4 py-3">
                    <ActivityIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm text-pretty">{a.description}</span>
                      <span className="block text-xs text-muted-foreground">
                        <RelativeTime iso={a.created_at} />
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </div>
  )
}
