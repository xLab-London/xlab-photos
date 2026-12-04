"use client";
import { createContext, useContext, useEffect, type ReactNode } from "react";
import { LOCALE_COOKIE } from "@/lib/locale";
const LocaleContext = createContext<"en" | "tr">("en");
export function LocaleProvider({
  locale,
  children,
}: {
  locale: "en" | "tr";
  children: ReactNode;
}) {
  useEffect(() => {
    document.documentElement.lang = locale;
    document.cookie = `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
  }, [locale]);
  return (
    <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>
  );
}
export function useLocale() {
  return useContext(LocaleContext);
}
