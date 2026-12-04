"use client";

import { useT } from "@/components/use-t";
import Link from "next/link";
import { FolderOpen, Plus } from "lucide-react";
import { useData } from "@/components/data-provider";
import { PageHeader } from "@/components/page-header";
import { CollectionDialog } from "@/components/collections/collection-dialog";
import { Button } from "@/components/ui/button";
import { formatCount } from "@/lib/format";
import { useAuth } from "@/components/auth/auth-provider";

export function CollectionsView() {
  const t = useT();

  const { collections } = useData();
  const { isAdmin } = useAuth();

  return (
    <div>
      <PageHeader
        title={t("Albümler")}
        description={t("Fotoğraf ve videolarınızı albümlerle düzenleyin.")}
      >
        {isAdmin && (
          <CollectionDialog
            trigger={
              <Button size="sm">
                <Plus className="size-4" /> {t("Yeni Albüm")}
              </Button>
            }
          />
        )}
      </PageHeader>

      {collections.length === 0 ? (
        <div className="flex flex-col items-center gap-3 px-6 py-24 text-center">
          <div className="flex size-12 items-center justify-center rounded-full bg-muted">
            <FolderOpen className="size-6 text-muted-foreground" />
          </div>
          <p className="text-sm font-medium">
            {t(isAdmin ? "No albums yet" : "No albums assigned to you")}
          </p>
          {!isAdmin && (
            <p className="max-w-sm text-xs text-muted-foreground">
              {t("Bir yöneticinin albüm erişimi vermesini bekleyin.")}
            </p>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 p-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {collections.map((c) => (
            <Link
              key={c.id}
              href={`/collections/${c.id}`}
              className="group flex flex-col overflow-hidden rounded-lg border border-border bg-card transition-all hover:border-foreground/20 hover:shadow-sm"
            >
              <div className="relative aspect-[16/10] w-full bg-muted">
                {c.cover_asset_id ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={`/api/media/${c.cover_asset_id}/preview`}
                    alt=""
                    className="size-full object-cover"
                    loading="lazy"
                  />
                ) : (
                  <div className="flex size-full items-center justify-center">
                    <FolderOpen className="size-6 text-muted-foreground" />
                  </div>
                )}
                <span className="absolute bottom-2 right-2 rounded-full bg-black/70 px-2 py-0.5 text-[11px] font-medium text-white">
                  {formatCount(c.asset_ids.length)} {t("öğe")}
                </span>
              </div>
              <div className="flex flex-col gap-1 p-3">
                <p className="truncate text-sm font-semibold">{c.name}</p>
                {c.description && (
                  <p className="line-clamp-2 text-xs text-muted-foreground text-pretty">
                    {c.description}
                  </p>
                )}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
