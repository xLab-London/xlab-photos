import Link from "next/link"
import type { LucideIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { formatCount } from "@/lib/format"

interface StatCardProps {
  label: string
  value: number
  icon: LucideIcon
  href?: string
  tone?: "default" | "warning" | "brand"
  hint?: string
}

export function StatCard({ label, value, icon: Icon, href, tone = "default", hint }: StatCardProps) {
  const content = (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-lg border border-border bg-card p-4 transition-colors",
        href && "hover:border-foreground/20 hover:bg-accent/40",
      )}
    >
      <div className="flex items-center justify-between">
        <span className="text-sm text-muted-foreground">{label}</span>
        <Icon
          className={cn(
            "size-4",
            tone === "warning" ? "text-warning" : tone === "brand" ? "text-brand" : "text-muted-foreground",
          )}
        />
      </div>
      <div className="flex items-baseline gap-2">
        <span className="text-2xl font-semibold tracking-tight tabular-nums">{formatCount(value)}</span>
        {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
      </div>
    </div>
  )
  return href ? (
    <Link href={href} className="block">
      {content}
    </Link>
  ) : (
    content
  )
}
