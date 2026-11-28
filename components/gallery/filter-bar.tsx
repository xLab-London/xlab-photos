"use client"

import { useCallback, useMemo, useState, useEffect } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { Search, SlidersHorizontal, Star, X } from "lucide-react"
import { useData } from "@/components/data-provider"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { activeFilterCount, parseFilters } from "@/lib/data/filter"
import { cn } from "@/lib/utils"

const ALL = "__all__"

interface FilterBarProps {
  hide?: Array<"collection" | "favourite">
}

export function FilterBar({ hide = [] }: FilterBarProps) {
  const router = useRouter()
  const pathname = usePathname()
  const sp = useSearchParams()
  const { events, collections, tags } = useData()
  const filters = parseFilters(new URLSearchParams(sp.toString()))
  const [text, setText] = useState(filters.q ?? "")

  // Debounce the free-text query into the URL.
  useEffect(() => {
    const id = setTimeout(() => {
      const current = sp.get("q") ?? ""
      if (text !== current) setParam("q", text || undefined)
    }, 300)
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text])

  const companies = useMemo(
    () => Array.from(new Set(events.map((e) => e.company))).sort(),
    [events],
  )
  const years = useMemo(
    () => Array.from(new Set(events.map((e) => e.year).filter(Boolean) as number[])).sort((a, b) => b - a),
    [events],
  )
  const instructors = useMemo(
    () => Array.from(new Set(events.map((e) => e.instructor).filter(Boolean) as string[])).sort(),
    [events],
  )

  const setParam = useCallback(
    (key: string, value?: string) => {
      const params = new URLSearchParams(sp.toString())
      if (value && value !== ALL) params.set(key, value)
      else params.delete(key)
      router.replace(`${pathname}?${params.toString()}`, { scroll: false })
    },
    [router, pathname, sp],
  )

  const clearAll = () => {
    setText("")
    router.replace(pathname, { scroll: false })
  }

  const count = activeFilterCount(filters)

  return (
    <div className="flex flex-col gap-3 border-b border-border px-6 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Dosya adı veya metadata ara..."
            className="h-9 pl-8"
          />
        </div>

        <FilterSelect
          value={filters.company}
          onChange={(v) => setParam("company", v)}
          placeholder="Şirket"
          options={companies.map((c) => ({ value: c, label: c }))}
        />
        <FilterSelect
          value={filters.event}
          onChange={(v) => setParam("event", v)}
          placeholder="Etkinlik"
          options={events.map((e) => ({ value: e.id, label: `${e.company} — ${e.event_name}` }))}
        />
        <FilterSelect
          value={filters.year}
          onChange={(v) => setParam("year", v)}
          placeholder="Yıl"
          options={years.map((y) => ({ value: String(y), label: String(y) }))}
        />
        <FilterSelect
          value={filters.instructor}
          onChange={(v) => setParam("instructor", v)}
          placeholder="Eğitmen"
          options={instructors.map((i) => ({ value: i, label: i }))}
        />
        <FilterSelect
          value={filters.type}
          onChange={(v) => setParam("type", v)}
          placeholder="Tür"
          options={[
            { value: "photo", label: "Fotoğraf" },
            { value: "video", label: "Video" },
          ]}
        />
        <FilterSelect
          value={filters.tag}
          onChange={(v) => setParam("tag", v)}
          placeholder="Etiket"
          options={tags.map((t) => ({ value: t, label: t }))}
        />
        {!hide.includes("collection") && (
          <FilterSelect
            value={filters.collection}
            onChange={(v) => setParam("collection", v)}
            placeholder="Koleksiyon"
            options={collections.map((c) => ({ value: c.id, label: c.name }))}
          />
        )}
        {!hide.includes("favourite") && (
          <Button
            variant={filters.favourite === "1" ? "default" : "outline"}
            size="sm"
            className="h-9"
            onClick={() => setParam("favourite", filters.favourite === "1" ? undefined : "1")}
          >
            <Star className={cn("size-4", filters.favourite === "1" && "fill-current")} />
            Favori
          </Button>
        )}
        <Button
          variant={filters.review === "1" ? "default" : "outline"}
          size="sm"
          className="h-9"
          onClick={() => setParam("review", filters.review === "1" ? undefined : "1")}
        >
          <SlidersHorizontal className="size-4" />
          İnceleme
        </Button>

        {count > 0 && (
          <Button variant="ghost" size="sm" className="h-9 text-muted-foreground" onClick={clearAll}>
            <X className="size-4" />
            Filtreleri temizle ({count})
          </Button>
        )}
      </div>
    </div>
  )
}

function FilterSelect({
  value,
  onChange,
  placeholder,
  options,
}: {
  value?: string
  onChange: (v: string) => void
  placeholder: string
  options: { value: string; label: string }[]
}) {
  const items: Record<string, string> = {
    [ALL]: placeholder,
    ...Object.fromEntries(options.map((o) => [o.value, o.label])),
  }
  return (
    <Select value={value ?? ALL} onValueChange={(v) => onChange(v as string)} items={items}>
      <SelectTrigger
        size="sm"
        className={cn("h-9 min-w-[120px] max-w-[200px]", value && "border-brand/50 text-foreground")}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>{placeholder}: Tümü</SelectItem>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
