export function logError(scope: string, err: unknown, extra?: Record<string, unknown>): void {
  const message = err instanceof Error ? err.message : String(err)
  console.error(
    JSON.stringify({
      level: "error",
      scope,
      message,
      ...extra,
      ts: new Date().toISOString(),
    }),
  )
}
