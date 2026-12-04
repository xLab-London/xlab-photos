import "server-only";
import { headers, cookies } from "next/headers";
import { resolveLocale, LOCALE_COOKIE } from "@/lib/locale";
export async function requestLocale() {
  const [h, c] = await Promise.all([headers(), cookies()]);
  return resolveLocale(h.get("x-xlab-locale"), c.get(LOCALE_COOKIE)?.value);
}
