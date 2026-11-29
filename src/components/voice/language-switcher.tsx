"use client";

import { Languages } from "lucide-react";

import { cn } from "@/lib/utils";
import type { WelcomeLanguage } from "@/types/localization";

type LanguageSwitcherProps = {
  language: WelcomeLanguage;
  onChange: (language: WelcomeLanguage) => void;
  label: string;
};

const options: Array<{ value: WelcomeLanguage; label: string; lang: string }> = [
  { value: "en", label: "English", lang: "en" },
  { value: "te", label: "తెలుగు", lang: "te" },
];

export function LanguageSwitcher({
  language,
  onChange,
  label,
}: LanguageSwitcherProps) {
  return (
    <div
      aria-label={label}
      className="inline-flex min-h-12 max-w-full items-center rounded-xl border border-primary/15 bg-white p-1 shadow-sm"
      role="group"
    >
      <Languages aria-hidden="true" className="ml-2 size-4 text-primary" />
      {options.map((option) => (
        <button
          aria-pressed={language === option.value}
          className={cn(
            "min-h-11 rounded-lg px-2.5 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
            language === option.value
              ? "bg-primary text-white"
              : "text-muted hover:bg-primary/5 hover:text-ink",
          )}
          key={option.value}
          lang={option.lang}
          onClick={() => onChange(option.value)}
          type="button"
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
