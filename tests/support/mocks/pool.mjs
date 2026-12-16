export function runWithDatabaseContext(_context, fn) {
  return fn();
}

export async function withTenant(_context, fn) {
  const client = {
    async query(sql) {
      const text = String(sql);
      if (text.includes("FROM assets")) return { rowCount: 1, rows: [{ id: "asset" }] };
      return { rowCount: 1, rows: [] };
    },
  };
  return fn(client);
}
