"use client";
import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useData } from "@/components/data-provider";
import { useAuth } from "@/components/auth/auth-provider";
import { useT } from "@/components/use-t";
import { parseFilters } from "@/lib/data/filter";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
export function FilterBar({
  hide = [],
}: {
  hide?: Array<"collection" | "favourite">;
}) {
  const { events, collections, tags, preferences, fieldDefinitions } =
      useData(),
    { isAdmin } = useAuth(),
    t = useT(),
    sp = useSearchParams(),
    router = useRouter(),
    path = usePathname();
  const f = parseFilters(new URLSearchParams(sp.toString())),
    [q, setQ] = useState(f.q ?? "");
  const set = (key: string, v: string) => {
    const p = new URLSearchParams(sp.toString());
    if (v) p.set(key, v);
    else p.delete(key);
    if (key === "field") p.delete("fieldValue");
    router.replace(`${path}?${p}`, { scroll: false });
  };
  useEffect(() => {
    const timer = setTimeout(() => {
      if (q !== (sp.get("q") ?? "")) set("q", q);
    }, 300);
    return () => clearTimeout(timer);
  }, [q]);
  const select = (
    key: string,
    label: string,
    items: Array<[string, string]>,
  ) => (
    <label className="flex min-w-32 flex-col gap-1 text-xs">
      {t(label)}
      <select
        className="rounded border bg-background p-2 text-sm"
        value={String(f[key as keyof typeof f] ?? "")}
        onChange={(e) => set(key, e.target.value)}
      >
        <option value="">{t("All")}</option>
        {items.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
  const field = fieldDefinitions.find((d) => d.id === f.field),
    fields = fieldDefinitions.filter(
      (d) =>
        d.filterable && (d.entityType === "asset" || preferences.eventsEnabled),
    );
  return (
    <div className="flex flex-col gap-3 border-b p-6">
      <Input
        aria-label={t("Search filenames, tags and albums…")}
        placeholder={t("Search filenames, tags and albums…")}
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <div className="flex flex-wrap items-end gap-3">
        {select("type", t("Files"), [
          ["photo", t("Photos")],
          ["video", t("Videos")],
        ])}
        {select(
          "tag",
          t("Tags"),
          tags.map((v) => [v, v]),
        )}
        {!hide.includes("collection") &&
          select(
            "collection",
            t("Albums"),
            collections.map((c) => [c.id, c.name]),
          )}
        {preferences.eventsEnabled && (
          <>
            {select(
              "event",
              t("Events"),
              events.map((e) => [e.id, e.event_name]),
            )}
            {preferences.visibleEventFields.includes("company") &&
              select(
                "company",
                t("Company"),
                [...new Set(events.map((e) => e.company).filter(Boolean))]
                  .sort()
                  .map((v) => [v, v]),
              )}
            {preferences.visibleEventFields.includes("instructor") &&
              select(
                "instructor",
                t("Instructor"),
                [
                  ...new Set(
                    events
                      .map((e) => e.instructor)
                      .filter((v): v is string => Boolean(v)),
                  ),
                ]
                  .sort()
                  .map((v) => [v, v]),
              )}
          </>
        )}
        {(["uploadedAfter", "uploadedBefore"] as const).map((key, i) => (
          <label key={key} className="flex flex-col gap-1 text-xs">
            {t(i ? "Uploaded before" : "Uploaded after")}
            <input
              type="date"
              value={f[key] ?? ""}
              onChange={(e) => set(key, e.target.value)}
              className="rounded border bg-background p-2 text-sm"
            />
          </label>
        ))}
        {fields.length > 0 &&
          select(
            "field",
            t("Custom fields"),
            fields.map((d) => [d.id, d.label]),
          )}
        {field && (
          <label className="flex flex-col gap-1 text-xs">
            {field.label}
            {field.fieldType.endsWith("select") ||
            field.fieldType === "boolean" ? (
              <select
                className="rounded border bg-background p-2 text-sm"
                value={f.fieldValue ?? ""}
                onChange={(e) => set("fieldValue", e.target.value)}
              >
                <option value="">—</option>
                {(field.fieldType === "boolean"
                  ? [
                      { value: "true", label: t("Yes") },
                      { value: "false", label: t("No") },
                    ]
                  : field.options
                ).map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            ) : (
              <Input
                type={
                  field.fieldType === "date"
                    ? "date"
                    : field.fieldType === "number"
                      ? "number"
                      : "text"
                }
                step="any"
                value={f.fieldValue ?? ""}
                onChange={(e) => set("fieldValue", e.target.value)}
              />
            )}
          </label>
        )}
        {!hide.includes("favourite") && (
          <Button
            variant={f.favourite ? "default" : "outline"}
            onClick={() => set("favourite", f.favourite ? "" : "1")}
          >
            {t("Favourites")}
          </Button>
        )}
        {isAdmin && (
          <Button
            variant={f.review ? "default" : "outline"}
            onClick={() => set("review", f.review ? "" : "1")}
          >
            {t("Review")}
          </Button>
        )}
        <Button
          variant="ghost"
          onClick={() => {
            setQ("");
            router.replace(path);
          }}
        >
          {t("Clear filters")}
        </Button>
      </div>
    </div>
  );
}
