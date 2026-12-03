"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useData } from "@/components/data-provider";
import { useT } from "@/components/use-t";
import {
  updateFieldFlagsAction,
  getCatalogAction,
  createFieldDefinitionAction,
  listFieldDefinitionsAction,
} from "@/lib/actions/data";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

const TYPES = [
  "text",
  "number",
  "date",
  "boolean",
  "single_select",
  "multi_select",
] as const;

type FieldDefinition = Awaited<
  ReturnType<typeof listFieldDefinitionsAction>
>[number];

export function FieldDefinitions() {
  const { preferences, refreshCatalog } = useData(),
    t = useT();
  const [fields, setFields] = useState<FieldDefinition[]>([]);
  const [label, setLabel] = useState("");
  const [key, setKey] = useState("");
  const [fieldType, setFieldType] = useState<(typeof TYPES)[number]>("text");
  const [entityType, setEntityType] = useState<"event" | "asset">("asset");
  const [required, setRequired] = useState(false);
  const [filterable, setFilterable] = useState(false);
  const [options, setOptions] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function reload() {
    const next = await listFieldDefinitionsAction();
    setFields(next);
  }

  useEffect(() => {
    void reload().catch((err: unknown) =>
      setError(err instanceof Error ? err.message : "Could not load fields"),
    );
  }, []);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const parsedOptions = options
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean)
        .map((value) => ({ value, label: value }));
      await createFieldDefinitionAction({
        entityType,
        key: key || "field_" + crypto.randomUUID().replaceAll("-", ""),
        label,
        fieldType,
        required,
        filterable,
        includeInFilename: false,
        options: parsedOptions,
      });
      setLabel("");
      setKey("");
      setOptions("");
      await reload();
      refreshCatalog(await getCatalogAction());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create field");
    } finally {
      setSaving(false);
    }
  }

  const changeFlag = async (
    field: FieldDefinition,
    flag: "required" | "filterable",
    checked: boolean,
  ) => {
    try {
      await updateFieldFlagsAction(field.id, { [flag]: checked });
      await reload();
      refreshCatalog(await getCatalogAction());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    }
  };
  const typeLabel = (value: string) =>
    t(
      (
        {
          text: "Text",
          number: "Number",
          date: "Date",
          boolean: "Boolean",
          single_select: "Single select",
          multi_select: "Multi select",
        } as Record<string, string>
      )[value] ?? value,
    );
  return (
    <div className="flex flex-col gap-4">
      <ul className="divide-y divide-border rounded-md border border-border">
        {fields.map((field) => (
          <li
            key={field.id}
            className="flex items-center justify-between gap-3 px-3 py-2 text-sm"
          >
            <span>
              <span className="font-medium">{field.label}</span>
              <span className="ml-2 text-xs text-muted-foreground">
                {t(field.entityType === "asset" ? "Files" : "Events")} ·{" "}
                {typeLabel(field.fieldType)}
                {field.required ? " · " + t("Required") : ""}
                {field.filterable ? " · " + t("Filterable") : ""}
              </span>
            </span>
            <div className="flex flex-wrap gap-2">
              <label className="flex items-center gap-1 text-xs">
                <input
                  type="checkbox"
                  checked={field.required}
                  onChange={(e) =>
                    void changeFlag(field, "required", e.target.checked)
                  }
                />
                {t("Required")}
              </label>
              <label className="flex items-center gap-1 text-xs">
                <input
                  type="checkbox"
                  checked={field.filterable}
                  onChange={(e) =>
                    void changeFlag(field, "filterable", e.target.checked)
                  }
                />
                {t("Filterable")}
              </label>
            </div>
          </li>
        ))}
        {fields.length === 0 && (
          <li className="px-3 py-4 text-sm text-muted-foreground">
            {t("No custom fields yet.")}
          </li>
        )}
      </ul>

      <form onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="field-label">{t("Label")}</Label>
          <Input
            id="field-label"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            required
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="field-entity">{t("Entity")}</Label>
          <select
            id="field-entity"
            className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
            value={entityType}
            onChange={(e) => setEntityType(e.target.value as "event" | "asset")}
          >
            {preferences.eventsEnabled && (
              <option value="event">{t("Events")}</option>
            )}
            <option value="asset">{t("Files")}</option>
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="field-type">{t("Type")}</Label>
          <select
            id="field-type"
            className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
            value={fieldType}
            onChange={(e) =>
              setFieldType(e.target.value as (typeof TYPES)[number])
            }
          >
            {TYPES.map((type) => (
              <option key={type} value={type}>
                {typeLabel(type)}
              </option>
            ))}
          </select>
        </div>
        {(fieldType === "single_select" || fieldType === "multi_select") && (
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="field-options">{t("Options")}</Label>
            <Input
              id="field-options"
              value={options}
              onChange={(e) => setOptions(e.target.value)}
              placeholder="option-a, option-b"
            />
          </div>
        )}
        <label className="flex items-center justify-between gap-3 text-sm">
          {t("Required")}
          <Switch
            checked={required}
            onCheckedChange={(value) => setRequired(Boolean(value))}
          />
        </label>
        <label className="flex items-center justify-between gap-3 text-sm">
          {t("Filterable")}
          <Switch
            checked={filterable}
            onCheckedChange={(value) => setFilterable(Boolean(value))}
          />
        </label>
        {error && (
          <p className="text-sm text-destructive sm:col-span-2">{error}</p>
        )}
        <div className="sm:col-span-2">
          <Button type="submit" size="sm" disabled={saving}>
            {t("Add field")}
          </Button>
        </div>
      </form>
    </div>
  );
}
