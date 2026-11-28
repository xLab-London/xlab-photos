import { AsyncLocalStorage } from "node:async_hooks"
import pg, { type PoolClient, type QueryResultRow } from "pg"

// Keep PostgreSQL dates in the representation expected by the existing archive.
pg.types.setTypeParser(1082, value => value)
pg.types.setTypeParser(1184, value => new Date(value).toISOString())
pg.types.setTypeParser(20, value => Number(value))
pg.types.setTypeParser(1700, value => Number(value))

export interface DatabaseContext { userId: string; workspaceId: string }
const context = new AsyncLocalStorage<DatabaseContext>()
let pool: pg.Pool | undefined
export function getPool() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required")
  return pool ??= new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 10, idleTimeoutMillis: 30_000 })
}
export function currentDatabaseContext() { return context.getStore() }
export function runWithDatabaseContext<T>(value: DatabaseContext, fn: () => Promise<T>) { return context.run(value, fn) }
export async function withTenant<T>(value: DatabaseContext, fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect()
  try {
    await client.query("BEGIN")
    await client.query("select set_config('app.user_id', $1, true), set_config('app.workspace_id', $2, true)", [value.userId, value.workspaceId])
    const result = await fn(client)
    await client.query("COMMIT")
    return result
  } catch (error) { await client.query("ROLLBACK"); throw error }
  finally { client.release() }
}
export async function scopedQuery<T extends QueryResultRow = Record<string, any>>(value: DatabaseContext, sql: string, params: unknown[] = []) {
  return withTenant(value, client => client.query<T>(sql, params))
}
