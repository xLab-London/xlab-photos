import test, { after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { OAuth2Client, type Credentials } from "google-auth-library";
import { getPool, runWithDatabaseContext } from "../../lib/db/pool";
import { storeDriveTokens, getDriveToken, disconnectDrive } from "../../lib/integrations/drive";
import { decryptIntegration } from "../../lib/integrations/crypto";

const target = new URL(process.env.TEST_DATABASE_URL ?? "");
if (!["localhost", "127.0.0.1"].includes(target.hostname) || !target.pathname.endsWith("_test"))
  throw new Error("Drive refresh checks require an isolated local test database");
const admin = new pg.Pool({ connectionString: target.toString() });
after(async () => { await admin.end(); await getPool().end(); });

test("token refresh cannot resurrect a disconnected connection or overwrite a newer authorization", async () => {
  const edition = (await admin.query("SELECT edition FROM private.installation WHERE id=1")).rows[0].edition;
  let workspace = edition === "community" ? (await admin.query("SELECT id FROM workspaces LIMIT 1")).rows[0]?.id : null;
  if (!workspace) {
    workspace = randomUUID();
    await admin.query("INSERT INTO workspaces(id,name,slug,plan) VALUES($1,'Refresh test',$2,$3)", [workspace, `refresh-${workspace}`, edition === "cloud" ? "internal" : "community"]);
  }
  const user = randomUUID();
  await admin.query("SELECT private.provision_identity($1,$2,'Refresh fixture',NULL)", [user, `${user}@example.test`]);
  await admin.query("INSERT INTO workspace_memberships(workspace_id,user_id,role) VALUES($1,$2,'owner')", [workspace, user]);
  const values = {
    DRIVE_IMPORT_READY: "false", DRIVE_IMPORT_PILOT_WORKSPACE_IDS: workspace,
    INTEGRATION_ENCRYPTION_KEY: "ad".repeat(32), GOOGLE_DRIVE_CLIENT_ID: "synthetic-client",
    GOOGLE_DRIVE_CLIENT_SECRET: "synthetic-secret", GOOGLE_PICKER_API_KEY: "synthetic-picker", GOOGLE_CLOUD_PROJECT_NUMBER: "123",
  };
  const before = new Map(Object.keys(values).map(k => [k, process.env[k]]));
  const original = OAuth2Client.prototype.getAccessToken;
  Object.assign(process.env, values);
  const stored = async () => {
    const row = (await admin.query("SELECT encrypted_tokens FROM drive_connections WHERE workspace_id=$1 AND user_id=$2", [workspace, user])).rows[0];
    return row ? decryptIntegration<Credentials>(row.encrypted_tokens) : null;
  };
  const expired = { access_token: "synthetic-expired", refresh_token: "synthetic-refresh", expiry_date: 1 };
  const refreshed = () => ({ access_token: "synthetic-renewed", expiry_date: Date.now() + 3600000 });
  try {
    await runWithDatabaseContext({ workspaceId: workspace, userId: user }, async () => {
      await storeDriveTokens(expired);
      OAuth2Client.prototype.getAccessToken = (async function(this: OAuth2Client) {
        this.credentials = refreshed(); return { token: this.credentials.access_token };
      }) as typeof original;
      assert.equal(await getDriveToken(), "synthetic-renewed");
      assert.equal((await stored())?.refresh_token, "synthetic-refresh");

      await storeDriveTokens(expired);
      OAuth2Client.prototype.getAccessToken = (async function(this: OAuth2Client) {
        await disconnectDrive(); this.credentials = refreshed(); return { token: this.credentials.access_token };
      }) as typeof original;
      await assert.rejects(getDriveToken(), /connection changed/);
      assert.equal(await stored(), null, "an in-flight refresh must not recreate credentials");

      await storeDriveTokens(expired);
      OAuth2Client.prototype.getAccessToken = (async function(this: OAuth2Client) {
        await storeDriveTokens({ access_token: "synthetic-new-authorization", refresh_token: "synthetic-new-refresh", expiry_date: Date.now() + 3600000 });
        this.credentials = refreshed(); return { token: this.credentials.access_token };
      }) as typeof original;
      await assert.rejects(getDriveToken(), /connection changed/);
      assert.equal((await stored())?.access_token, "synthetic-new-authorization");
      assert.equal((await stored())?.refresh_token, "synthetic-new-refresh");
      await disconnectDrive();
    });
  } finally {
    OAuth2Client.prototype.getAccessToken = original;
    for (const [k, v] of before) v === undefined ? delete process.env[k] : process.env[k] = v;
  }
});
