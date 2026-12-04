import test, { after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { DatabaseClient } from "../../lib/db/query";
import { getPool } from "../../lib/db/pool";
if (!process.env.TEST_DATABASE_URL)
  throw new Error("An isolated TEST_DATABASE_URL is required");
const testTarget = new URL(process.env.TEST_DATABASE_URL);
if (
  !["localhost", "127.0.0.1"].includes(testTarget.hostname) ||
  !testTarget.pathname.endsWith("_test")
)
  throw new Error(
    "Community integration tests refuse a non-local/non-test database",
  );
const admin = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL });
after(async () => {
  await admin.end();
  await getPool().end();
});
test("Community users have identical access, no storage product quota and one archive", async () => {
  assert.equal(
    (await admin.query("select edition from private.installation")).rows[0]
      .edition,
    "community",
  );
  const ws = randomUUID(),
    first = randomUUID(),
    second = randomUUID();
  await admin.query(
    "insert into workspaces(id,name,slug) values($1,'Community','community')",
    [ws],
  );
  for (const uid of [first, second])
    await admin.query("select private.provision_identity($1,$2,$3,$4)", [
      uid,
      `${uid}@example.test`,
      "Fixture",
      null,
    ]);
  await admin.query(
    "insert into workspace_memberships(workspace_id,user_id,role) values($1,$2,'owner'),($1,$3,'member')",
    [ws, first, second],
  );
  await admin.query(
    "insert into workspace_limits(workspace_id,max_members,max_storage_bytes) values($1,1,1)",
    [ws],
  );
  const one = new DatabaseClient({ userId: first, workspaceId: ws }),
    two = new DatabaseClient({ userId: second, workspaceId: ws });
  const item = await one
    .from("assets")
    .insert({
      storage_path: `${ws}/fixture.jpg`,
      original_filename: "fixture.jpg",
      display_filename: "fixture.jpg",
      mime_type: "image/jpeg",
      file_extension: "jpg",
      file_size: 100,
      sequence_number: 1,
    })
    .select()
    .single();
  assert.ifError(item.error);
  assert.equal((await two.from("assets").select()).data.length, 1);
  assert.ifError(
    (
      await two
        .from("assets")
        .update({ display_filename: "equal-rights.jpg" })
        .eq("id", item.data.id)
    ).error,
  );
  assert.equal(
    (await one.from("assets").select().single()).data.display_filename,
    "equal-rights.jpg",
  );
  assert.ifError(
    (
      await two
        .from("events")
        .insert({ company: "Optional", event_name: "Equal users" })
    ).error,
  );
  await assert.rejects(
    admin.query("insert into workspaces(name,slug) values('Second','second')"),
    /Community has one archive/,
  );
  assert.equal(
    (
      await getPool().query(
        "select nullif(current_setting('app.user_id',true),'') as uid",
      )
    ).rows[0].uid,
    null,
  );
});

