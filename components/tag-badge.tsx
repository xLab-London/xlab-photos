import { X } from "lucide-react"
import { cn } from "@/lib/utils"

interface TagBadgeProps {
  label: string
  variant?: "inherited" | "direct"
  onRemove?: () => void
  className?: string
}

// Inherited (event) tags are shown as muted outlines; direct (asset) tags are
// shown as solid chips so the two are visually distinct.
export function TagBadge({ label, variant = "direct", onRemove, className }: TagBadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium",
        variant === "inherited"
          ? "border border-dashed border-border bg-transparent text-muted-foreground"
          : "bg-secondary text-secondary-foreground",
        className,
      )}
    >
      {label}
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          className="-mr-0.5 rounded-full p-0.5 text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground"
          aria-label={`"${label}" etiketini kaldır`}
        >
          <X className="size-3" />
        </button>
      )}
    </span>
  )
}
