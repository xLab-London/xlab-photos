"use client";

import { useEffect, useState } from "react";
import { useLocale } from "@/components/locale-provider";
import { useT } from "@/components/use-t";
import { formatDate, formatRelative } from "@/lib/format";

/**
 * Renders a relative timestamp ("5 dk önce") on the client only.
 * Server and first client render show a stable absolute date so the markup
 * matches during hydration; it upgrades to relative time after mount.
 */
export function RelativeTime({
  iso,
  prefix,
}: {
  iso: string | null;
  prefix?: string;
}) {
  const locale = useLocale(),
    t = useT();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const date = iso ? new Date(iso) : null;
  const valid = date && !Number.isNaN(date.getTime());
  const minutes = valid ? Math.round((date.getTime() - Date.now()) / 60000) : 0;
  const text = !valid
    ? "—"
    : mounted
      ? new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(
          Math.abs(minutes) < 60
            ? minutes
            : Math.abs(minutes) < 1440
              ? Math.round(minutes / 60)
              : Math.round(minutes / 1440),
          Math.abs(minutes) < 60
            ? "minute"
            : Math.abs(minutes) < 1440
              ? "hour"
              : "day",
        )
      : new Intl.DateTimeFormat(locale, {
          timeZone: "UTC",
          dateStyle: "medium",
        }).format(date);
  return (
    <span suppressHydrationWarning>
      {prefix ? `${t(prefix)} ${text}` : text}
    </span>
  );
}
