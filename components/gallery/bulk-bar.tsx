"use client"

import { useState } from "react"
import { FolderPlus, MoveRight, Star, StarOff, Tag, TextCursorInput, X } from "lucide-react"
import { useData } from "@/components/data-provider"
import { useAuth } from "@/components/auth/auth-provider"
import { Button } from "@/components/ui/button"
import {
  AddTagControl,
  AddToCollectionControl,
  BulkRenameDialog,
  MoveToEventDialog,
} from "@/components/gallery/actions"
import { formatCount } from "@/lib/format"

export function BulkBar({ selectedIds, onClear }: { selectedIds: string[]; onClear: () => void }) {
  const { setFavourite } = useData()
  const { isAdmin } = useAuth()
  const [moveOpen, setMoveOpen] = useState(false)
  const [renameOpen, setRenameOpen] = useState(false)

  if (selectedIds.length === 0) return null

  return (
    <>
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-40 flex justify-center px-4">
        <div className="pointer-events-auto flex flex-wrap items-center gap-1 rounded-full border border-border bg-card/95 p-1.5 pl-4 shadow-lg backdrop-blur">
          <span className="mr-1 text-sm font-medium tabular-nums">{formatCount(selectedIds.length)} seçili</span>
          <span className="mx-1 h-5 w-px bg-border" />

          {isAdmin && (
            <>
              <AddTagControl
                assetIds={selectedIds}
                trigger={
                  <Button variant="ghost" size="sm" className="rounded-full">
                    <Tag className="size-4" /> Etiket
                  </Button>
                }
              />
              <AddToCollectionControl
                assetIds={selectedIds}
                trigger={
                  <Button variant="ghost" size="sm" className="rounded-full">
                    <FolderPlus className="size-4" /> Koleksiyon
                  </Button>
                }
              />
            </>
          )}
          <Button variant="ghost" size="sm" className="rounded-full" onClick={() => setFavourite(selectedIds, true)}>
            <Star className="size-4" /> Favori
          </Button>
          <Button variant="ghost" size="sm" className="rounded-full" onClick={() => setFavourite(selectedIds, false)}>
            <StarOff className="size-4" />
          </Button>
          {isAdmin && (
            <>
              <Button variant="ghost" size="sm" className="rounded-full" onClick={() => setMoveOpen(true)}>
                <MoveRight className="size-4" /> Taşı
              </Button>
              <Button variant="ghost" size="sm" className="rounded-full" onClick={() => setRenameOpen(true)}>
                <TextCursorInput className="size-4" /> Adlandır
              </Button>
            </>
          )}

          <span className="mx-1 h-5 w-px bg-border" />
          <Button variant="ghost" size="icon" className="size-8 rounded-full" onClick={onClear} aria-label="Seçimi temizle">
            <X className="size-4" />
          </Button>
        </div>
      </div>

      {isAdmin && (
        <>
          <MoveToEventDialog assetIds={selectedIds} open={moveOpen} onOpenChange={setMoveOpen} onDone={onClear} />
          <BulkRenameDialog assetIds={selectedIds} open={renameOpen} onOpenChange={setRenameOpen} onDone={onClear} />
        </>
      )}
    </>
  )
}
