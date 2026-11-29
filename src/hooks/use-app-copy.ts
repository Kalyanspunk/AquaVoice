"use client";

import { appCopy } from "@/data/app-copy";
import { usePreferredLanguage } from "@/hooks/use-preferred-language";

export function useAppCopy() {
  const { language, selectLanguage, mode } = usePreferredLanguage();
  return { language, selectLanguage, mode, t: appCopy[language], farmHref: (path: string) => mode === "account" ? `/account${path}` : path };
}
