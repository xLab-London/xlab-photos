"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useData } from "@/components/data-provider";
import { useAuth } from "@/components/auth/auth-provider";
import { useT } from "@/components/use-t";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { MediaThumbnail } from "@/components/media-thumbnail";
import {
  getDashboardStatsAction,
  listAssetsPageAction,
} from "@/lib/actions/data";
import type { Asset } from "@/lib/types";
import type { DashboardStats } from "@/lib/catalog-types";
export function DashboardView() {
  const { collections, jobs, preferences, revision, reviewCount } = useData(),
    { isAdmin } = useAuth(),
    t = useT();
  const [stats, setStats] = useState<DashboardStats | null>(null),
    [recent, setRecent] = useState<Asset[]>([]),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    Promise.all([
      getDashboardStatsAction(),
      listAssetsPageAction({ pageSize: 12 }),
    ])
      .then(([s, p]) => {
        if (active) {
          setStats(s);
          setRecent(p.assets);
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [revision]);
  const current = jobs.filter(
    (j) =>
      j.type !== "migration_import" &&
      (j.status === "processing" || j.status === "queued"),
  );
  return (
    <div>
      <PageHeader title={t("Home")}>
        {isAdmin && (
          <Button nativeButton={false} render={<Link href="/upload" />}>
            {t("Upload")}
          </Button>
        )}
      </PageHeader>
      <div className="space-y-6 p-6">
        {error && <p role="alert">{error}</p>}
        {!stats ? (
          <p role="status">{t("Loading…")}</p>
        ) : (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {[
              [t("Photos"), stats.photos, "/photos"],
              [t("Videos"), stats.videos, "/photos?type=video"],
              [t("Albums"), collections.length, "/collections"],
              ...(isAdmin ? [[t("Review"), reviewCount, "/review"]] : []),
              ...(preferences.eventsEnabled
                ? [[t("Events"), stats.events, "/events"]]
                : []),
            ].map(([label, value, url]) => (
              <Link
                key={String(label)}
                href={String(url)}
                className="rounded-lg border bg-card p-4"
              >
                <p className="text-2xl font-semibold">{value}</p>
                <p className="text-sm text-muted-foreground">{label}</p>
              </Link>
            ))}
          </div>
        )}
        <section className="space-y-3">
          <h2 className="font-semibold">{t("Recent files")}</h2>
          {stats && recent.length === 0 ? (
            <div className="rounded-lg border p-8 text-center">
              <p>{t("No files yet")}</p>
              <p className="mt-2 text-sm text-muted-foreground">
                {t(
                  isAdmin
                    ? "Upload your first photos or videos to get started."
                    : "Ask a workspace administrator for album access.",
                )}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
              {recent.map((a) => (
                <Link
                  key={a.id}
                  href={`/photos?asset=${a.id}`}
                  className="overflow-hidden rounded-lg border"
                >
                  <MediaThumbnail
                    asset={a}
                    className="aspect-square w-full"
                    sizes="200px"
                  />
                  <p className="truncate p-2 text-xs">{a.display_filename}</p>
                </Link>
              ))}
            </div>
          )}
        </section>
        <section className="space-y-3">
          <h2 className="font-semibold">{t("Albums")}</h2>
          <div className="flex flex-wrap gap-2">
            {collections.slice(0, 8).map((c) => (
              <Link
                key={c.id}
                href={`/collections/${c.id}`}
                className="rounded border px-4 py-2"
              >
                {c.name}
              </Link>
            ))}
          </div>
        </section>
        {isAdmin && current.length > 0 && (
          <section>
            <h2 className="font-semibold">{t("Current jobs")}</h2>
            {current.map((j) => (
              <p key={j.id}>
                {j.progress_current}/{j.progress_total}
              </p>
            ))}
          </section>
        )}
      </div>
    </div>
  );
}