test("generic archive uploads, typed metadata, search, trash and stable retries work without events", async () => {
  const { runWithDatabaseContext } = await import("../../lib/db/pool");
  const { prepareUploads, finalizeUpload, listAssetsPage, getAssetById } =
    await import("../../lib/repositories/assets");
  const { getArchivePreferences } =
    await import("../../lib/repositories/settings");
  const { createFieldDefinition, saveFieldValues } =
    await import("../../lib/repositories/fields");
  const { createCollection, addToCollection } =
    await import("../../lib/repositories/collections");
  const { setTrashed, purgeTrashed } = await import("../../lib/archive/trash");
  const { storageProvider } = await import("../../lib/storage/provider");
  const ws = (await admin.query("SELECT id FROM workspaces LIMIT 1")).rows[0]
    .id;
  const uid = (
    await admin.query(
      "SELECT user_id FROM workspace_memberships WHERE workspace_id=$1 ORDER BY role DESC LIMIT 1",
      [ws],
    )
  ).rows[0].user_id;
  await runWithDatabaseContext({ workspaceId: ws, userId: uid }, async () => {
    assert.equal((await getArchivePreferences()).eventsEnabled, false);
    const clientId = randomUUID(),
      input = {
        clientId,
        originalFilename: "same.jpg",
        mimeType: "image/jpeg",
        fileSize: 3,
      };
    const [a, b] = await Promise.all([
      prepareUploads(null, [input]),
      prepareUploads(null, [input]),
    ]);
    assert.equal(
      a[0].asset.id,
      b[0].asset.id,
      "concurrent preparation must reserve only one asset",
    );
    const asset = a[0].asset;
    assert.equal(asset.event_id, null);
    assert.equal(asset.display_filename, "same.jpg");
    const different = (
      await prepareUploads(null, [{ ...input, clientId: randomUUID() }])
    )[0].asset;
    assert.notEqual(different.id, asset.id);
    await storageProvider().write(
      asset.storage_path,
      Buffer.from("abc"),
      "image/jpeg",
    );
    await finalizeUpload(asset.id, true);
    assert.equal(
      (await prepareUploads(null, [input]))[0].asset.status,
      "ready",
    );
    const fields = [];
    for (const [key, type] of [
      ["location", "text"],
      ["count", "number"],
      ["date", "date"],
      ["licensed", "boolean"],
      ["colours", "multi_select"],
    ] as const)
      fields.push(
        await createFieldDefinition({
          entityType: "asset",
          key,
          label: key,
          fieldType: type,
          filterable: true,
          options:
            type === "multi_select"
              ? [
                  { value: "red", label: "Red" },
                  { value: "blue", label: "Blue" },
                ]
              : undefined,
        }),
      );
    await saveFieldValues("asset", asset.id, {
      location: "Istanbul",
      count: 0,
      date: "2026-12-03",
      licensed: false,
      colours: ["red", "blue"],
    });
    const values = (await getAssetById(asset.id))!.field_values!;
    assert.equal(values.count, "0");
    assert.equal(values.licensed, "false");
    assert.deepEqual(JSON.parse(values.colours!), ["red", "blue"]);
    const album = await createCollection("Holiday Album", null);
    await addToCollection([asset.id], album.id);
    assert.equal(
      (await listAssetsPage({ filters: { q: "Holiday" } })).total,
      1,
    );
    assert.equal(
      (await listAssetsPage({ filters: { q: "Istanbul" } })).total,
      1,
    );
    assert.equal(
      (
        await listAssetsPage({
          filters: {
            field: fields.find((f) => f.key === "licensed")!.id,
            fieldValue: "false",
          },
        })
      ).total,
      1,
    );
    assert.ok(
      (
        await listAssetsPage({ filters: { uploadedAfter: "2026-01-01" } })
      ).assets.some((a) => a.id === asset.id),
    );
    await setTrashed([asset.id], true);
    assert.equal(await getAssetById(asset.id), null);
    assert.equal(
      (await listAssetsPage({ filters: { q: "Holiday" } })).total,
      0,
    );
    assert.equal(
      (await storageProvider().read(asset.storage_path)).toString(),
      "abc",
    );
    await setTrashed([asset.id], false);
    assert.equal((await getAssetById(asset.id))!.collection_ids[0], album.id);
    await assert.rejects(purgeTrashed([asset.id], "DELETE"), /trash first/);
    await setTrashed([asset.id], true);
    await assert.rejects(purgeTrashed([asset.id], "NO"), /DELETE/);
    await purgeTrashed([asset.id], "DELETE");
    assert.equal(await storageProvider().head(asset.storage_path), null);
  });
});

