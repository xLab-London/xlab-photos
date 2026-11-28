"use client"

import { useMemo, useState, type ReactElement } from "react"
import { Check, FolderPlus, Plus } from "lucide-react"
import { useData } from "@/components/data-provider"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import { toast } from "sonner"

/** Pick or create a tag, then apply to the given asset ids. */
export function AddTagControl({
  assetIds,
  trigger,
  onDone,
}: {
  assetIds: string[]
  trigger: React.ReactNode
  onDone?: () => void
}) {
  const { tags, addTag } = useData()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")

  const apply = (tag: string) => {
    const clean = tag.trim()
    if (!clean) return
    addTag(assetIds, clean)
    toast.success(`"${clean}" etiketi ${assetIds.length} öğeye eklendi`)
    setOpen(false)
    setQuery("")
    onDone?.()
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={trigger as ReactElement} />
      <PopoverContent className="w-64 p-0" align="start">
        <Command>
          <CommandInput placeholder="Etiket ara veya oluştur..." value={query} onValueChange={setQuery} />
          <CommandList>
            <CommandEmpty className="p-2">
              {query.trim() ? (
                <button
                  type="button"
                  onClick={() => apply(query)}
                  className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent"
                >
                  <Plus className="size-4" /> {`"${query.trim()}" oluştur`}
                </button>
              ) : (
                <span className="px-2 py-1.5 text-sm text-muted-foreground">Etiket bulunamadı</span>
              )}
            </CommandEmpty>
            <CommandGroup>
              {tags.map((tag) => (
                <CommandItem key={tag} value={tag} onSelect={() => apply(tag)}>
                  {tag}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

/** Toggle membership of the given asset ids in collections. */
export function AddToCollectionControl({
  assetIds,
  trigger,
  onDone,
}: {
  assetIds: string[]
  trigger: React.ReactNode
  onDone?: () => void
}) {
  const { collections, assets, addToCollection, removeFromCollection, createCollection } = useData()
  const [open, setOpen] = useState(false)
  const [creating, setCreating] = useState("")

  // A collection is "checked" when every selected asset is already in it.
  const membership = useMemo(() => {
    const selected = assets.filter((a) => assetIds.includes(a.id))
    const map: Record<string, boolean> = {}
    for (const c of collections) {
      map[c.id] = selected.length > 0 && selected.every((a) => a.collection_ids.includes(c.id))
    }
    return map
  }, [assets, assetIds, collections])

  const toggle = (id: string, name: string) => {
    if (membership[id]) {
      removeFromCollection(assetIds, id)
      toast.success(`"${name}" koleksiyonundan çıkarıldı`)
    } else {
      addToCollection(assetIds, id)
      toast.success(`"${name}" koleksiyonuna eklendi`)
    }
  }

  const create = async () => {
    const name = creating.trim()
    if (!name) return
    try {
      const col = await createCollection(name, null)
      await addToCollection(assetIds, col.id)
      toast.success(`"${name}" koleksiyonu oluşturuldu ve eklendi`)
      setCreating("")
      onDone?.()
    } catch {
      // toast in provider
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={trigger as ReactElement} />
      <PopoverContent className="w-64 p-2" align="start">
        <p className="px-1 py-1 text-xs font-medium text-muted-foreground">Koleksiyonlar</p>
        <div className="max-h-56 overflow-y-auto">
          {collections.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => toggle(c.id, c.name)}
              className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent"
            >
              <span
                className={cn(
                  "flex size-4 items-center justify-center rounded border",
                  membership[c.id] ? "border-brand bg-brand text-brand-foreground" : "border-input",
                )}
              >
                {membership[c.id] && <Check className="size-3" />}
              </span>
              <span className="truncate">{c.name}</span>
            </button>
          ))}
        </div>
        <div className="mt-2 flex items-center gap-1 border-t border-border pt-2">
          <Input
            value={creating}
            onChange={(e) => setCreating(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) void create()
            }}
            placeholder="Yeni koleksiyon"
            className="h-8"
          />
          <Button size="icon" variant="outline" className="size-8 shrink-0" onClick={() => void create()}>
            <FolderPlus className="size-4" />
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}

/** Move assets to another event. */
export function MoveToEventDialog({
  assetIds,
  open,
  onOpenChange,
  onDone,
}: {
  assetIds: string[]
  open: boolean
  onOpenChange: (o: boolean) => void
  onDone?: () => void
}) {
  const { events, moveAssets } = useData()
  const [target, setTarget] = useState<string>("")
  const [query, setQuery] = useState("")

  const filtered = events.filter((e) =>
    `${e.company} ${e.event_name}`.toLowerCase().includes(query.toLowerCase()),
  )

  const confirm = async () => {
    if (!target) return
    await moveAssets(assetIds, target)
    const ev = events.find((e) => e.id === target)
    toast.success(`${assetIds.length} öğe "${ev?.event_name}" etkinliğine taşındı`)
    onOpenChange(false)
    setTarget("")
    onDone?.()
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Etkinliğe Taşı</DialogTitle>
          <DialogDescriptionText count={assetIds.length} />
        </DialogHeader>
        <div className="flex flex-col gap-2">
          <Input placeholder="Etkinlik ara..." value={query} onChange={(e) => setQuery(e.target.value)} />
          <div className="max-h-64 overflow-y-auto rounded-md border border-border">
            {filtered.map((e) => (
              <button
                key={e.id}
                type="button"
                onClick={() => setTarget(e.id)}
                className={cn(
                  "flex w-full items-center gap-3 border-b border-border px-3 py-2 text-left last:border-0 hover:bg-accent",
                  target === e.id && "bg-accent",
                )}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{e.event_name}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {e.company} · {e.date_display}
                  </span>
                </span>
                {target === e.id && <Check className="size-4 text-brand" />}
              </button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            Sadece etkinlik bağlantısı (event_id) güncellenir. Depolanan dosya taşınmaz.
          </p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            İptal
          </Button>
          <Button onClick={() => void confirm()} disabled={!target}>
            Taşı
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function DialogDescriptionText({ count }: { count: number }) {
  return <DialogDescription>{count} öğe seçili hedef etkinliğe taşınacak.</DialogDescription>
}

/** Confirm + preview for bulk rename using the naming rule. */
export function BulkRenameDialog({
  assetIds,
  open,
  onOpenChange,
  onDone,
}: {
  assetIds: string[]
  open: boolean
  onOpenChange: (o: boolean) => void
  onDone?: () => void
}) {
  const { bulkRename } = useData()

  const confirm = async () => {
    const n = await bulkRename(assetIds)
    toast.success(`${n} dosya adlandırma kuralıyla yeniden adlandırıldı`)
    onOpenChange(false)
    onDone?.()
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Adlandırma Kuralıyla Yeniden Adlandır</DialogTitle>
          <DialogDescription>
            {assetIds.length} dosya, ait olduğu etkinliğin standart adlandırma kuralına göre yeniden
            adlandırılacak. Yalnızca görünen ad (display_filename) değişir; depolanan dosya değişmez.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            İptal
          </Button>
          <Button onClick={() => void confirm()}>Yeniden Adlandır</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
