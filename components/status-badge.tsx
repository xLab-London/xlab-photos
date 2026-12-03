"use client";
import { useT } from "@/components/use-t";
import { cn } from "@/lib/utils";
import type { JobStatus } from "@/lib/types";
import { JOB_STATUS_LABEL, JOB_STATUS_TONE } from "@/lib/labels";

const TONE_CLASSES: Record<string, { dot: string; text: string; bg: string }> =
  {
    muted: {
      dot: "bg-muted-foreground",
      text: "text-muted-foreground",
      bg: "bg-muted",
    },
    brand: { dot: "bg-brand", text: "text-brand", bg: "bg-brand/10" },
    success: { dot: "bg-success", text: "text-success", bg: "bg-success/10" },
    warning: { dot: "bg-warning", text: "text-warning", bg: "bg-warning/10" },
    destructive: {
      dot: "bg-destructive",
      text: "text-destructive",
      bg: "bg-destructive/10",
    },
  };

export function JobStatusBadge({ status }: { status: JobStatus }) {
  const t = useT();
  const tone = TONE_CLASSES[JOB_STATUS_TONE[status]];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium",
        tone.bg,
        tone.text,
      )}
    >
      <span
        className={cn(
          "size-1.5 rounded-full",
          tone.dot,
          status === "processing" && "animate-pulse",
        )}
      />
      {t(JOB_STATUS_LABEL[status])}
    </span>
  );
}