test("all review records are reachable beyond the initial catalog page", async () => {
  const { runWithDatabaseContext } = await import("../../lib/db/pool"),
    { listReviewsPage, countReviews } =
      await import("../../lib/repositories/reviews");
  const row = (
    await admin.query(
      "SELECT workspace_id,user_id FROM workspace_memberships LIMIT 1",
    )
  ).rows[0];
  for (let i = 0; i < 125; i++)
    await admin.query(
      "INSERT INTO review_items(workspace_id,reason,entity_type,entity_id,note) VALUES($1,'unknown_file_type','asset',$2,'Fixture historical warning')",
      [row.workspace_id, randomUUID()],
    );
  await runWithDatabaseContext(
    { workspaceId: row.workspace_id, userId: row.user_id },
    async () => {
      const pages = await Promise.all(
        [1, 2, 3].map((p) => listReviewsPage(p, "history")),
      );
      assert.equal(await countReviews(), 125);
      assert.equal(pages[0].total, 125);
      assert.equal(
        new Set(pages.flatMap((p) => p.items.map((i) => i.id))).size,
        125,
      );
      assert.equal(pages[0].items[0].targetExists, false);
      const filtered = await listReviewsPage(3, "history", "unknown_file_type");
      assert.equal(filtered.total, 125);
      assert.equal(filtered.items.length, 25);
      assert.ok(filtered.items.every((r) => r.reason === "unknown_file_type"));
      assert.equal((await listReviewsPage(1, "all", "upload_failed")).total, 0);
    },
  );
});

test("backup and erasure locks exclude each other without running a production backup", async () => {
  const first = await admin.connect(),
    second = await admin.connect();
  try {
    await first.query("SELECT pg_advisory_lock_shared(700329118)");
    assert.equal(
      (await second.query("SELECT pg_try_advisory_lock(700329118) AS acquired"))
        .rows[0].acquired,
      false,
    );
    assert.equal(
      (
        await second.query(
          "SELECT pg_try_advisory_lock_shared(700329118) AS acquired",
        )
      ).rows[0].acquired,
      true,
    );
    await second.query("SELECT pg_advisory_unlock_shared(700329118)");
    await first.query("SELECT pg_advisory_unlock_shared(700329118)");
    assert.equal(
      (await second.query("SELECT pg_try_advisory_lock(700329118) AS acquired"))
        .rows[0].acquired,
      true,
    );
    await second.query("SELECT pg_advisory_unlock(700329118)");
  } finally {
    await first.query("SELECT pg_advisory_unlock_all()");
    await second.query("SELECT pg_advisory_unlock_all()");
    first.release();
    second.release();
  }
});

test("reapplying the current independent erasure journal prevents resurrection from an older backup", async () => {
  const { runWithDatabaseContext } = await import("../../lib/db/pool"),
    { prepareUploads, finalizeUpload } =
      await import("../../lib/repositories/assets"),
    { setTrashed, purgeTrashed } = await import("../../lib/archive/trash"),
    { storageProvider } = await import("../../lib/storage/provider"),
    { spawnSync } = await import("node:child_process");
  const row = (
    await admin.query(
      "SELECT workspace_id,user_id FROM workspace_memberships LIMIT 1",
    )
  ).rows[0];
  await runWithDatabaseContext(
    { workspaceId: row.workspace_id, userId: row.user_id },
    async () => {
      const asset = (
        await prepareUploads(null, [
          {
            clientId: randomUUID(),
            originalFilename: "restore-only.jpg",
            mimeType: "image/jpeg",
            fileSize: 3,
          },
        ])
      )[0].asset;
      await storageProvider().write(
        asset.storage_path,
        Buffer.from("old"),
        "image/jpeg",
      );
      await finalizeUpload(asset.id, true);
      const snapshot = (
        await admin.query(
          "SELECT to_jsonb(a) AS value FROM assets a WHERE id=$1",
          [asset.id],
        )
      ).rows[0].value;
      await setTrashed([asset.id], true);
      await purgeTrashed([asset.id], "DELETE");
      // Simulate a historical database/media restore, inside the isolated test database.
      await admin.query(
        "INSERT INTO assets SELECT (json_populate_record(NULL::assets,$1)).*",
        [JSON.stringify(snapshot)],
      );
      await storageProvider().write(
        asset.storage_path,
        Buffer.from("old"),
        "image/jpeg",
      );
      const replay = spawnSync(
        process.execPath,
        [
          "--import",
          "tsx",
          "scripts/reapply-deletions.ts",
          "--confirm-restored-target",
        ],
        {
          env: {
            ...process.env,
            CURRENT_ERASURE_JOURNAL_ROOT: process.env.DELETION_JOURNAL_ROOT,
          },
          encoding: "utf8",
        },
      );
      assert.equal(replay.status, 0, replay.stderr);
      assert.equal(
        (await admin.query("SELECT id FROM assets WHERE id=$1", [asset.id]))
          .rowCount,
        0,
      );
      assert.equal(await storageProvider().head(asset.storage_path), null);
    },
  );
});

