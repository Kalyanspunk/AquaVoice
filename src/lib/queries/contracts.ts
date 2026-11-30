import { z } from "zod";
import { expenseCategories, measurementKeys } from "@/lib/farm/schemas";
import type { PreparedQuery } from "@/lib/ai/contracts";

export const queryTypes = ["feed_total", "expense_total", "latest_water_reading", "water_quality_history", "mortality_total",
  "sales_total", "pond_summary", "activity_history", "farm_summary", "feed_by_pond", "expense_by_category", "pond_comparison",
  "daily_summary", "weekly_summary", "monthly_summary"] as const;
const day = z.iso.date();
const measurement = z.enum(measurementKeys);
const category = z.enum(expenseCategories);
const id = z.uuid();
export const reportRange = z.strictObject({ from: day, to: day }).refine(({ from, to }) => from <= to);
export const reportFiltersSchema = z.object({ from: day.optional(), to: day.optional(), pond: z.union([id, z.literal("farm")]).optional(),
  otherPond: id.optional(), category: category.optional() });
export type ReportFilters = z.infer<typeof reportFiltersSchema>;
const scoped = { pondId: id.optional(), range: reportRange };
const ranged = <T extends string>(type: T) => z.strictObject({ type: z.literal(type), ...scoped });
export const reportQuerySchema = z.discriminatedUnion("type", [
  ranged("feed_total").extend({ compareRange: reportRange.optional() }),
  ranged("feed_by_pond"),
  ranged("expense_total").extend({ category: category.optional(), farmOnly: z.literal(true).optional() }),
  ranged("expense_by_category"),
  z.strictObject({ type: z.literal("latest_water_reading"), pondId: id, range: reportRange.optional(), measurement: measurement.optional() }),
  ranged("water_quality_history").extend({ pondId: id, measurement: measurement.optional(), page: z.number().int().min(0).max(199).optional() }),
  ranged("mortality_total"), ranged("sales_total"),
  ranged("pond_summary").extend({ pondId: id }),
  ranged("activity_history").extend({ page: z.number().int().min(0).max(199).optional() }),
  ranged("farm_summary"), ranged("daily_summary"), ranged("weekly_summary"), ranged("monthly_summary"),
  ranged("pond_comparison").extend({ pondId: id, otherPondId: id, range: reportRange.optional(), measurement: measurement.optional() })
    .refine(query => Boolean(query.range || query.measurement)),
]);
export type ReportQuery = z.infer<typeof reportQuerySchema>;
export type ReportRange = z.infer<typeof reportRange>;

export function reportQueryFromCommand(query: PreparedQuery, page = 0) {
  const { type, pond, from, to, otherPond, measurement, category, compareRange, farmOnly } = query;
  return reportQuerySchema.safeParse({ type, pondId: pond?.id, range: from && to ? { from, to } : undefined,
    ...(type === "feed_total" ? { compareRange } : {}),
    ...(type === "expense_total" ? { category, farmOnly } : {}),
    ...(type === "pond_comparison" ? { otherPondId: otherPond?.id, measurement } : {}),
    ...(type === "latest_water_reading" || type === "water_quality_history" ? { measurement } : {}),
    ...(type === "water_quality_history" || type === "activity_history" ? { page } : {}),
  }).data;
}
export const reportRequestSchema = z.strictObject({
  query: reportQuerySchema, farmId: id.optional(), conversationId: id, requestId: id, language: z.enum(["en", "te"]),
});
export const reportRowSchema = z.strictObject({
  label: z.string().min(1).max(300), value: z.number().nullable(), unit: z.enum(["kg", "inr", "inr_per_kg", "count", "ph", "mg_l", "celsius", "ppt"]).optional(),
  date: day.optional(), occurredAt: z.iso.datetime().optional(), detail: z.string().max(500).optional(),
  rank: z.enum(["highest", "lowest", "both"]).optional(),
});
const reportGroupSchema = z.strictObject({ label: z.string().min(1).max(160), rows: z.array(reportRowSchema).max(200) });
export const reportSchema = z.strictObject({
  title: z.string().min(1).max(160), farm: z.string().min(1).max(100), scope: z.string().min(1).max(200),
  range: reportRange.nullable(), rows: z.array(reportRowSchema).max(40), groups: z.array(reportGroupSchema).max(5),
  recordCount: z.number().int().nonnegative(), nextPage: z.number().int().positive().max(199).optional(),
  filter: z.string().max(36).optional(), display: z.string().max(700),
  speech: z.strictObject({ en: z.string().min(1).max(700), te: z.string().min(1).max(700) }),
});
export type FarmReport = z.infer<typeof reportSchema>;
export type ReportRow = z.infer<typeof reportRowSchema>;
export const reportErrorSchema = z.enum(["invalid", "forbidden", "authentication", "date_range", "too_broad", "limited", "network", "timeout"]);
export type ReportError = z.infer<typeof reportErrorSchema>;
export const reportResponseSchema = z.discriminatedUnion("ok", [
  z.strictObject({ ok: z.literal(true), report: reportSchema, voiceTicket: z.string().max(8000).optional(), elapsedMs: z.number().int().nonnegative() }),
  z.strictObject({ ok: z.literal(false), code: reportErrorSchema }),
]);
export class ReportFailure extends Error {
  constructor(readonly code: ReportError) { super(code); }
}
