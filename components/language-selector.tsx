"use client";
import { useId } from "react";
import { useLocale } from "@/components/locale-provider";
import { translate } from "@/lib/i18n";
import { LOCALE_COOKIE, parseLocale } from "@/lib/locale";
export function LanguageSelector() {
  const locale = useLocale(), id = useId();
  return <div className="flex items-center gap-2 text-sm">
    <label htmlFor={id}>{translate(locale, "Language")}</label>
    <select id={id} value={locale} className="rounded border bg-background p-2" onChange={event => {
      const next = parseLocale(event.target.value);
      if (!next) return;
      document.cookie = `${LOCALE_COOKIE}=${next}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
      const url = new URL(location.href);
      url.searchParams.set("lang", next);
      location.assign(url.href);
    }}><option value="en">English</option><option value="tr">Türkçe</option></select>
  </div>;
}
