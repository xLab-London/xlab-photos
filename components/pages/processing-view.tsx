"use client";

import { useLocale } from "@/components/locale-provider";
import { useT } from "@/components/use-t";
import { useMemo } from "react";
import { CheckCircle2, Loader, XCircle } from "lucide-react";
import { useData } from "@/components/data-provider";
import { PageHeader } from "@/components/page-header";
import { JobStatusBadge } from "@/components/status-badge";
import { Progress } from "@/components/ui/progress";
import { JOB_TYPE_LABEL } from "@/lib/labels";
import { formatCount, formatDateTime } from "@/lib/format";
import { RelativeTime } from "@/components/relative-time";

export function ProcessingView() {
  const t = useT(),
    locale = useLocale();

  const { jobs } = useData();

  const summary = useMemo(() => {
    const success = jobs
      .filter(
        (j) => j.status === "completed" || j.status === "completed_with_errors",
      )
      .reduce((n, j) => n + j.progress_current, 0);
    const processing = jobs
      .filter((j) => j.status === "processing")
      .reduce((n, j) => n + j.progress_current, 0);
    const errors = jobs.reduce((n, j) => n + j.error_count, 0);
    return { success, processing, errors };
  }, [jobs]);

  return (
    <div>
      <PageHeader
        title={t("İşlem Kuyruğu")}
        description={t(
          "Arka plan işlemlerinin ve depolama işlemlerinin durumu.",
        )}
      />

      <div className="flex flex-col gap-6 p-6">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <SummaryCard
            icon={CheckCircle2}
            tone="success"
            label={t("Başarılı")}
            value={summary.success}
          />
          <SummaryCard
            icon={Loader}
            tone="brand"
            label={t("İşleniyor")}
            value={summary.processing}
          />
          <SummaryCard
            icon={XCircle}
            tone="destructive"
            label={t("Hata")}
            value={summary.errors}
          />
        </div>

        <ul className="flex flex-col gap-3">
          {jobs.map((job) => {
            const pct = job.progress_total
              ? Math.round((job.progress_current / job.progress_total) * 100)
              : 0;
            const meta = Object.entries(job.metadata)
              .map(([, v]) => String(v))
              .join(" · ");
            return (
              <li
                key={job.id}
                className="rounded-lg border border-border bg-card p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold">
                      {t(JOB_TYPE_LABEL[job.type])}
                    </p>
                    {meta && (
                      <p className="text-xs text-muted-foreground">{meta}</p>
                    )}
                  </div>
                  <JobStatusBadge status={job.status} />
                </div>
                <Progress value={pct} className="mt-3 h-1.5" />
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground tabular-nums">
                  <span>
                    {formatCount(job.progress_current)} /{" "}
                    {formatCount(job.progress_total)} {t("işlendi")}
                    {job.error_count > 0 && (
                      <span className="ml-2 text-destructive">
                        {formatCount(job.error_count)} {t("hata")}
                      </span>
                    )}
                  </span>
                  <span>
                    {pct}% ·{" "}
                    {job.completed_at ? (
                      <RelativeTime
                        iso={job.completed_at}
                        prefix={t("Completed")}
                      />
                    ) : job.started_at ? (
                      <RelativeTime iso={job.started_at} prefix={t("Started")} />
                    ) : (
                      `${t("Created")} ${formatDateTime(job.created_at, locale)}`
                    )}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

function SummaryCard({
  icon: Icon,
  tone,
  label,
  value,
}: {
  icon: typeof CheckCircle2;
  tone: "success" | "brand" | "destructive";
  label: string;
  value: number;
}) {
  const toneCls =
    tone === "success"
      ? "text-success bg-success/10"
      : tone === "brand"
        ? "text-brand bg-brand/10"
        : "text-destructive bg-destructive/10";
  return (
    <div className="flex items-center gap-3 rounded-lg border border-border bg-card p-4">
      <span
        className={`flex size-10 items-center justify-center rounded-md ${toneCls}`}
      >
        <Icon className="size-5" />
      </span>
      <div>
        <p className="text-xl font-semibold tabular-nums">
          {formatCount(value)}
        </p>
        <p className="text-xs text-muted-foreground">{label}</p>
      </div>
    </div>
  );
}
