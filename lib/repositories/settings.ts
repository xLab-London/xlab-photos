import "server-only";

import { createDataClient } from "@/lib/db/data";
import { requireWorkspaceId } from "@/lib/workspace";
import { DEFAULT_NAMING_RULES } from "@/lib/naming";
import type { NamingRules } from "@/lib/types";
import { parseNamingRules } from "@/lib/repositories/mappers";

export async function getNamingRules(): Promise<NamingRules> {
  const db = await createDataClient();
  const { data, error } = await db
    .from("app_settings")
    .select("value")
    .eq("key", "naming_rules")
    .maybeSingle();
  if (error) throw error;
  if (!data) return DEFAULT_NAMING_RULES;
  return parseNamingRules(data.value);
}

export async function setNamingRules(rules: NamingRules): Promise<NamingRules> {
  const db = await createDataClient();
  const workspaceId = await requireWorkspaceId();
  const { error } = await db.from("app_settings").upsert(
    {
      workspace_id: workspaceId,
      key: "naming_rules",
      value: rules,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "workspace_id,key" },
  );
  if (error) throw error;
  return rules;
}

export async function getArchivePreferences() {
  const { parseArchivePreferences } = await import("@/lib/archive/preferences");
  const db = await createDataClient();
  const { data, error } = await db
    .from("app_settings")
    .select("value")
    .eq("key", "archive_preferences")
    .maybeSingle();
  if (error) throw error;
  return parseArchivePreferences(data?.value);
}
export async function setArchivePreferences(input: unknown) {
  const { parseArchivePreferences } = await import("@/lib/archive/preferences");
  const value = parseArchivePreferences(input);
  const db = await createDataClient();
  const { error } = await db
    .from("app_settings")
    .upsert(
      {
        workspace_id: await requireWorkspaceId(),
        key: "archive_preferences",
        value,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "workspace_id,key" },
    );
  if (error) throw error;
  return value;
}
