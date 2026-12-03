"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useData } from "@/components/data-provider";
import { useAuth } from "@/components/auth/auth-provider";
import { useT } from "@/components/use-t";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FieldDefinitions } from "@/components/settings/field-definitions";
import {
  getArchiveSummaryAction,
  saveArchiveSettingsAction,
  getCatalogAction,
} from "@/lib/actions/data";
import type { StorageStatus } from "@/lib/storage/status";
import { formatBytes } from "@/lib/format";
import { toast } from "sonner";
export function SettingsView({
  _storageStatus,
  ...props
}: {
  storageStatus?: StorageStatus;
  _storageStatus?: StorageStatus;
}) {
  const { preferences, namingRules, refreshCatalog } = useData(),
    { edition, profile } = useAuth(),
    t = useT();
  const [p, setP] = useState(preferences),
    [template, setTemplate] = useState(namingRules.template),
    [summary, setSummary] = useState<Awaited<
      ReturnType<typeof getArchiveSummaryAction>
    > | null>(null),
    [name, setName] = useState(""),
    [saving, setSaving] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    getArchiveSummaryAction()
      .then((s) => {
        setSummary(s);
        setName(s.name);
      })
      .catch((e) => setError(e.message));
  }, []);
  const capacity = (bytes: number) =>
    bytes >= 1e12
      ? `${(bytes / 1e12).toLocaleString(p.locale, { maximumFractionDigits: 2 })} TB`
      : `${(bytes / 1e9).toLocaleString(p.locale, { maximumFractionDigits: 2 })} GB`;
  const save = async () => {
    setSaving(true);
    try {
      await saveArchiveSettingsAction({
        name,
        preferences: p,
        namingRules: { ...namingRules, template },
      });
      refreshCatalog(await getCatalogAction());
      toast.success(t("Saved"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("Failed"));
    } finally {
      setSaving(false);
    }
  };
  return (
    <div>
      <PageHeader title={t("Settings")} />
      <div className="mx-auto max-w-3xl space-y-6 p-6">
        <section className="space-y-3 rounded-lg border p-4">
          <h2 className="font-semibold">{t("Archive")}</h2>
          <p className="text-sm">{profile.email}</p>
          <label className="flex flex-col gap-1 text-sm">
            {t("Workspace name")}
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {t("Language")}
            <select
              value={p.locale}
              onChange={(e) =>
                setP({ ...p, locale: e.target.value as "tr" | "en" })
              }
              className="rounded border bg-background p-2"
            >
              <option value="en">{t("English")}</option>
              <option value="tr">{t("Türkçe")}</option>
            </select>
          </label>
        </section>
        <section className="space-y-3 rounded-lg border p-4">
          <h2 className="font-semibold">{t("Optional features")}</h2>
          <label className="flex gap-2">
            <input
              type="checkbox"
              checked={p.eventsEnabled}
              onChange={(e) => setP({ ...p, eventsEnabled: e.target.checked })}
            />
            {t("Optional events")}
          </label>
          {p.eventsEnabled &&
            (["company", "instructor"] as const).map((key, i) => (
              <label key={key} className="flex gap-2">
                <input
                  type="checkbox"
                  checked={p.visibleEventFields.includes(key)}
                  onChange={(e) =>
                    setP({
                      ...p,
                      visibleEventFields: e.target.checked
                        ? [...new Set([...p.visibleEventFields, key])]
                        : p.visibleEventFields.filter((k) => k !== key),
                    })
                  }
                />
                {t(i ? "Instructor" : "Company")}
              </label>
            ))}
          <Link href="/import" className="inline-block underline">
            {t("Import")}
          </Link>
        </section>
        <section className="space-y-3 rounded-lg border p-4">
          <h2 className="font-semibold">{t("Naming")}</h2>
          <select
            className="w-full rounded border bg-background p-2"
            value={p.namingMode}
            onChange={(e) =>
              setP({
                ...p,
                namingMode: e.target.value as "original" | "template",
              })
            }
          >
            <option value="original">{t("Preserve original names")}</option>
            <option value="template">{t("Use naming template")}</option>
          </select>
          {p.namingMode === "template" && (
            <Input
              aria-label={t("Use naming template")}
              value={template}
              onChange={(e) => setTemplate(e.target.value)}
            />
          )}
        </section>
        <Button
          disabled={saving || !summary || !name.trim()}
          onClick={() => void save()}
        >
          {t("Save")}
        </Button>
        <section className="space-y-3 rounded-lg border p-4">
          <h2 className="font-semibold">{t("Custom fields")}</h2>
          <FieldDefinitions />
        </section>
        {edition === "cloud" && (
          <section className="space-y-2 rounded-lg border p-4">
            {error && <p role="alert">{error}</p>}
            {summary ? (
              <>
                <p>
                  {t("Storage used")}: {capacity(summary.bytes)}
                  {summary.plan !== "internal" &&
                  summary.max_storage_bytes != null
                    ? ` / ${capacity(summary.max_storage_bytes)}`
                    : ""}
                </p>
                {summary.plan !== "internal" &&
                  summary.max_storage_bytes != null && (
                    <p>
                      {t("Remaining storage")}:{" "}
                      {capacity(
                        Math.max(0, summary.max_storage_bytes - summary.bytes),
                      )}
                    </p>
                  )}
                <p>
                  {t("Members")}: {summary.members}
                  {summary.plan !== "internal" && summary.max_members != null
                    ? ` / ${summary.max_members}`
                    : ""}
                </p>
                {summary.plan !== "internal" && summary.max_members != null && (
                  <p>
                    {t("Available seats")}:{" "}
                    {Math.max(0, summary.max_members - summary.members)}
                  </p>
                )}
                {summary.plan === "internal" && (
                  <p>
                    {t("Internal workspace")} · {t("No commercial quota")}
                  </p>
                )}
                <Link href="/users" className="underline">
                  {t("Users")}
                </Link>
              </>
            ) : (
              <p>{t("Loading…")}</p>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
