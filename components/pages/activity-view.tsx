"use client";

import { useLocale } from "@/components/locale-provider";
import { useT } from "@/components/use-t";
import { useMemo, useState } from "react";
import {
  Activity as ActivityIcon,
  CheckCircle2,
  FolderPlus,
  MoveRight,
  DatabaseZap,
  Star,
  Tag,
  TextCursorInput,
  Upload,
  CalendarPlus,
} from "lucide-react";
import type { ActivityAction } from "@/lib/types";
import { useData } from "@/components/data-provider";
import { PageHeader } from "@/components/page-header";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ACTIVITY_ACTION_LABEL } from "@/lib/labels";
import { formatDateTime } from "@/lib/format";

const ALL = "__all__";

const ACTION_ICON: Record<ActivityAction, typeof ActivityIcon> = {
  upload: Upload,
  rename: TextCursorInput,
  move: MoveRight,
  tag_added: Tag,
  tag_removed: Tag,
  collection_created: FolderPlus,
  collection_updated: FolderPlus,
  event_created: CalendarPlus,
  event_updated: CalendarPlus,
  favourite: Star,
  migration_completed: DatabaseZap,
  review_resolved: CheckCircle2,
};

const ACTION_LABEL = ACTIVITY_ACTION_LABEL;

export function ActivityView() {
  const t = useT(),
    locale = useLocale();

  const { activity } = useData();
  const [filter, setFilter] = useState(ALL);

  const present = useMemo(
    () => Array.from(new Set(activity.map((a) => a.action_type))),
    [activity],
  );
  const items = {
    [ALL]: "Tüm işlemler",
    ...Object.fromEntries(present.map((a) => [a, ACTION_LABEL[a]])),
  };

  const filtered = useMemo(
    () =>
      filter === ALL
        ? activity
        : activity.filter((a) => a.action_type === filter),
    [activity, filter],
  );

  return (
    <div>
      <PageHeader
        title={t("Aktivite")}
        description={t("Arşivde gerçekleşen tüm anlamlı işlemler.")}
      >
        <Select
          value={filter}
          onValueChange={(v) => setFilter(v as string)}
          items={items}
        >
          <SelectTrigger size="sm" className="h-9 min-w-[160px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(items).map(([v, l]) => (
              <SelectItem key={v} value={v}>
                {l}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </PageHeader>

      <div className="p-6">
        {filtered.length === 0 ? (
          <p className="py-16 text-center text-sm text-muted-foreground">
            {t("Kayıt bulunamadı.")}
          </p>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
            {filtered.map((a) => {
              const Icon = ACTION_ICON[a.action_type] ?? ActivityIcon;
              return (
                <li key={a.id} className="flex items-start gap-3 px-4 py-3">
                  <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md bg-secondary">
                    <Icon className="size-4 text-muted-foreground" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-pretty">{a.description}</p>
                    <p className="text-xs text-muted-foreground">
                      {ACTION_LABEL[a.action_type]} ·{" "}
                      {formatDateTime(a.created_at, locale)}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
