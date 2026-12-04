"use client";

import { useT } from "@/components/use-t";
import { useRouter } from "next/navigation";
import {
  useState,
  useId,
  cloneElement,
  isValidElement,
  type ReactElement,
} from "react";
import { X } from "lucide-react";
import { FieldValuesInputs } from "@/components/field-values";
import { useData } from "@/components/data-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { toast } from "sonner";

interface CreateEventDialogProps {
  trigger: ReactElement;
  onCreated?: (id: string) => void;
  redirectOnCreate?: boolean;
}

export function CreateEventDialog({
  trigger,
  onCreated,
  redirectOnCreate,
}: CreateEventDialogProps) {
  const t = useT();

  const { createEvent, preferences, fieldDefinitions } = useData();
  const [fieldValues, setFieldValues] = useState<Record<string, unknown>>({});
  const fields = fieldDefinitions.filter(
    (f) =>
      f.entityType === "event" && !["company", "instructor"].includes(f.key),
  );
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [company, setCompany] = useState("");
  const [eventName, setEventName] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [instructor, setInstructor] = useState("");
  const [details, setDetails] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState("");

  const [saving, setSaving] = useState(false);

  const reset = () => {
    setFieldValues({});
    setCompany("");
    setEventName("");
    setStartDate("");
    setEndDate("");
    setInstructor("");
    setDetails("");
    setTags([]);
    setTagInput("");
  };

  const addTag = () => {
    const t = tagInput.trim();
    if (t && !tags.includes(t)) setTags([...tags, t]);
    setTagInput("");
  };

  const save = async () => {
    if (
      !eventName.trim() ||
      (fieldDefinitions.some(
        (f) => f.entityType === "event" && f.key === "company" && f.required,
      ) &&
        !company.trim())
    ) {
      toast.error(t("Zorunlu alanları doldurun"));
      return;
    }
    setSaving(true);
    try {
      const ev = await createEvent({
        field_values: fieldValues,
        company: company.trim(),
        event_name: eventName.trim(),
        start_date: startDate || null,
        end_date: endDate || null,
        instructor: instructor.trim() || null,
        details: details.trim() || null,
        tags,
      });
      toast.success(t("Event created"));
      setOpen(false);
      reset();
      onCreated?.(ev.id);
      if (redirectOnCreate) router.push(`/events/${ev.id}`);
    } catch {
      // toast handled in provider
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) reset();
      }}
    >
      <DialogTrigger render={trigger} />
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("Yeni Etkinlik")}</DialogTitle>
          <DialogDescription>
            {t("Dosyaları isteğe bağlı etkinlik bilgileriyle düzenleyin.")}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-2">
          {preferences.visibleEventFields.includes("company") && (
            <Field label={t("Şirket")} className="sm:col-span-1">
              <Input
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder={t("Example Ltd")}
              />
            </Field>
          )}
          <Field label={t("Etkinlik Adı *")} className="sm:col-span-1">
            <Input
              value={eventName}
              onChange={(e) => setEventName(e.target.value)}
              placeholder={t("Team day")}
            />
          </Field>
          <Field label={t("Tarih")}>
            <Input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </Field>
          <Field label={t("Bitiş Tarihi (opsiyonel)")}>
            <Input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </Field>
          {preferences.visibleEventFields.includes("instructor") && (
            <Field label={t("Eğitmen (opsiyonel)")} className="sm:col-span-2">
              <Input
                value={instructor}
                onChange={(e) => setInstructor(e.target.value)}
                placeholder={t("Alex Morgan")}
              />
            </Field>
          )}
          <Field label={t("Detay (opsiyonel)")} className="sm:col-span-2">
            <Textarea
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              rows={2}
            />
          </Field>
          <Field label={t("Etiketler (opsiyonel)")} className="sm:col-span-2">
            <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-input p-1.5">
              {tags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-xs"
                >
                  {tag}
                  <button
                    type="button"
                    onClick={() => setTags(tags.filter((x) => x !== tag))}
                    aria-label={t("Kaldır")}
                  >
                    <X className="size-3" />
                  </button>
                </span>
              ))}
              <input
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (
                    (e.key === "Enter" || e.key === ",") &&
                    !e.nativeEvent.isComposing
                  ) {
                    e.preventDefault();
                    addTag();
                  }
                }}
                aria-label={t("Tags")}
                placeholder={t("Etiket ekle...")}
                className="min-w-24 flex-1 bg-transparent px-1 py-0.5 text-sm outline-none"
              />
            </div>
          </Field>
        </div>

        <FieldValuesInputs
          fields={fields}
          values={fieldValues}
          onChange={(key, value) =>
            setFieldValues((v) => ({ ...v, [key]: value }))
          }
        />
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            {t("İptal")}
          </Button>
          <Button onClick={() => void save()} disabled={saving}>
            {saving ? "Kaydediliyor..." : "Etkinlik Oluştur"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Field({
  label,
  children,
  className,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  const id = useId();
  const control =
    isValidElement<{ id?: string }>(children) &&
    (children.type === Input || children.type === Textarea)
      ? cloneElement(children, { id })
      : children;
  return (
    <div className={className}>
      <Label htmlFor={id} className="mb-1 block text-xs text-muted-foreground">
        {label}
      </Label>
      {control}
    </div>
  );
}
