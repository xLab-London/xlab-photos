"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useData } from "@/components/data-provider";
import { useT } from "@/components/use-t";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { listReviewsPageAction } from "@/lib/actions/data";
import type { ReviewReason } from "@/lib/types";
import type { ReviewCategory } from "@/lib/repositories/reviews";
import { REVIEW_REASON_LABEL } from "@/lib/labels";
export function ReviewView() {
  const { resolveReview, revision } = useData(),
    t = useT();
  const [page, setPage] = useState(1),
    [category, setCategory] = useState<ReviewCategory>("all"),
    [reason, setReason] = useState<ReviewReason | "all">("all"),
    [result, setResult] = useState<Awaited<
      ReturnType<typeof listReviewsPageAction>
    > | null>(null),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setResult(null);
    setError("");
    void listReviewsPageAction(page, category, reason)
      .then((r) => {
        if (active) {
          if (page > 1 && r.items.length === 0) {
            setPage(page - 1);
            return;
          }
          setResult(r);
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [page, category, reason, revision]);
  return (
    <div>
      <PageHeader title={t("Review")} />
      <div className="space-y-4 p-6">
        <select
          aria-label={t("Review")}
          value={category}
          className="rounded border bg-background p-2"
          onChange={(e) => {
            setCategory(e.target.value as ReviewCategory);
            setPage(1);
          }}
        >
          {(["all", "technical", "metadata", "history"] as const).map(
            (c, i) => (
              <option key={c} value={c}>
                {t(
                  [
                    "All",
                    "Technical errors",
                    "Missing information",
                    "Import history",
                  ][i],
                )}
              </option>
            ),
          )}
        </select>
        <label className="ml-3 inline-flex items-center gap-2 text-sm">
          {t("Reason")}
          <select
            aria-label={t("Reason")}
            value={reason}
            className="rounded border bg-background p-2"
            onChange={(e) => {
              setReason(e.target.value as ReviewReason | "all");
              setPage(1);
            }}
          >
            <option value="all">{t("All reasons")}</option>
            {(
              Object.entries(REVIEW_REASON_LABEL) as Array<
                [ReviewReason, string]
              >
            ).map(([key, label]) => (
              <option key={key} value={key}>
                {t(label)}
              </option>
            ))}
          </select>
        </label>
        {error ? (
          <p role="alert">{error}</p>
        ) : !result ? (
          <p role="status">{t("Loading…")}</p>
        ) : (
          <>
            <p>
              {result.total} · {page}/
              {Math.max(1, Math.ceil(result.total / result.pageSize))}
            </p>
            {!result.items.length ? (
              <p>{t("No open reviews")}</p>
            ) : (
              <ul className="divide-y rounded border">
                {result.items.map((r) => (
                  <li
                    key={r.id}
                    className="flex flex-wrap items-center gap-3 p-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-muted-foreground">
                        {t(
                          r.category === "history"
                            ? "Import history"
                            : r.category === "technical"
                              ? "Technical errors"
                              : "Missing information",
                        )}{" "}
                        · {t(REVIEW_REASON_LABEL[r.reason])}
                      </p>
                      <p>{t(r.note)}</p>
                      {!r.targetExists && (
                        <p className="text-xs">
                          {t("The original import record is retained.")}
                        </p>
                      )}
                    </div>
                    {r.targetExists && (
                      <Button
                        variant="outline"
                        nativeButton={false}
                        render={
                          <Link
                            href={
                              r.entity_type === "event"
                                ? `/events/${r.entity_id}`
                                : `/photos?asset=${r.entity_id}`
                            }
                          />
                        }
                      >
                        {t("Open")}
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      onClick={() =>
                        void resolveReview(r.id).catch(() => undefined)
                      }
                    >
                      {t("Resolve")}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex gap-2">
              <Button
                variant="outline"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                {t("Previous")}
              </Button>
              <Button
                variant="outline"
                disabled={page * result.pageSize >= result.total}
                onClick={() => setPage((p) => p + 1)}
              >
                {t("Next")}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
