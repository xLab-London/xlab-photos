import test from "node:test";
import assert from "node:assert/strict";
import {
  driveSetupConfigured,
  driveEnabledForWorkspace,
  driveBrowserEnabled,
} from "../lib/integrations/drive-config";

const pilot = "11111111-abcd-3333-4444-555555555555";
const other = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const configured: NodeJS.ProcessEnv = {
  NODE_ENV: "test",
  INTEGRATION_ENCRYPTION_KEY: "01".repeat(32),
  GOOGLE_DRIVE_CLIENT_ID: "synthetic-client",
  GOOGLE_DRIVE_CLIENT_SECRET: "synthetic-secret",
  GOOGLE_PICKER_API_KEY: "synthetic-picker",
  GOOGLE_CLOUD_PROJECT_NUMBER: "123",
};

test("provider configuration alone never opens Drive for customers", () => {
  assert.equal(driveSetupConfigured(configured), true);
  assert.equal(driveEnabledForWorkspace(pilot, configured), false);
  assert.equal(driveBrowserEnabled(configured), false);
});

test("a private rehearsal opens only explicit workspace UUIDs", () => {
  const env = {
    ...configured,
    DRIVE_IMPORT_PILOT_WORKSPACE_IDS: ` ${pilot.toUpperCase()} , *, example.com `,
  };
  assert.equal(driveEnabledForWorkspace(pilot, env), true);
  assert.equal(driveEnabledForWorkspace(other, env), false);
  assert.equal(driveEnabledForWorkspace(null, env), false);
  assert.equal(driveBrowserEnabled(env), true);
  assert.equal(
    driveBrowserEnabled({
      ...configured,
      DRIVE_IMPORT_PILOT_WORKSPACE_IDS: "*",
    }),
    false,
  );
});

test("public activation still requires complete protected configuration and an archive", () => {
  const env = { ...configured, DRIVE_IMPORT_READY: "true" };
  assert.equal(driveEnabledForWorkspace(pilot, env), true);
  assert.equal(driveEnabledForWorkspace(other, env), true);
  assert.equal(driveEnabledForWorkspace(null, env), false);
  assert.equal(
    driveEnabledForWorkspace(pilot, { ...env, GOOGLE_DRIVE_CLIENT_SECRET: "" }),
    false,
  );
  assert.equal(
    driveBrowserEnabled({ ...env, INTEGRATION_ENCRYPTION_KEY: "bad" }),
    false,
  );
});
