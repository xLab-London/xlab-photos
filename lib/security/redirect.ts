/** Accept only same-origin relative paths. Reject protocol-relative and backslash URLs. */
export function safeNextPath(value: string | null | undefined, fallback = "/"): string {
  if (!value) return fallback
  const trimmed = value.trim()
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) return fallback
  if (trimmed.includes("\\") || trimmed.includes("://") || trimmed.includes("\0")) return fallback
  try {
    const url = new URL(trimmed, "http://local.test")
    if (url.origin !== "http://local.test") return fallback
    return `${url.pathname}${url.search}`
  } catch {
    return fallback
  }
}
