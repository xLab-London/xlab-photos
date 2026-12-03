"use client";

import { useT } from "@/components/use-t";
import { useEffect, useState } from "react";
import { ImageOff, Play } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Asset } from "@/lib/types";

/**
 * Resolves previews through /api/media/[id]/preview which issues a short-lived
 * signed URL (with image transform when available). Never assumes permanent URLs.
 */
function resolveThumbnail(asset: Asset): string | null {
  if (asset.thumbnail_url) return asset.thumbnail_url;
  if (asset.status !== "ready") return null;
  return `/api/media/${asset.id}/preview`;
}

interface MediaThumbnailProps {
  asset: Asset;
  className?: string;
  sizes?: string;
}

export function MediaThumbnail({
  asset,
  className,
  sizes,
}: MediaThumbnailProps) {
  const t = useT();
  const src = resolveThumbnail(asset);
  const [loaded, setLoaded] = useState(false);
  const [errored, setErrored] = useState(false);

  useEffect(() => {
    setLoaded(false);
    setErrored(false);
  }, [src]);

  return (
    <div className={cn("relative overflow-hidden bg-muted", className)}>
      {!loaded && !errored && (
        <div className="absolute inset-0 animate-pulse bg-muted" />
      )}
      {src && !errored ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={asset.display_filename}
          loading="lazy"
          sizes={sizes}
          ref={(node) => {
            if (node?.complete && node.naturalWidth > 0) setLoaded(true);
          }}
          onLoad={() => setLoaded(true)}
          onError={() => setErrored(true)}
          className={cn(
            "size-full object-cover transition-opacity duration-300",
            loaded ? "opacity-100" : "opacity-0",
          )}
        />
      ) : (
        <div className="flex size-full flex-col items-center justify-center gap-1 text-muted-foreground">
          <ImageOff className="size-5" />
          <span className="text-[10px]">{t("No preview")}</span>
        </div>
      )}
      {asset.media_type === "video" && (
        <span className="absolute bottom-2 left-2 flex items-center gap-1 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-medium text-white">
          <Play className="size-3 fill-white" />
          Video
        </span>
      )}
    </div>
  );
}
