"use client";

import { useSyncExternalStore } from "react";

import { welcomeLanguageSchema } from "@/lib/validation/language";
import type { WelcomeLanguage } from "@/types/localization";

const LANGUAGE_STORAGE_KEY = "aquavoice-language";
const LANGUAGE_CHANGE_EVENT = "aquavoice-language-change";

function getLanguageSnapshot(): WelcomeLanguage {
  const result = welcomeLanguageSchema.safeParse(
    window.localStorage.getItem(LANGUAGE_STORAGE_KEY),
  );

  return result.success ? result.data : "en";
}

function getServerLanguageSnapshot(): WelcomeLanguage {
  return "en";
}

function subscribeToLanguage(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener(LANGUAGE_CHANGE_EVENT, onStoreChange);

  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener(LANGUAGE_CHANGE_EVENT, onStoreChange);
  };
}

export function usePreferredLanguage() {
  const language = useSyncExternalStore(
    subscribeToLanguage,
    getLanguageSnapshot,
    getServerLanguageSnapshot,
  );

  const selectLanguage = (nextLanguage: WelcomeLanguage) => {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, nextLanguage);
    window.dispatchEvent(new Event(LANGUAGE_CHANGE_EVENT));
  };

  return { language, selectLanguage };
}
