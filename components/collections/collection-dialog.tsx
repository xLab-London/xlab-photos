"use client";

import { useT } from "@/components/use-t";
import { useEffect, useState, useId, type ReactElement } from "react";
import { useData } from "@/components/data-provider";
import type { Collection } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { toast } from "sonner";

interface Props {
  trigger?: ReactElement;
  collection?: Collection;
  open?: boolean;
  onOpenChange?: (o: boolean) => void;
}

export function CollectionDialog({
  trigger,
  collection,
  open: openProp,
  onOpenChange,
}: Props) {
  const t = useT();

  const formId = useId();
  const { createCollection, renameCollection } = useData();
  const [internalOpen, setInternalOpen] = useState(false);
  const open = openProp ?? internalOpen;
  const setOpen = onOpenChange ?? setInternalOpen;
  const editing = Boolean(collection);
  const [name, setName] = useState(collection?.name ?? "");
  const [description, setDescription] = useState(collection?.description ?? "");

  useEffect(() => {
    if (open) {
      setName(collection?.name ?? "");
      setDescription(collection?.description ?? "");
    }
  }, [open, collection]);

  const save = async () => {
    if (!name.trim()) {
      toast.error(t("Albüm adı zorunludur"));
      return;
    }
    try {
      if (editing && collection) {
        await renameCollection(
          collection.id,
          name.trim(),
          description.trim() || null,
        );
        toast.success(t("Albüm güncellendi"));
      } else {
        await createCollection(name.trim(), description.trim() || null);
        toast.success(t("Album created"));
      }
      setOpen(false);
    } catch {
      // toast in provider
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {trigger && <DialogTrigger render={trigger} />}
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {editing ? "Albümü Düzenle" : t("Yeni Albüm")}
          </DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <div>
            <Label
              htmlFor={formId + "-name"}
              className="mb-1 block text-xs text-muted-foreground"
            >
              {t("Ad")}
            </Label>
            <Input
              id={formId + "-name"}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t("Yeni albüm")}
            />
          </div>
          <div>
            <Label
              htmlFor={formId + "-description"}
              className="mb-1 block text-xs text-muted-foreground"
            >
              {t("Açıklama (opsiyonel)")}
            </Label>
            <Textarea
              id={formId + "-description"}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            {t("İptal")}
          </Button>
          <Button onClick={() => void save()}>
            {editing ? t("Kaydet") : t("Oluştur")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
