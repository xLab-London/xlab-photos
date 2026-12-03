import "server-only";
import { OAuth2Client, type Credentials } from "google-auth-library";
import { createDataClient } from "@/lib/db/data";
import { withTenant } from "@/lib/db/pool";
import { appUrl } from "@/lib/platform/config";
import { encryptIntegration, decryptIntegration } from "./crypto";
export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";
export function driveConfigured() {
  return (
    process.env.DRIVE_IMPORT_READY === "true" &&
    /^[0-9a-f]{64}$/i.test(process.env.INTEGRATION_ENCRYPTION_KEY ?? "") &&
    [
      "GOOGLE_DRIVE_CLIENT_ID",
      "GOOGLE_DRIVE_CLIENT_SECRET",
      "GOOGLE_PICKER_API_KEY",
      "GOOGLE_CLOUD_PROJECT_NUMBER",
      "INTEGRATION_ENCRYPTION_KEY",
    ].every((k) => Boolean(process.env[k]))
  );
}
export function driveOAuth() {
  if (!driveConfigured()) throw new Error("Drive import is not configured");
  return new OAuth2Client(
    process.env.GOOGLE_DRIVE_CLIENT_ID,
    process.env.GOOGLE_DRIVE_CLIENT_SECRET,
    appUrl() + "/api/integrations/drive/callback",
  );
}
export async function storeDriveTokens(credentials: Credentials) {
  const db = await createDataClient();
  await withTenant(db.context, async (c) => {
    const old = await c.query(
      "SELECT encrypted_tokens FROM drive_connections WHERE user_id=$1 FOR UPDATE",
      [db.context.userId],
    );
    const previous = old.rows[0]
      ? decryptIntegration<Credentials>(old.rows[0].encrypted_tokens)
      : {};
    const merged = {
      ...previous,
      ...credentials,
      refresh_token: credentials.refresh_token ?? previous.refresh_token,
    };
    if (!merged.refresh_token)
      throw new Error("Reconnect Drive and grant access");
    await c.query(
      "INSERT INTO drive_connections(workspace_id,user_id,encrypted_tokens) VALUES($1,$2,$3) ON CONFLICT(workspace_id,user_id) DO UPDATE SET encrypted_tokens=EXCLUDED.encrypted_tokens,updated_at=now()",
      [db.context.workspaceId, db.context.userId, encryptIntegration(merged)],
    );
  });
}
export async function getDriveToken() {
  const db = await createDataClient(),
    r = await withTenant(db.context, (c) =>
      c.query(
        "SELECT encrypted_tokens FROM drive_connections WHERE user_id=$1",
        [db.context.userId],
      ),
    );
  if (!r.rows[0]) throw new Error("Connect your Drive account first");
  const oauth = driveOAuth(),
    credentials = decryptIntegration<Credentials>(r.rows[0].encrypted_tokens);
  oauth.setCredentials(credentials);
  const token = await oauth.getAccessToken();
  if (!token.token) throw new Error("Reconnect Drive");
  if (oauth.credentials.access_token !== credentials.access_token)
    await storeDriveTokens(oauth.credentials);
  return token.token;
}
export async function disconnectDrive() {
  const db = await createDataClient(),
    r = await withTenant(db.context, (c) =>
      c.query(
        "DELETE FROM drive_connections WHERE user_id=$1 RETURNING encrypted_tokens",
        [db.context.userId],
      ),
    );
  // Disconnect only this workspace connection. Revoking the whole Google grant
  // could also revoke other workspaces using the same Google account/client.
  // Queued work fails without credentials; already imported originals are independent.
}
export async function driveMetadata(id: string, token: string) {
  if (!/^[A-Za-z0-9_-]+$/.test(id)) throw new Error("Invalid Drive file");
  const url = new URL(
    "https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(id),
  );
  url.searchParams.set(
    "fields",
    "id,name,mimeType,size,version,md5Checksum,capabilities(canDownload)",
  );
  url.searchParams.set("supportsAllDrives", "true");
  const r = await fetch(url, {
    headers: { Authorization: "Bearer " + token },
    cache: "no-store",
  });
  if (!r.ok)
    throw new Error("Drive file unavailable. Select it again in the picker.");
  const v = (await r.json()) as {
    id: string;
    name: string;
    mimeType: string;
    size?: string;
    version?: string;
    md5Checksum?: string;
    capabilities?: { canDownload?: boolean };
  };
  if (v.capabilities?.canDownload === false)
    throw new Error("This Drive file cannot be downloaded");
  return v;
}
