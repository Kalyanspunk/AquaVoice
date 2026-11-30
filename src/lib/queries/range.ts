import { farmDay, shiftDay } from "@/lib/farm/dates";
import { ReportFailure, type ReportQuery, type ReportRange } from "./contracts";

export const maxDays = 180;

export function weekStart(day: string) {
  return shiftDay(day, -((new Date(day).getUTCDay() + 6) % 7));
}

export function defaultReportRange(kind: string, today: string): ReportRange | undefined {
  switch (kind) {
    case "daily_summary": return { from: today, to: today };
    case "weekly_summary": return { from: weekStart(today), to: today };
    case "monthly_summary": return { from: today.slice(0, 7) + "-01", to: today };
    case "farm_summary": case "pond_summary": case "activity_history": case "water_quality_history": return { from: shiftDay(today, -6), to: today };
  }
}

export function queryBounds(query: ReportQuery, now: Date) {
  const today = farmDay(now);
  function bounds(range: ReportRange) {
    if (range.from < "1900-01-01" || range.to > today || Date.parse(range.to) - Date.parse(range.from) >= maxDays * 86_400_000) {
      throw new ReportFailure("date_range");
    }
    return { start: range.from + "T00:00:00+05:30", end: shiftDay(range.to, 1) + "T00:00:00+05:30" };
  }
  return { first: query.range && bounds(query.range), second: "compareRange" in query && query.compareRange ? bounds(query.compareRange) : undefined };
}
