import { appCopy, pondName } from "@/data/app-copy";
import { reportCopy, type ReportUnit } from "@/data/report-copy";
import { activityTotals, latestWater, sortedActivities } from "@/lib/farm/data";
import { dateLabel, farmTimeLabel, moneyLabel, numberLabel } from "@/lib/farm/dates";
import { activitySummary, waterLabel, type WaterKey } from "@/lib/farm/presentation";
import { dailySeries, expensesByCategory, feedByPond, fromPaise, toPaise, type Datum } from "@/lib/farm/reports";
import { expenseCategories, measurementKeys } from "@/lib/farm/schemas";
import type { Activity } from "@/types/farm";
import type { WelcomeLanguage } from "@/types/localization";
import { type FarmReport, type ReportQuery, type ReportRange, type ReportRow } from "./contracts";

export const reportPageSize = 20;
const waterUnits: Record<WaterKey, ReportUnit> = { ph: "ph", oxygen: "mg_l", temperature: "celsius", salinity: "ppt", ammonia: "mg_l" };
type Pond = { id: string; name: string; active: boolean };
type Input = { farm: string; ponds: Pond[]; records: Activity[]; comparison?: Activity[] };

export function reportDate(range: ReportRange | null, language: WelcomeLanguage) {
  if (!range) return reportCopy[language].latest;
  return range.from === range.to ? dateLabel(range.from, language) : dateLabel(range.from, language) + " – " + dateLabel(range.to, language);
}

export function formatReportValue(row: ReportRow, language: WelcomeLanguage) {
  if (row.value === null) return reportCopy[language].unavailable;
  if (row.unit === "inr") return moneyLabel(row.value, language);
  return [numberLabel(row.value, language), row.unit ? reportCopy[language].units[row.unit] : ""].filter(Boolean).join(" ");
}

function withRanks(rows: ReportRow[]): ReportRow[] {
  const values = rows.flatMap(({ value }) => value === null ? [] : [value]);
  const highest = Math.max(...values);
  const lowest = Math.min(...values);
  const equal = (a: number, b: number) => Math.abs(a - b) <= Number.EPSILON * 4 * Math.max(Math.abs(a), Math.abs(b));
  return rows.map(row => {
    if (row.value === null) return row;
    if (equal(row.value, highest)) return { ...row, rank: equal(highest, lowest) ? "both" : "highest" };
    if (equal(row.value, lowest)) return { ...row, rank: "lowest" };
    return row;
  });
}

