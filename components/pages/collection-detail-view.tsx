"use client";

import { useT } from "@/components/use-t";
import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, Pencil } from "lucide-react";
import { useData } from "@/components/data-provider";
import { Gallery } from "@/components/gallery/gallery";
import { CollectionDialog } from "@/components/collections/collection-dialog";
import { Button } from "@/components/ui/button";
import { formatCount } from "@/lib/format";
import { useAssetPage } from "@/components/gallery/use-asset-page";

export function CollectionDetailView({
  collectionId,
}: {
  collectionId: string;
}) {
  const t = useT();

  const { getCollection } = useData();
  const collection = getCollection(collectionId);
  const [editOpen, setEditOpen] = useState(false);
  const { assets, total, loading, hasMore, loadMore } = useAssetPage({
    collectionId,
  });

  if (!collection) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 px-6 py-24 text-center">
        <p className="text-sm font-medium">{t("Albüm bulunamadı")}</p>
        <Button
          variant="outline"
          size="sm"
          nativeButton={false}
          render={<Link href="/collections" />}
        >
          {t("Albümlere dön")}
        </Button>
      </div>
    );
  }

  return (
    <div>
      <div className="border-b border-border px-6 py-5">
        <Link
          href="/collections"
          className="mb-3 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" /> {t("Albümler")}
        </Link>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold tracking-tight">
              {collection.name}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {collection.description ? `${collection.description} · ` : ""}
              {formatCount(total || collection.asset_ids.length)} {t("öğe")}
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
            <Pencil className="size-4" /> {t("Düzenle")}
          </Button>
        </div>
      </div>

      <Gallery
        assets={assets}
        totalCount={total}
        loading={loading && assets.length === 0}
        loadingMore={loading && assets.length > 0}
        onLoadMore={hasMore ? loadMore : undefined}
        emptyState={
          <>
            <p className="text-sm font-medium">{t("Bu albüm boş")}</p>
            <p className="text-sm text-muted-foreground">
              {t("Galeriden öğe seçip albüme ekleyin.")}
            </p>
          </>
        }
      />

      <CollectionDialog
        collection={collection}
        open={editOpen}
        onOpenChange={setEditOpen}
      />
    </div>
  );
}
