import { appCopy } from "@/data/app-copy";
import { authCopy } from "@/data/auth-copy";
import { moneyLabel, numberLabel } from "@/lib/farm/dates";
import { measurementKeys } from "@/lib/farm/schemas";
import type { Activity, WaterReading } from "@/types/farm";
import type { WelcomeLanguage } from "@/types/localization";

export type WaterKey = (typeof measurementKeys)[number];

export function waterLabel(key: WaterKey, language: WelcomeLanguage) {
  return key === "ammonia" ? authCopy[language].ammonia : appCopy[language].water[key];
}

export function waterUnit(key: WaterKey, language: WelcomeLanguage) {
  const { common } = appCopy[language];
  return { ph: "", oxygen: common.oxygenUnit, temperature: "°C", salinity: common.salinityUnit, ammonia: common.oxygenUnit }[key];
}

export function waterValue(key: WaterKey, value: number | undefined, language: WelcomeLanguage) {
  if (value === undefined) return appCopy[language].common.missing;
  return [numberLabel(value, language), waterUnit(key, language)].filter(Boolean).join(" ");
}

export function waterSummary(activity: WaterReading, language: WelcomeLanguage) {
  return measurementKeys.flatMap((key) =>
    activity[key] === undefined ? [] : [waterLabel(key, language) + " " + waterValue(key, activity[key], language)],
  ).join(" · ");
}

export function activitySummary(activity: Activity, language: WelcomeLanguage) {
  const t = appCopy[language];
  switch (activity.type) {
    case "feed": return `${numberLabel(activity.kg, language)} ${t.common.kg}`;
    case "water": return waterSummary(activity, language);
    case "expense": return `${moneyLabel(activity.inr, language)} · ${t.categories[activity.category]}`;
    case "mortality": return `${numberLabel(activity.count, language)} ${t.common.shrimp}`;
    case "medicine": return [activity.product, activity.dose].filter(Boolean).join(" · ");
    case "sales": return [moneyLabel(activity.inr, language), activity.kg === undefined ? "" : `${numberLabel(activity.kg, language)} ${t.common.kg}`].filter(Boolean).join(" · ");
    case "note": return activity.notes;
  }
}