test("optional metadata warnings become history and newly required fields surface immediately", async () => {
  const { runWithDatabaseContext } = await import("../../lib/db/pool"),
    { createEvent, getEventById } =
      await import("../../lib/repositories/events"),
    { createFieldDefinition, saveFieldValues } =
      await import("../../lib/repositories/fields"),
    {
      ensureEventReviewItems,
      reconcileRequiredReviews,
      createReviewItem,
      listReviewsPage,
    } = await import("../../lib/repositories/reviews");
  const row = (
    await admin.query(
      "SELECT workspace_id,user_id FROM workspace_memberships LIMIT 1",
    )
  ).rows[0];
  await runWithDatabaseContext(
    { workspaceId: row.workspace_id, userId: row.user_id },
    async () => {
      const event = await createEvent({
        company: "",
        event_name: "Optional event",
        start_date: null,
        end_date: null,
        instructor: null,
        details: null,
        tags: [],
      });
      await ensureEventReviewItems(event);
      const historical = await createReviewItem({
        reason: "missing_date",
        entity_type: "event",
        entity_id: event.id,
        note: "Historical optional date warning",
      });
      assert.ok(
        (await listReviewsPage(1, "history")).items.some(
          (r) => r.id === historical.id,
        ),
      );
      await createFieldDefinition({
        entityType: "event",
        key: "required_location",
        label: "Location",
        fieldType: "text",
        required: true,
      });
      await createFieldDefinition({
        entityType: "event",
        key: "required_number",
        label: "Number",
        fieldType: "number",
        required: true,
      });
      await reconcileRequiredReviews("event");
      assert.ok(
        (await listReviewsPage(1, "metadata")).items.some(
          (r) => r.entity_id === event.id,
        ),
      );
      await saveFieldValues("event", event.id, { required_number: 0 });
      await ensureEventReviewItems((await getEventById(event.id))!);
      assert.ok(
        (await listReviewsPage(1, "metadata")).items.some(
          (r) => r.entity_id === event.id,
        ),
        "a valid zero must not resolve another missing field",
      );
      await saveFieldValues("event", event.id, { required_location: "London" });
      await ensureEventReviewItems((await getEventById(event.id))!);
      assert.ok(
        !(await listReviewsPage(1, "metadata")).items.some(
          (r) => r.entity_id === event.id,
        ),
      );
      assert.equal(
        (
          await admin.query("SELECT resolved FROM review_items WHERE id=$1", [
            historical.id,
          ])
        ).rows[0].resolved,
        false,
        "historical evidence must not be erased or silently resolved",
      );
    },
  );
});

