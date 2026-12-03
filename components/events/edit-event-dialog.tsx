"use client";

import { useT } from "@/components/use-t";
import {
  useEffect,
  useState,
  useId,
  cloneElement,
  isValidElement,
} from "react";
import { X } from "lucide-react";
import { FieldValuesInputs, fieldInputValue } from "@/components/field-values";
import { saveEventFieldValuesAction } from "@/lib/actions/data";
import { useData } from "@/components/data-provider";
import type { EventRecord } from "@/lib/types";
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
} from "@/components/ui/dialog";
import { toast } from "sonner";

export function EditEventDialog({
  event,
  open,
  onOpenChange,
}: {
  event: EventRecord;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const t = useT();

  const { updateEvent, preferences, fieldDefinitions, reload } = useData();
  const fields = fieldDefinitions.filter(
    (f) =>
      f.entityType === "event" && !["company", "instructor"].includes(f.key),
  );
  const [fieldValues, setFieldValues] = useState<Record<string, unknown>>({});
  const [company, setCompany] = useState(event.company);
  const [eventName, setEventName] = useState(event.event_name);
  const [startDate, setStartDate] = useState(event.start_date ?? "");
  const [endDate, setEndDate] = useState(event.end_date ?? "");
  const [instructor, setInstructor] = useState(event.instructor ?? "");
  const [details, setDetails] = useState(event.details ?? "");
  const [tags, setTags] = useState<string[]>(event.tags);
  const [tagInput, setTagInput] = useState("");

  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setFieldValues(
        Object.fromEntries(
          fields.map((f) => [
            f.key,
            fieldInputValue(f, event.field_values[f.key]),
          ]),
        ),
      );
      setCompany(event.company);
      setEventName(event.event_name);
      setStartDate(event.start_date ?? "");
      setEndDate(event.end_date ?? "");
      setInstructor(event.instructor ?? "");
      setDetails(event.details ?? "");
      setTags(event.tags);
    }
  }, [open, event]);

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
      await updateEvent(event.id, {
        company: company.trim(),
        event_name: eventName.trim(),
        start_date: startDate || null,
        end_date: endDate || null,
        instructor: instructor.trim() || null,
        details: details.trim() || null,
        tags,
      });
      await saveEventFieldValuesAction(event.id, fieldValues);
      await reload();
      toast.success(t("Etkinlik güncellendi"));
      onOpenChange(false);
    } catch {
      toast.error(t("Etkinlik kaydedilemedi"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("Etkinliği Düzenle")}</DialogTitle>
          <DialogDescription>
            {t("Etkinlik bilgilerini ve isteğe bağlı alanları düzenleyin.")}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-2">
          {preferences.visibleEventFields.includes("company") && (
            <Field label={t("Şirket")}>
              <Input
                value={company}
                onChange={(e) => setCompany(e.target.value)}
              />
            </Field>
          )}
          <Field label={t("Etkinlik Adı *")}>
            <Input
              value={eventName}
              onChange={(e) => setEventName(e.target.value)}
            />
          </Field>
          <Field label={t("Tarih")}>
            <Input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </Field>
          <Field label={t("Bitiş Tarihi")}>
            <Input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </Field>
          {preferences.visibleEventFields.includes("instructor") && (
            <Field label={t("Eğitmen")} className="sm:col-span-2">
              <Input
                value={instructor}
                onChange={(e) => setInstructor(e.target.value)}
              />
            </Field>
          )}
          <Field label={t("Detay")} className="sm:col-span-2">
            <Textarea
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              rows={2}
            />
          </Field>
          <Field label={t("Etiketler")} className="sm:col-span-2">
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
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("İptal")}
          </Button>
          <Button onClick={() => void save()} disabled={saving}>
            {saving ? "Kaydediliyor..." : t("Kaydet")}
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
