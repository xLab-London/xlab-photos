import type { DatabaseContext } from "./pool"
import { scopedQuery } from "./pool"

type Row = Record<string, any>
type Result<T = any> = { data: T; error: Error | null; count: number | null }
const tables = new Set(["workspaces", "workspace_memberships", "workspace_limits", "profiles", "events", "assets", "tags", "event_tags", "asset_tags", "collections", "collection_assets", "collection_members", "processing_jobs", "review_items", "activity_logs", "asset_derivatives", "app_settings", "asset_favourites", "custom_field_definitions", "custom_field_options", "custom_field_values", "custom_field_value_options", "asset_generation_metadata", "ai_annotations", "album_suggestions", "usage_ledger", "integration_connections"])
function ident(name: string) {
  if (!/^[a-z_][a-z0-9_]*$/i.test(name)) throw new Error("Invalid SQL identifier")
  return `"${name}"`
}
/** Small parameterized PostgreSQL query facade; no network API or service-role fallback. */
export class DatabaseClient {
  constructor(readonly context: DatabaseContext) {}
  from(table: string) { if (!tables.has(table)) throw new Error("Unknown archive table"); return new Query(this, table) }
  async rpc(name: string, args: Row): Promise<Result> {
    if (name !== "allocate_event_sequences") throw new Error("Unknown database operation")
    try {
      const r = await scopedQuery(this.context, "select public.allocate_event_sequences($1::uuid, $2::integer) as value", [args.p_event_id, args.p_count])
      return { data: r.rows[0]?.value, error: null, count: null }
    } catch (error) { return { data: null, error: error as Error, count: null } }
  }
}
class Query<T = Row[]> implements PromiseLike<Result<T>> {
  private operation = "select"
  private fields = "*"
  private records: Row[] = []
  private clauses: Array<{ column: string; op: string; value: unknown }> = []
  private alternatives: Array<{ column: string; op: string; value: unknown }> = []
  private ordering: string[] = []
  private take: number | undefined
  private skip = 0
  private returning = false
  private singular: "one" | "optional" | undefined
  private countRows = false
  private head = false
  private conflict: string[] = []
  private ignore = false
  constructor(private client: DatabaseClient, private table: string) {}
  select(fields = "*", options?: { count?: string; head?: boolean }) { this.fields = fields; this.returning = this.operation !== "select"; this.countRows = options?.count === "exact"; this.head = options?.head ?? false; return this }
  insert(records: Row | Row[]) { this.operation = "insert"; this.records = Array.isArray(records) ? records : [records]; return this }
  upsert(records: Row | Row[], options?: { onConflict?: string; ignoreDuplicates?: boolean }) { this.insert(records); this.operation = "upsert"; this.conflict = (options?.onConflict ?? "id").split(","); this.ignore = options?.ignoreDuplicates ?? false; return this }
  update(record: Row) { this.operation = "update"; this.records = [record]; return this }
  delete() { this.operation = "delete"; return this }
  eq(column: string, value: unknown) { this.clauses.push({ column, op: "=", value }); return this }
  in(column: string, value: unknown[]) { this.clauses.push({ column, op: "in", value }); return this }
  is(column: string, value: null | boolean) { this.clauses.push({ column, op: "is", value }); return this }
  or(expression: string) {
    // Only the two internal search forms are supported. Values are never SQL.
    const search = /^display_filename\.ilike\.(.*),original_filename\.ilike\.(.*)$/s.exec(expression)
    if (search) this.alternatives.push({column:"display_filename",op:"ilike",value:search[1]}, {column:"original_filename",op:"ilike",value:search[2]})
    else if (expression === "start_date.is.null,company.eq.,event_name.eq.") this.alternatives.push({column:"start_date",op:"is",value:null}, {column:"company",op:"=",value:""}, {column:"event_name",op:"=",value:""})
    else throw new Error("Unsupported search expression")
    return this
  }
  order(column: string, options?: { ascending?: boolean }) { this.ordering.push(`${ident(column)} ${options?.ascending === false ? "DESC" : "ASC"}`); return this }
  limit(count: number) { if (!Number.isSafeInteger(count) || count < 0) throw new Error("Invalid limit"); this.take = count; return this }
  range(from: number, to: number) { this.skip = Math.max(0, from); return this.limit(Math.max(0, to-from+1)) }
  single() { this.singular = "one"; return this as unknown as Query<Row> }
  maybeSingle() { this.singular = "optional"; return this as unknown as Query<Row | null> }
  then<R = Result<T>, U = never>(resolve?: ((value: Result<T>) => R | PromiseLike<R>) | null, reject?: ((reason: any) => U | PromiseLike<U>) | null): PromiseLike<R | U> { return this.execute().then(resolve, reject) }
  private async execute(): Promise<Result> {
    try {
      const params: unknown[] = []
      const bind = (value: unknown) => { params.push(value); return `$${params.length}` }
      const predicate = ({column,op,value}: {column:string;op:string;value:unknown}) => {
        const c = ident(column)
        if (op === "in") { const values = value as unknown[]; return values.length ? `${c} IN (${values.map(bind).join(",")})` : "FALSE" }
        if (op === "is") return value === null ? `${c} IS NULL` : `${c} IS ${value === true ? "TRUE" : "FALSE"}`
        return `${c} ${op === "ilike" ? "ILIKE" : "="} ${bind(value)}`
      }
      const filters = this.clauses.map(predicate)
      if (this.alternatives.length) filters.push(`(${this.alternatives.map(predicate).join(" OR ")})`)
      const where = filters.length ? ` WHERE ${filters.join(" AND ")}` : ""
      const selection = this.fields === "*" ? "*" : this.fields.split(/,(?![^()]*\))/).map(raw => {
        const name = raw.trim()
        if (name === "tags(name)") return `(select jsonb_build_object('name', name) from public.tags t where t.id = ${ident(this.table)}.tag_id) AS tags`
        if (name === "custom_field_definitions(key)") return `(select jsonb_build_object('key', key) from public.custom_field_definitions d where d.id = ${ident(this.table)}.field_id) AS custom_field_definitions`
        return ident(name)
      }).join(", ")
      let sql: string
      if (this.operation === "select") sql = `SELECT ${selection} FROM public.${ident(this.table)}${where}`
      else if (this.operation === "delete") sql = `DELETE FROM public.${ident(this.table)}${where}`
      else if (this.operation === "update") {
        const row = this.records[0]
        const set = Object.entries(row).filter(([,v])=>v !== undefined).map(([k,v])=>`${ident(k)}=${bind(v)}`)
        if (!set.length) return { data: [], error: null, count: null }
        sql = `UPDATE public.${ident(this.table)} SET ${set.join(",")}${where}`
      } else {
        if (!this.records.length) return { data: [], error: null, count: null }
        const keys = [...new Set(this.records.flatMap(row=>Object.keys(row).filter(k=>row[k]!==undefined)))]
        const values = this.records.map(row=>`(${keys.map(k=>row[k]===undefined?"DEFAULT":bind(row[k])).join(",")})`)
        sql = `INSERT INTO public.${ident(this.table)} (${keys.map(ident).join(",")}) VALUES ${values.join(",")}`
        if (this.operation === "upsert") {
          const changes = keys.filter(k=>!this.conflict.includes(k)).map(k=>`${ident(k)}=EXCLUDED.${ident(k)}`)
          sql += ` ON CONFLICT (${this.conflict.map(ident).join(",")}) DO ${this.ignore || !changes.length ? "NOTHING" : `UPDATE SET ${changes.join(",")}`}`
        }
      }
      let count: number | null = null
      if (this.countRows) { const r = await scopedQuery(this.client.context, `SELECT count(*)::integer AS count FROM public.${ident(this.table)}${where}`, params); count = r.rows[0].count }
      if (this.head) return { data: null, error: null, count }
      if (this.operation === "select") {
        if (this.ordering.length) sql += ` ORDER BY ${this.ordering.join(",")}`
        if (this.take !== undefined) sql += ` LIMIT ${bind(this.take)}`
        if (this.skip) sql += ` OFFSET ${bind(this.skip)}`
      } else if (this.returning) sql += ` RETURNING ${selection}`
      const r = await scopedQuery(this.client.context, sql, params)
      if (this.singular && (r.rows.length > 1 || (this.singular === "one" && r.rows.length !== 1))) throw new Error("Expected exactly one archive record")
      return { data: this.singular ? r.rows[0] ?? null : r.rows, error: null, count }
    } catch (error) { return { data: null, error: error as Error, count: null } }
  }
}
