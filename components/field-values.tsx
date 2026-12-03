"use client";
import { useEffect, useState } from "react";
import type { FieldDefinition } from "@/lib/repositories/fields";
import { useData } from "@/components/data-provider";
import { useT } from "@/components/use-t";
import { Button } from "@/components/ui/button";
import {
  saveAssetFieldValuesAction,
  saveEventFieldValuesAction,
} from "@/lib/actions/data";
import { toast } from "sonner";
export function fieldInputValue(
  field: FieldDefinition,
  value: string | null | undefined,
): unknown {
  if (field.fieldType === "multi_select") {
    try {
      return JSON.parse(value ?? "[]");
    } catch {
      return (value ?? "")
        .split(",")
        .map((v) => v.trim())
        .filter(Boolean);
    }
  }
  return value ?? "";
}
export function FieldValuesInputs({
  fields,
  values,
  onChange,
}: {
  fields: FieldDefinition[];
  values: Record<string, unknown>;
  onChange: (key: string, value: unknown) => void;
}) {
  const t = useT();
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {fields.map((f) => (
        <label key={f.id} className="flex flex-col gap-1 text-sm">
          {f.label}
          {f.required ? " *" : ""}
          {f.fieldType === "boolean" ? (
            <select
              className="rounded border bg-background p-2"
              value={String(values[f.key] ?? "")}
              onChange={(e) => onChange(f.key, e.target.value)}
            >
              <option value="">{t("Unknown")}</option>
              <option value="true">{t("Yes")}</option>
              <option value="false">{t("No")}</option>
            </select>
          ) : f.fieldType === "single_select" ||
            f.fieldType === "multi_select" ? (
            <select
              className="rounded border bg-background p-2"
              multiple={f.fieldType === "multi_select"}
              value={
                f.fieldType === "multi_select"
                  ? Array.isArray(values[f.key])
                    ? (values[f.key] as string[])
                    : []
                  : String(values[f.key] ?? "")
              }
              onChange={(e) =>
                onChange(
                  f.key,
                  f.fieldType === "multi_select"
                    ? Array.from(e.target.selectedOptions, (o) => o.value)
                    : e.target.value,
                )
              }
            >
              {f.fieldType === "single_select" && <option value="">—</option>}
              {f.options.map((o) => (
                <option key={o.id} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          ) : (
            <input
              className="rounded border bg-background p-2"
              type={
                f.fieldType === "date"
                  ? "date"
                  : f.fieldType === "number"
                    ? "number"
                    : "text"
              }
              step={f.fieldType === "number" ? "any" : undefined}
              value={String(values[f.key] ?? "")}
              onChange={(e) => onChange(f.key, e.target.value)}
            />
          )}
        </label>
      ))}
    </div>
  );
}
export function FieldValuesEditor({
  entityType,
  entityId,
  initial,
}: {
  entityType: "asset" | "event";
  entityId: string;
  initial: Record<string, string | null>;
}) {
  const { fieldDefinitions, mergeAssets, refreshCatalog, reload } = useData(),
    t = useT();
  const fields = fieldDefinitions.filter((f) => f.entityType === entityType);
  const [values, setValues] = useState<Record<string, unknown>>({}),
    [saving, setSaving] = useState(false);
  useEffect(() => {
    setValues(
      Object.fromEntries(
        fields.map((f) => [f.key, fieldInputValue(f, initial[f.key])]),
      ),
    );
  }, [entityId, initial, fieldDefinitions]);
  if (!fields.length) return null;
  const save = async () => {
    setSaving(true);
    try {
      if (entityType === "asset") {
        const a = await saveAssetFieldValuesAction(entityId, values);
        if (a) mergeAssets([a]);
      } else await saveEventFieldValuesAction(entityId, values);
      await reload();
      toast.success(t("Saved"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setSaving(false);
    }
  };
  return (
    <section className="space-y-3">
      <h3 className="text-sm font-medium">{t("Custom fields")}</h3>
      <FieldValuesInputs
        fields={fields}
        values={values}
        onChange={(key, value) => setValues((v) => ({ ...v, [key]: value }))}
      />
      <Button size="sm" disabled={saving} onClick={() => void save()}>
        {t("Save")}
      </Button>
    </section>
  );
}
