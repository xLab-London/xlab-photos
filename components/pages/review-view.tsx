"use client"

import Link from "next/link"
import { useMemo } from "react"
import { CheckCircle2, ChevronRight, ListChecks } from "lucide-react"
import { useData } from "@/components/data-provider"
import { PageHeader } from "@/components/page-header"
import { Button } from "@/components/ui/button"
import { REVIEW_REASON_LABEL } from "@/lib/labels"
import { RelativeTime } from "@/components/relative-time"
import { toast } from "sonner"

export function ReviewView() {
  const { reviews, resolveReview } = useData()
  const open = useMemo(() => reviews.filter((r) => !r.resolved), [reviews])

  const linkFor = (entityType: string, entityId: string) =>
    entityType === "event" ? `/events/${entityId}` : `/photos?asset=${entityId}`

  return (
    <div>
      <PageHeader
        title="İnceleme Bekleyenler"
        description="Eksik veya tutarsız metadata içeren öğeler. Değerler tahmin edilmez, incelemenizi bekler."
      />

      {open.length === 0 ? (
        <div className="flex flex-col items-center gap-3 px-6 py-24 text-center">
          <div className="flex size-12 items-center justify-center rounded-full bg-success/10">
            <CheckCircle2 className="size-6 text-success" />
          </div>
          <p className="text-sm font-medium">İnceleme bekleyen öğe yok</p>
          <p className="max-w-sm text-sm text-muted-foreground">Tüm metadata güncel görünüyor.</p>
        </div>
      ) : (
        <div className="p-6">
          <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
            {open.map((item) => (
              <li key={item.id} className="flex items-center gap-3 px-4 py-3">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-warning/10">
                  <ListChecks className="size-4 text-warning" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-warning/10 px-1.5 py-0.5 text-[11px] font-medium text-warning">
                      {REVIEW_REASON_LABEL[item.reason]}
                    </span>
                    <span className="text-xs text-muted-foreground">
                  <RelativeTime iso={item.created_at} />
                </span>
                  </div>
                  <p className="mt-1 truncate text-sm text-pretty">{item.note}</p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  nativeButton={false}
                  render={<Link href={linkFor(item.entity_type, item.entity_id)} />}
                >
                  Aç <ChevronRight className="size-3.5" />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    resolveReview(item.id)
                    toast.success("İnceleme çözümlendi olarak işaretlendi")
                  }}
                >
                  Çözümle
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
