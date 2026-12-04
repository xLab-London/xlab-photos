/** Operator rollout settings never grant archive or Drive permissions. */
export function driveSetupConfigured(env: NodeJS.ProcessEnv = process.env) {
  return (
    /^[0-9a-f]{64}$/i.test(env.INTEGRATION_ENCRYPTION_KEY ?? "") &&
    [
      "GOOGLE_DRIVE_CLIENT_ID",
      "GOOGLE_DRIVE_CLIENT_SECRET",
      "GOOGLE_PICKER_API_KEY",
      "GOOGLE_CLOUD_PROJECT_NUMBER",
    ].every((key) => Boolean(env[key]?.trim()))
  );
}

function pilotWorkspaces(env: NodeJS.ProcessEnv) {
  return (env.DRIVE_IMPORT_PILOT_WORKSPACE_IDS ?? "")
    .split(",")
    .map((id) => id.trim().toLowerCase())
    .filter((id) => /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id));
}

export function driveEnabledForWorkspace(
  workspaceId: string | null,
  env: NodeJS.ProcessEnv = process.env,
) {
  return Boolean(
    workspaceId &&
    driveSetupConfigured(env) &&
    (env.DRIVE_IMPORT_READY === "true" ||
      pilotWorkspaces(env).includes(workspaceId.toLowerCase())),
  );
}

/** CSP must allow Picker during a private rehearsal as well as after release. */
export function driveBrowserEnabled(env: NodeJS.ProcessEnv = process.env) {
  return (
    driveSetupConfigured(env) &&
    (env.DRIVE_IMPORT_READY === "true" || pilotWorkspaces(env).length > 0)
  );
}

export function assertDriveEnabled(workspaceId: string | null) {
  if (!driveEnabledForWorkspace(workspaceId))
    throw new Error("Drive import is not available in this workspace");
}
