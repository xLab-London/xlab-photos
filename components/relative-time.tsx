"use client"

import { useEffect, useState } from "react"
import { formatDate, formatRelative } from "@/lib/format"

/**
 * Renders a relative timestamp ("5 dk önce") on the client only.
 * Server and first client render show a stable absolute date so the markup
 * matches during hydration; it upgrades to relative time after mount.
 */
export function RelativeTime({ iso, prefix }: { iso: string | null; prefix?: string }) {
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const text = mounted ? formatRelative(iso) : formatDate(iso)
  return (
    <span suppressHydrationWarning>
      {prefix ? `${prefix} ${text}` : text}
    </span>
  )
}
