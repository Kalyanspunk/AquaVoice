"use client";

import { useFarmRepository, useFarmStore } from "@/lib/farm/store";
import type { WelcomeLanguage } from "@/types/localization";

export function usePreferredLanguage() {
  const { data, mode } = useFarmStore();
  const repository = useFarmRepository();
  return {
    language: data.preferences.language,
    selectLanguage: (language: WelcomeLanguage) => { void repository.setLanguage(language); },
    mode,
  };
}
