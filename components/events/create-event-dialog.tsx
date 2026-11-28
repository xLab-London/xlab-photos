"use client"

import { useRouter } from "next/navigation"
import { useState, type ReactElement } from "react"
import { X } from "lucide-react"
import { useData } from "@/components/data-provider"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { toast } from "sonner"

interface CreateEventDialogProps {
  trigger: ReactElement
  onCreated?: (id: string) => void
  redirectOnCreate?: boolean
}

export function CreateEventDialog({ trigger, onCreated, redirectOnCreate }: CreateEventDialogProps) {
  const { createEvent } = useData()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [company, setCompany] = useState("")
  const [eventName, setEventName] = useState("")
  const [startDate, setStartDate] = useState("")
  const [endDate, setEndDate] = useState("")
  const [instructor, setInstructor] = useState("")
  const [details, setDetails] = useState("")
  const [tags, setTags] = useState<string[]>([])
  const [tagInput, setTagInput] = useState("")

  const [saving, setSaving] = useState(false)

  const reset = () => {
    setCompany("")
    setEventName("")
    setStartDate("")
    setEndDate("")
    setInstructor("")
    setDetails("")
    setTags([])
    setTagInput("")
  }

  const addTag = () => {
    const t = tagInput.trim()
    if (t && !tags.includes(t)) setTags([...tags, t])
    setTagInput("")
  }

  const save = async () => {
    if (!company.trim() || !eventName.trim()) {
      toast.error("Şirket ve etkinlik adı zorunludur")
      return
    }
    setSaving(true)
    try {
      const ev = await createEvent({
        company: company.trim(),
        event_name: eventName.trim(),
        start_date: startDate || null,
        end_date: endDate || null,
        instructor: instructor.trim() || null,
        details: details.trim() || null,
        tags,
      })
      toast.success(`"${ev.event_name}" etkinliği oluşturuldu`)
      setOpen(false)
      reset()
      onCreated?.(ev.id)
      if (redirectOnCreate) router.push(`/events/${ev.id}`)
    } catch {
      // toast handled in provider
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (!o) reset()
      }}
    >
      <DialogTrigger render={trigger} />
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Yeni Etkinlik</DialogTitle>
          <DialogDescription>
            Yalnızca bir veritabanı kaydı oluşturulur. Fiziksel bir depolama klasörü oluşturulmaz.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Şirket *" className="sm:col-span-1">
            <Input value={company} onChange={(e) => setCompany(e.target.value)} placeholder="Örnek A.Ş." />
          </Field>
          <Field label="Etkinlik Adı *" className="sm:col-span-1">
            <Input value={eventName} onChange={(e) => setEventName(e.target.value)} placeholder="Takım Günü" />
          </Field>
          <Field label="Tarih">
            <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </Field>
          <Field label="Bitiş Tarihi (opsiyonel)">
            <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          </Field>
          <Field label="Eğitmen (opsiyonel)" className="sm:col-span-2">
            <Input value={instructor} onChange={(e) => setInstructor(e.target.value)} placeholder="Ayşe Demir" />
          </Field>
          <Field label="Detay (opsiyonel)" className="sm:col-span-2">
            <Textarea value={details} onChange={(e) => setDetails(e.target.value)} rows={2} />
          </Field>
          <Field label="Etiketler (opsiyonel)" className="sm:col-span-2">
            <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-input p-1.5">
              {tags.map((t) => (
                <span key={t} className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-xs">
                  {t}
                  <button type="button" onClick={() => setTags(tags.filter((x) => x !== t))} aria-label="Kaldır">
                    <X className="size-3" />
                  </button>
                </span>
              ))}
              <input
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.key === "Enter" || e.key === ",") && !e.nativeEvent.isComposing) {
                    e.preventDefault()
                    addTag()
                  }
                }}
                placeholder="Etiket ekle..."
                className="min-w-24 flex-1 bg-transparent px-1 py-0.5 text-sm outline-none"
              />
            </div>
          </Field>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            İptal
          </Button>
          <Button onClick={() => void save()} disabled={saving}>
            {saving ? "Kaydediliyor..." : "Etkinlik Oluştur"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <Label className="mb-1 block text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  )
}
