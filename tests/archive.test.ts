import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { executeAction } from "../lib/action-result";
import {
  parseArchivePreferences,
  DEFAULT_ARCHIVE_PREFERENCES,
} from "../lib/archive/preferences";
import { zip64, zipEntryName } from "../lib/archive/zip";
import {
  encryptIntegration,
  decryptIntegration,
} from "../lib/integrations/crypto";
import { parseFieldValue, fieldValueIsPresent } from "../lib/fields/validation";

test("void and false payloads are successful; rejected actions carry a failure", async () => {
  assert.deepEqual(await executeAction(async () => undefined), {
    ok: true,
    data: undefined,
  });
  assert.deepEqual(await executeAction(async () => false), {
    ok: true,
    data: false,
  });
  assert.deepEqual(
    await executeAction(async () => {
      throw new Error("Denied");
    }),
    { ok: false, error: "Denied" },
  );
});
test("a fresh archive is generic; explicit legacy customization survives normalization", () => {
  assert.deepEqual(parseArchivePreferences(null), DEFAULT_ARCHIVE_PREFERENCES);
  assert.deepEqual(
    parseArchivePreferences({
      version: 1,
      eventsEnabled: true,
      namingMode: "template",
      locale: "tr",
      visibleEventFields: ["company", "instructor", "admin"],
    }),
    {
      version: 1,
      eventsEnabled: true,
      namingMode: "template",
      locale: "tr",
      visibleEventFields: ["company", "instructor"],
    },
  );
});
test("typed field round trips include false, zero and multiple option values", () => {
  assert.equal(fieldValueIsPresent(parseFieldValue("boolean", false)), true);
  assert.equal(fieldValueIsPresent(parseFieldValue("number", 0)), true);
  assert.deepEqual(
    parseFieldValue("multi_select", '["red","blue"]', [
      { value: "red", label: "Red" },
      { value: "blue", label: "Blue" },
    ]).optionValues,
    ["red", "blue"],
  );
  assert.throws(() => parseFieldValue("date", "2026-02-31"));
});
test("integration credentials are authenticated ciphertext; corruption and a wrong key fail closed", () => {
  const key = process.env.INTEGRATION_ENCRYPTION_KEY;
  process.env.INTEGRATION_ENCRYPTION_KEY = "01".repeat(32);
  try {
    const encrypted = encryptIntegration({ refresh_token: "fixture-token" });
    assert.ok(!encrypted.includes("fixture-token"));
    assert.deepEqual(decryptIntegration(encrypted), {
      refresh_token: "fixture-token",
    });
    process.env.INTEGRATION_ENCRYPTION_KEY = "02".repeat(32);
    assert.throws(() => decryptIntegration(encrypted));
  } finally {
    if (key) process.env.INTEGRATION_ENCRYPTION_KEY = key;
    else delete process.env.INTEGRATION_ENCRYPTION_KEY;
  }
});
test("ZIP64 streams valid originals with unicode names, collisions and safe paths", async () => {
  const used = new Set<string>();
  assert.equal(zipEntryName("../folder\\file.jpg", used), "__folder_file.jpg");
  let opened = false;
  const iterator = zip64([
    {
      name: "çizim.jpg",
      stream: async () => {
        opened = true;
        return (async function* () {
          yield Buffer.from("first");
          yield Buffer.from(" original");
        })();
      },
    },
    {
      name: "çizim.jpg",
      stream: async () =>
        (async function* () {
          yield Buffer.from("second original");
        })(),
    },
  ]);
  const first = await iterator.next();
  assert.equal(
    opened,
    false,
    "header must be yielded before reading any original",
  );
  const chunks = [Buffer.from(first.value!)];
  for await (const chunk of iterator) chunks.push(Buffer.from(chunk));
  const zip = Buffer.concat(chunks),
    read = spawnSync(
      "python3",
      [
        "-c",
        "import io,json,sys,zipfile; z=zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())); assert z.testzip() is None; print(json.dumps({n:z.read(n).decode() for n in z.namelist()}))",
      ],
      { input: zip, encoding: "utf8" },
    );
  assert.equal(read.status, 0, read.stderr);
  assert.deepEqual(JSON.parse(read.stdout), {
    "çizim.jpg": "first original",
    "çizim (2).jpg": "second original",
  });
});
