export interface ArchivePreferences {
  version: 1;
  eventsEnabled: boolean;
  namingMode: "original" | "template";
  locale: "en" | "tr";
  visibleEventFields: Array<"company" | "instructor">;
}
export const DEFAULT_ARCHIVE_PREFERENCES: ArchivePreferences = {
  version: 1,
  eventsEnabled: false,
  namingMode: "original",
  locale: "en",
  visibleEventFields: [],
};
export function parseArchivePreferences(raw: unknown): ArchivePreferences {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    return { ...DEFAULT_ARCHIVE_PREFERENCES };
  const v = raw as Record<string, unknown>;
  return {
    version: 1,
    eventsEnabled: v.eventsEnabled === true,
    namingMode: v.namingMode === "template" ? "template" : "original",
    locale: v.locale === "tr" ? "tr" : "en",
    visibleEventFields: Array.isArray(v.visibleEventFields)
      ? v.visibleEventFields.filter(
          (k): k is "company" | "instructor" =>
            k === "company" || k === "instructor",
        )
      : [],
  };
}
