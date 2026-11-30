import type { WelcomeLanguage } from "@/types/localization";

export const FARM_TIME_ZONE = "Asia/Kolkata";
const DAY_MS = 86_400_000;
const dateKeyFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: FARM_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
});

export function farmDay(date = new Date()) {
  return dateKeyFormatter.format(date);
}

export function shiftDay(date: string, offset: number) {
  return new Date(Date.parse(date) + offset * DAY_MS).toISOString().slice(0, 10);
}

export function daysOfCulture(stockedOn: string | undefined, today: string) {
  return stockedOn && stockedOn <= today ? (Date.parse(today) - Date.parse(stockedOn)) / DAY_MS : null;
}

export function dateLabel(date: string, lang: WelcomeLanguage, style: "full" | "medium" | "short" = "medium") {
  return new Intl.DateTimeFormat(lang === "te" ? "te-IN" : "en-IN", {
    timeZone: "UTC", dateStyle: style,
  }).format(new Date(date));
}

export function farmTimeLabel(timestamp: string, lang: WelcomeLanguage) {
  return new Intl.DateTimeFormat(lang === "te" ? "te-IN" : "en-IN", {
    timeZone: FARM_TIME_ZONE, hour: "numeric", minute: "2-digit",
  }).format(new Date(timestamp));
}

export function shortDayLabel(date: string, lang: WelcomeLanguage) {
  return new Intl.DateTimeFormat(lang === "te" ? "te-IN" : "en-IN", {
    timeZone: "UTC", day: "numeric", month: "short",
  }).format(new Date(date));
}

export function numberLabel(value: number, lang: WelcomeLanguage) {
  return new Intl.NumberFormat(lang === "te" ? "te-IN" : "en-IN", { maximumFractionDigits: 2 }).format(value);
}

export function moneyLabel(value: number, lang: WelcomeLanguage) {
  return new Intl.NumberFormat(lang === "te" ? "te-IN" : "en-IN", {
    style: "currency", currency: "INR", minimumFractionDigits: 0, maximumFractionDigits: 2,
  }).format(value);
}
