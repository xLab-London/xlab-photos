"use client"

import { useEffect, useState, type ReactElement } from "react"
import { useData } from "@/components/data-provider"
import type { Collection } from "@/lib/types"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { toast } from "sonner"

interface Props {
  trigger?: ReactElement
  collection?: Collection
  open?: boolean
  onOpenChange?: (o: boolean) => void
}

export function CollectionDialog({ trigger, collection, open: openProp, onOpenChange }: Props) {
  const { createCollection, renameCollection } = useData()
  const [internalOpen, setInternalOpen] = useState(false)
  const open = openProp ?? internalOpen
  const setOpen = onOpenChange ?? setInternalOpen
  const editing = Boolean(collection)
  const [name, setName] = useState(collection?.name ?? "")
  const [description, setDescription] = useState(collection?.description ?? "")

  useEffect(() => {
    if (open) {
      setName(collection?.name ?? "")
      setDescription(collection?.description ?? "")
    }
  }, [open, collection])

  const save = async () => {
    if (!name.trim()) {
      toast.error("Koleksiyon adı zorunludur")
      return
    }
    try {
      if (editing && collection) {
        await renameCollection(collection.id, name.trim(), description.trim() || null)
        toast.success("Koleksiyon güncellendi")
      } else {
        await createCollection(name.trim(), description.trim() || null)
        toast.success(`"${name.trim()}" koleksiyonu oluşturuldu`)
      }
      setOpen(false)
    } catch {
      // toast in provider
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {trigger && <DialogTrigger render={trigger} />}
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editing ? "Koleksiyonu Düzenle" : "Yeni Koleksiyon"}</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <div>
            <Label className="mb-1 block text-xs text-muted-foreground">Ad</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="LinkedIn" />
          </div>
          <div>
            <Label className="mb-1 block text-xs text-muted-foreground">Açıklama (opsiyonel)</Label>
            <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            İptal
          </Button>
          <Button onClick={() => void save()}>{editing ? "Kaydet" : "Oluştur"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
