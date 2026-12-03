"use client";
import Script from "next/script";
import Link from "next/link";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { useT } from "@/components/use-t";
import { useData } from "@/components/data-provider";
import {
  driveStatusAction,
  drivePickerAction,
  disconnectDriveAction,
  importDriveFilesAction,
  listDriveImportsAction,
} from "@/lib/actions/drive";
import { toast } from "sonner";
export function ImportView() {
  const t = useT(),
    { collections } = useData(),
    [status, setStatus] = useState<{
      configured: boolean;
      connected: boolean;
    } | null>(null),
    [items, setItems] = useState<
      Awaited<ReturnType<typeof listDriveImportsAction>>
    >([]),
    [album, setAlbum] = useState(""),
    [ready, setReady] = useState(false),
    [pending, setPending] = useState(false),
    [error, setError] = useState("");
  const reload = async () => {
    const [s, i] = await Promise.all([
      driveStatusAction(),
      listDriveImportsAction(),
    ]);
    setStatus(s);
    setItems(i);
  };
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("error"))
      setError(t("Drive connection was cancelled or could not be completed."));
    void reload().catch((e) => setError(e.message));
  }, []);
  const active = items.some(
    (i) => i.status === "queued" || i.status === "processing",
  );
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => void reload().catch(() => undefined), 5000);
    return () => clearInterval(timer);
  }, [active]);
  const choose = async () => {
    setPending(true);
    try {
      const config = await drivePickerAction(),
        w = window as any;
      const view = new w.google.picker.DocsView()
        .setIncludeFolders(false)
        .setSelectFolderEnabled(false)
        .setMimeTypes(
          "image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif,video/mp4,video/quicktime",
        );
      const picker = new w.google.picker.PickerBuilder()
        .addView(view)
        .setOAuthToken(config.token)
        .setDeveloperKey(config.apiKey)
        .setAppId(config.appId)
        .setOrigin(location.origin)
        .enableFeature(w.google.picker.Feature.MULTISELECT_ENABLED)
        .setCallback(async (data: any) => {
          if (data.action === w.google.picker.Action.PICKED) {
            setPending(true);
            try {
              const result = await importDriveFilesAction(
                data.docs.map((d: any) => d.id),
                album || null,
              );
              for (const r of result)
                if (r.error) toast.error(`${r.name}: ${r.error}`);
              await reload();
            } catch (e) {
              toast.error(e instanceof Error ? e.message : "Import failed");
            } finally {
              setPending(false);
            }
          }
        })
        .build();
      picker.setVisible(true);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Drive unavailable");
    } finally {
      setPending(false);
    }
  };
  return (
    <div>
      <PageHeader
        title={t("Import")}
        description={t("Choose a source only when you need it.")}
      />
      <div className="mx-auto max-w-3xl space-y-6 p-6">
        {error && <p role="alert">{error}</p>}
        <section className="space-y-4 rounded-lg border p-5">
          <h2 className="font-semibold">{t("Google Drive")}</h2>
          <p className="text-sm text-muted-foreground">
            {t(
              "Selected photos and videos are copied into your archive. Source files stay unchanged.",
            )}
          </p>
          {!status ? (
            <p>{t("Loading…")}</p>
          ) : !status.configured ? (
            <p>{t("Drive import is not configured on this installation.")}</p>
          ) : !status.connected ? (
            <Button
              disabled={pending}
              onClick={async () => {
                setPending(true);
                try {
                  const response = await fetch(
                    "/api/integrations/drive/connect",
                    { method: "POST" },
                  );
                  const value = await response.json();
                  if (!response.ok)
                    throw new Error(value.error ?? "Connection unavailable");
                  const url = new URL(value.url);
                  if (url.origin !== "https://accounts.google.com")
                    throw new Error("Invalid connection destination");
                  window.location.assign(url.toString());
                } catch (e) {
                  toast.error(
                    e instanceof Error ? e.message : "Connection unavailable",
                  );
                  setPending(false);
                }
              }}
            >
              {t("Connect Google Drive")}
            </Button>
          ) : (
            <>
              <Script
                src="https://apis.google.com/js/api.js"
                onReady={() => {
                  (window as any).gapi.load("picker", () => setReady(true));
                }}
                onError={() => setError("Google Picker could not be loaded")}
              />
              <label className="flex flex-col gap-1 text-sm">
                {t("Albums")}
                <select
                  value={album}
                  onChange={(e) => setAlbum(e.target.value)}
                  className="rounded border bg-background p-2"
                >
                  <option value="">{t("No album")}</option>
                  {collections.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={!ready || pending}
                  onClick={() => void choose()}
                >
                  {t("Choose files from Drive")}
                </Button>
                <Button
                  variant="outline"
                  disabled={pending}
                  onClick={async () => {
                    try {
                      await disconnectDriveAction();
                      await reload();
                    } catch (e) {
                      toast.error(e instanceof Error ? e.message : t("Failed"));
                    }
                  }}
                >
                  {t("Disconnect")}
                </Button>
              </div>
            </>
          )}
        </section>
        {items.length > 0 && (
          <section className="space-y-3">
            <h2>{t("Import history")}</h2>
            <ul className="divide-y rounded border">
              {items.map((i) => (
                <li key={i.id} className="p-3">
                  <p>{i.source_name}</p>
                  <p className="text-xs text-muted-foreground">
                    {t(
                      i.status === "completed"
                        ? "Completed"
                        : i.status === "failed"
                          ? "Failed"
                          : i.status === "processing"
                            ? "Uploading"
                            : "Waiting",
                    )}
                  </p>
                  {i.error && (
                    <p role="alert" className="text-xs text-destructive">
                      {i.error}
                    </p>
                  )}
                  {i.status === "failed" && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={pending}
                      onClick={async () => {
                        setPending(true);
                        try {
                          const r = await importDriveFilesAction(
                            [i.source_file_id],
                            album || null,
                          );
                          for (const row of r)
                            if (row.error) toast.error(row.error);
                          await reload();
                        } catch (e) {
                          toast.error(
                            e instanceof Error ? e.message : "Failed",
                          );
                        } finally {
                          setPending(false);
                        }
                      }}
                    >
                      {t("Retry")}
                    </Button>
                  )}
                  {i.status === "completed" && i.asset_id && (
                    <Link
                      href={`/photos?asset=${i.asset_id}`}
                      className="text-xs underline"
                    >
                      {t("Open")}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