test("selected Drive import copies verified bytes once and disconnect preserves the archive", async () => {
  const { runWithDatabaseContext } = await import("../../lib/db/pool"),
    { storeDriveTokens, getDriveToken, disconnectDrive, driveOAuth, DRIVE_SCOPE } =
      await import("../../lib/integrations/drive"),
    { processDriveImport } =
      await import("../../lib/integrations/drive-worker"),
    { prepareUploads } = await import("../../lib/repositories/assets"),
    { storageProvider } = await import("../../lib/storage/provider"),
    { createHash } = await import("node:crypto");
  const context = (
    await admin.query(
      "SELECT workspace_id,user_id FROM workspace_memberships LIMIT 1",
    )
  ).rows[0];
  const names = [
    "DRIVE_IMPORT_READY",
    "DRIVE_IMPORT_PILOT_WORKSPACE_IDS",
    "INTEGRATION_ENCRYPTION_KEY",
    "GOOGLE_DRIVE_CLIENT_ID",
    "GOOGLE_DRIVE_CLIENT_SECRET",
    "GOOGLE_PICKER_API_KEY",
    "GOOGLE_CLOUD_PROJECT_NUMBER",
  ];
  const previous = names.map((k) => process.env[k]),
    realFetch = globalThis.fetch;
  Object.assign(process.env, {
    DRIVE_IMPORT_READY: "false",
    DRIVE_IMPORT_PILOT_WORKSPACE_IDS: context.workspace_id,
    INTEGRATION_ENCRYPTION_KEY: "ab".repeat(32),
    GOOGLE_DRIVE_CLIENT_ID: "synthetic-client",
    GOOGLE_DRIVE_CLIENT_SECRET: "synthetic-secret",
    GOOGLE_PICKER_API_KEY: "synthetic-picker",
    GOOGLE_CLOUD_PROJECT_NUMBER: "123",
  });
  try {
    const authUrl = new URL(
      driveOAuth().generateAuthUrl({ scope: [DRIVE_SCOPE] }),
    );
    assert.equal(authUrl.searchParams.get("scope"), DRIVE_SCOPE);
    await runWithDatabaseContext(
      { workspaceId: randomUUID(), userId: context.user_id },
      async () => {
        await assert.rejects(getDriveToken(), /not available in this workspace/);
        await assert.rejects(
          storeDriveTokens({ access_token: "synthetic-rejected" }),
          /not available in this workspace/,
        );
      },
    );
    await runWithDatabaseContext(
      { workspaceId: context.workspace_id, userId: context.user_id },
      async () => {
        await storeDriveTokens({
          access_token: "synthetic-access",
          refresh_token: "synthetic-refresh",
          expiry_date: Date.now() + 3600000,
        });
        const body = Buffer.from("a selected photo"),
          id = randomUUID(),
          source = "fixture_" + randomUUID().replaceAll("-", "");
        const asset = (
          await prepareUploads(null, [
            {
              clientId: id,
              originalFilename: "selected.jpg",
              mimeType: "image/jpeg",
              fileSize: body.length,
            },
          ])
        )[0].asset;
        await admin.query(
          "INSERT INTO drive_import_items(id,workspace_id,user_id,source_file_id,source_version,source_name,asset_id) VALUES($1,$2,$3,$4,'1','selected.jpg',$5)",
          [id, context.workspace_id, context.user_id, source, asset.id],
        );
        const calls: string[] = [];
        globalThis.fetch = (async (input: any, init?: RequestInit) => {
          const url = String(input),
            method = init?.method ?? "GET";
          calls.push(method + " " + url);
          if (url.startsWith("https://www.googleapis.com/drive/v3/files/")) {
            assert.equal(method, "GET", "the source is never modified");
            if (url.includes("alt=media")) return new Response(body);
            return Response.json({
              id: source,
              name: "selected.jpg",
              mimeType: "image/jpeg",
              size: String(body.length),
              version: "1",
              md5Checksum: createHash("md5").update(body).digest("hex"),
            });
          }
          assert.equal(method, "PUT");
          assert.equal(
            (init?.headers as Record<string, string>)["If-None-Match"],
            "*",
          );
          const copied = Buffer.from(
            await new Response(init?.body).arrayBuffer(),
          );
          await storageProvider().write(
            asset.storage_path,
            copied,
            "image/jpeg",
          );
          return new Response(null, { status: 200 });
        }) as typeof fetch;
        await processDriveImport(asset.id);
        assert.deepEqual(
          await storageProvider().read(asset.storage_path),
          body,
        );
        const completedCalls = calls.length;
        await processDriveImport(asset.id);
        assert.equal(
          calls.length,
          completedCalls,
          "retry does not download or reserve another asset",
        );
        assert.equal(
          (
            await admin.query(
              "SELECT count(*) FROM assets WHERE upload_client_id=$1",
              [id],
            )
          ).rows[0].count,
          1,
        );
        await disconnectDrive();
        assert.deepEqual(
          await storageProvider().read(asset.storage_path),
          body,
        );
        assert.equal(
          (
            await admin.query(
              "SELECT status FROM drive_import_items WHERE id=$1",
              [id],
            )
          ).rows[0].status,
          "completed",
        );
      },
    );
  } finally {
    globalThis.fetch = realFetch;
    names.forEach((k, i) =>
      previous[i] === undefined
        ? delete process.env[k]
        : (process.env[k] = previous[i]),
    );
  }
});
