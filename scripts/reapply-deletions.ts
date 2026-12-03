/** Run against an isolated restoration BEFORE enabling any customer access. */
import pg from "pg";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { storageProvider, safeStoragePath } from "../lib/storage/provider";
const root = process.env.CURRENT_ERASURE_JOURNAL_ROOT,
  admin = process.env.ADMIN_DATABASE_URL;
if (!root || !admin || !process.argv.includes("--confirm-restored-target"))
  throw new Error(
    "Set CURRENT_ERASURE_JOURNAL_ROOT to the CURRENT independent journal, ADMIN_DATABASE_URL to the RESTORED target, then pass --confirm-restored-target",
  );
const pool = new pg.Pool({ connectionString: admin, max: 1 }),
  storage = storageProvider();
let applied = 0;
try {
  const files = await readdir(root, { recursive: true });
  for (const file of files.filter((f) => f.endsWith(".json"))) {
    const v = JSON.parse(await readFile(path.join(root, file), "utf8"));
    if (
      v.version !== 1 ||
      v.operation !== "erase" ||
      !Array.isArray(v.keys) ||
      !v.keys.length ||
      ![v.workspaceId, v.assetId, v.id].every(
        (id) => typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id),
      )
    )
      throw new Error("Invalid erasure journal");
    for (const key of v.keys) safeStoragePath(key);
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      await c.query("SELECT pg_advisory_xact_lock(700329118)");
      const target = await c.query(
        "SELECT workspace_id FROM assets WHERE id=$1 FOR UPDATE",
        [v.assetId],
      );
      if (target.rows[0] && target.rows[0].workspace_id !== v.workspaceId)
        throw new Error("Journal tenant mismatch");
      for (const key of v.keys) await storage.remove(key);
      await c.query(
        "DELETE FROM custom_field_values WHERE workspace_id=$1 AND entity_type='asset' AND entity_id=$2",
        [v.workspaceId, v.assetId],
      );
      await c.query("DELETE FROM assets WHERE workspace_id=$1 AND id=$2", [
        v.workspaceId,
        v.assetId,
      ]);
      await c.query("COMMIT");
      applied++;
    } catch (error) {
      await c.query("ROLLBACK");
      throw error;
    } finally {
      c.release();
    }
  }
  console.log(JSON.stringify({ applied, readyForAccess: true }));
} finally {
  await pool.end();
}