function build(query: ReportQuery, { farm, ponds, records, comparison }: Input, language: WelcomeLanguage): {
  structured: Omit<FarmReport, "speech">; spoken: string;
} {
  const copy = reportCopy[language];
  const name = (id: string | null) => {
    const pond = ponds.find(p => p.id === id);
    return pond ? pondName(pond, language) : copy.labels.farm;
  };
  const scope = query.type === "pond_comparison" ? name(query.pondId) + " / " + name(query.otherPondId)
    : query.pondId ? name(query.pondId) : query.type === "expense_total" && query.farmOnly ? copy.labels.farm : copy.scope;
  const range = query.range ?? null;
  const totals = activityTotals(records);
  const metric = (label: string, value: number | null, unit: ReportUnit): ReportRow => ({ label, value, unit });
  const datum = (item: Datum, label: string, unit: ReportUnit) => metric(label, item.value, unit);
  const feed = metric(copy.labels.feed, totals.feed, "kg");
  const expenses = metric(copy.labels.expenses, totals.expenses, "inr");
  const mortality = metric(copy.labels.mortality, totals.mortality, "count");
  const revenue = metric(copy.labels.sales, totals.sales, "inr");
  const sales = records.filter(row => row.type === "sales");
  const salesKg = sales.length && sales.every(row => row.kg !== undefined) ? sales.reduce((sum, row) => sum + (row.kg ?? 0), 0) : null;
  const net = totals.sales !== null && totals.expenses !== null ? fromPaise(toPaise(totals.sales) - toPaise(totals.expenses)) : null;
  const latest = (source: Activity[], keys: readonly WaterKey[], prefix = "") => latestWater(source, keys).map(reading => {
    const label = !query.pondId && reading.pondId ? name(reading.pondId) + " · " : prefix;
    return { ...metric(label + waterLabel(reading.key, language), reading.value ?? null, waterUnits[reading.key]),
      date: reading.date, occurredAt: reading.occurredAt };
  });
  const chosenPonds = ponds.filter(pond => !query.pondId || pond.id === query.pondId);
  const feedGroups = () => withRanks(feedByPond(records, chosenPonds).map(item => datum(item, name(item.key), "kg")));
  const expenseGroups = () => withRanks(expensesByCategory(records).map(item => {
    const category = expenseCategories.find(key => key === item.key);
    return datum(item, category ? appCopy[language].categories[category] : copy.labels.expenses, "inr");
  }));
  const count = metric(copy.labels.count, totals.count, "count");
  const groups: FarmReport["groups"] = [];
  let rows: ReportRow[] = [];
  let recordCount = records.length;
  let nextPage: number | undefined;
  const keys = "measurement" in query && query.measurement ? [query.measurement] : measurementKeys;
  switch (query.type) {
    case "feed_total": {
      rows = [feed];
      if (range) groups.push({ label: copy.groups.days, rows: dailySeries(records, "feed", range.from, range.to)
        .map(item => ({ ...datum(item, dateLabel(item.key, language), "kg"), date: item.key })) });
      if (query.compareRange && comparison) {
        const previous = activityTotals(comparison).feed;
        rows.push(metric(reportDate(query.compareRange, language), previous, "kg"),
          metric(copy.labels.delta, totals.feed === null || previous === null ? null : totals.feed - previous, "kg"));
        recordCount += comparison.length;
      }
      break;
    }
    case "feed_by_pond": rows = [feed]; groups.push({ label: copy.groups.ponds, rows: feedGroups() }); break;
    case "expense_total":
    case "expense_by_category": {
      if (query.type === "expense_total" && query.category) expenses.label = appCopy[language].categories[query.category];
      rows = [expenses];
      groups.push({ label: copy.groups.categories, rows: expenseGroups() });
      const scopes = query.type === "expense_total" && query.farmOnly ? [null] : [...chosenPonds.map(({ id }) => id), ...(query.pondId ? [] : [null])];
      groups.push({ label: copy.groups.ponds, rows: scopes.slice(0, 200).map(id => metric(name(id), activityTotals(records.filter(row => row.pondId === id)).expenses, "inr")) });
      break;
    }
    case "latest_water_reading": rows = latest(records, keys); break;
    case "activity_history":
    case "water_quality_history": {
      const page = query.page ?? 0;
      const start = page * reportPageSize;
      const pageRecords = sortedActivities(records).slice(start, start + reportPageSize);
      nextPage = page < 199 && records.length > start + reportPageSize ? page + 1 : undefined;
      groups.push({ label: copy.groups.entries, rows: pageRecords.flatMap(entry => {
        const time = { date: entry.date, occurredAt: entry.timeSpecified ? entry.occurredAt : undefined };
        if (entry.type === "water" && query.type === "water_quality_history") return keys.flatMap(key => entry[key] === undefined ? [] : [
          { ...metric(waterLabel(key, language), entry[key], waterUnits[key]), ...time },
        ]);
        return [{ label: appCopy[language].types[entry.type], value: null, ...time,
          detail: ((query.pondId ? "" : name(entry.pondId) + " · ") + activitySummary(entry, language)).slice(0, 500) }];
      }) });
      rows = [count];
      break;
    }
    case "mortality_total": rows = [mortality]; if (range) groups.push({ label: copy.groups.days,
      rows: dailySeries(records, "mortality", range.from, range.to).map(item => ({ ...datum(item, dateLabel(item.key, language), "count"), date: item.key })) }); break;
    case "sales_total": rows = [revenue, metric(copy.labels.quantity, salesKg, "kg"), metric(copy.labels.price,
      salesKg !== null && salesKg > 0 && totals.sales !== null ? totals.sales / salesKg : null, "inr_per_kg")]; break;
    case "pond_comparison": {
      const measurement = query.measurement;
      rows = measurement ? [query.pondId, query.otherPondId].flatMap(id =>
        latest(records.filter(row => row.pondId === id), [measurement], name(id) + " · "))
        : withRanks([query.pondId, query.otherPondId].map(id => metric(name(id), activityTotals(records.filter(row => row.pondId === id)).feed, "kg")));
      break;
    }
    case "farm_summary": case "pond_summary": case "daily_summary": case "weekly_summary": case "monthly_summary":
      rows = [feed, expenses, mortality, revenue, metric(copy.labels.quantity, salesKg, "kg"), metric(copy.labels.net, net, "inr"), count,
        metric(copy.labels.active, chosenPonds.filter(p => p.active).length, "count")];
      groups.push({ label: copy.groups.water, rows: latest(records, measurementKeys) });
      break;
  }
  const title = copy.titles[query.type];
  const period = reportDate(range, language);
  const available = rows.filter(row => row.value !== null);
  const spokenValue = (row: ReportRow) => [row.label, row.value === null ? copy.unavailable : numberLabel(row.value, language),
    row.value !== null && row.unit ? copy.spokenUnits[row.unit] : "", row.date ? dateLabel(row.date, language) : "",
    row.occurredAt ? farmTimeLabel(row.occurredAt, language) : ""].filter(Boolean).join(" ");
  const ranked = ["feed_by_pond", "expense_by_category"].includes(query.type) ? (groups[0]?.rows ?? [])
    .flatMap(row => row.rank ? [{ ...row, label: copy.rank[row.rank] + ": " + row.label }] : []) : [];
  const summaryRows = query.type === "latest_water_reading" || query.type === "pond_comparison" ? rows : [...available, ...ranked].slice(0, 5);
  function summarize(format: (row: ReportRow) => string) {
    if (!recordCount) return copy.noRecords(scope, period);
    let message = scope + ", " + period + ".";
    for (const row of summaryRows) {
      const sentence = " " + format(row) + ".";
      if (message.length + sentence.length > 680) break;
      message += sentence;
    }
    return message;
  }
  return { structured: { title, farm, scope, range, rows, groups, recordCount, nextPage,
    filter: query.pondId ?? (query.type === "expense_total" && query.farmOnly ? "farm" : undefined),
    display: summarize(row => row.label + " " + formatReportValue(row, language)) },
  spoken: summarize(spokenValue) };
}

export function buildReport(query: ReportQuery, input: Input, language: WelcomeLanguage): FarmReport {
  const english = build(query, input, "en");
  const telugu = build(query, input, "te");
  return { ...(language === "te" ? telugu : english).structured, speech: { en: english.spoken, te: telugu.spoken } };
}
