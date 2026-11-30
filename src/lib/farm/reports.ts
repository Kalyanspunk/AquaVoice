import { shiftDay } from "@/lib/farm/dates";
import { expenseCategories } from "@/lib/farm/schemas";
import type { Activity, Pond } from "@/types/farm";
import type { WaterKey } from "./presentation";

export type Datum = { key: string; value: number | null };
type DailyMetric = "feed" | "mortality" | WaterKey;

export const toPaise = (inr: number) => Math.round(inr * 100);
export const fromPaise = (paise: number) => paise / 100;

export function dailySeries(records: Activity[], metric: DailyMetric, from: string, to: string): Datum[] {
  const totals = new Map<string, { sum: number; count: number }>();
  records.forEach((record) => {
    let value: number | undefined;
    if (metric === "feed" && record.type === "feed") value = record.kg;
    if (metric === "mortality" && record.type === "mortality") value = record.count;
    if (metric !== "feed" && metric !== "mortality" && record.type === "water") value = record[metric];
    if (value === undefined) return;
    const previous = totals.get(record.date) ?? { sum: 0, count: 0 };
    totals.set(record.date, { sum: previous.sum + value, count: previous.count + 1 });
  });

  if (!totals.size) return [];
  const days = (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1;
  const dates = from && to && days > 0 && days <= 92
    ? Array.from({ length: days }, (_, index) => shiftDay(from, index))
    : Array.from(totals.keys()).sort();
  return dates.map((key) => {
    const total = totals.get(key);
    const value = total ? (metric === "feed" || metric === "mortality" ? total.sum : total.sum / total.count) : null;
    return { key, value };
  });
}

export function feedByPond(records: Activity[], ponds: Pick<Pond, "id">[]): Datum[] {
  const totals = new Map<string, number>();
  records.forEach((record) => {
    if (record.type === "feed" && record.pondId) totals.set(record.pondId, (totals.get(record.pondId) ?? 0) + record.kg);
  });
  return ponds.map(({ id }) => ({ key: id, value: totals.get(id) ?? null }));
}

export function expensesByCategory(records: Activity[]): Datum[] {
  const totals = new Map<string, number>();
  records.forEach((record) => {
    if (record.type === "expense") totals.set(record.category, (totals.get(record.category) ?? 0) + toPaise(record.inr));
  });
  return expenseCategories.flatMap((category) => {
    const value = totals.get(category);
    return value === undefined ? [] : [{ key: category, value: fromPaise(value) }];
  });
}
