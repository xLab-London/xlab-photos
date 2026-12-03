"use client";
import { createContext, useContext, useEffect, type ReactNode } from "react";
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
  }, [locale]);
  return (
    <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>
  );
}
export function useLocale() {
  return useContext(LocaleContext);
}
