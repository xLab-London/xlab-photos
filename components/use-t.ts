"use client";
import { useCallback } from "react";
import { useLocale } from "@/components/locale-provider";
import { translate } from "@/lib/i18n";
export function useT() {
  const locale = useLocale();
  return useCallback((text: string) => translate(locale, text), [locale]);
}
