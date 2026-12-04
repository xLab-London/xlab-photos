export type Locale = "en" | "tr";
export const LOCALE_COOKIE = "xlab-locale";
export function parseLocale(value: unknown): Locale | undefined {
  return value === "en" || value === "tr" ? value : undefined;
}
export function resolveLocale(explicit?: unknown, saved?: unknown): Locale {
  return parseLocale(explicit) ?? parseLocale(saved) ?? "en";
}
export function cookieLocale(header: string | null): Locale | undefined {
  const value = header?.split(";").map(v => v.trim()).find(v => v.startsWith(`${LOCALE_COOKIE}=`))?.slice(LOCALE_COOKIE.length + 1);
  try { return parseLocale(value === undefined ? undefined : decodeURIComponent(value)); }
  catch { return undefined; }
}
export function localizedPath(path: string, locale: Locale) {
  const url = new URL(path, "https://local.invalid");
  if (url.origin !== "https://local.invalid") throw new Error("Use an internal language link");
  url.searchParams.set("lang", locale);
  return url.pathname + url.search + url.hash;
}
export function passwordEmailLocale(url: string, headers?: Headers): Locale {
  const native = new URL(url);
  const callback = new URL(native.searchParams.get("callbackURL") ?? native.href, native.origin);
  return resolveLocale(callback.origin === native.origin ? callback.searchParams.get("lang") : undefined, cookieLocale(headers?.get("cookie") ?? null));
}
