"use client";

import { Fish, ShoppingBag, Wallet, Wheat } from "lucide-react";
import { useState } from "react";

import { DateFields, PondFilter } from "@/components/activities/activity-filters";
import { MetricCard } from "@/components/dashboard/metric-card";
import { WorkspacePrompt } from "@/components/layout/farm-shell";
import { SeriesChart } from "@/components/reports/series-chart";
import { WaterChart } from "@/components/reports/water-chart";
import { SelectField } from "@/components/ui/form-fields";
import { ErrorState, PageHeader, Panel } from "@/components/ui/screen";
import { pondName } from "@/data/app-copy";
import { useAppCopy } from "@/hooks/use-app-copy";
import { useFarmDay } from "@/hooks/use-farm-day";
import { activityTotals, filterActivities } from "@/lib/farm/data";
import { moneyLabel, numberLabel, shiftDay, shortDayLabel } from "@/lib/farm/dates";
import { dailySeries, expensesByCategory, feedByPond } from "@/lib/farm/reports";
import { expenseCategories } from "@/lib/farm/schemas";
import { useFarmStore } from "@/lib/farm/store";

const ranges = { week: 7, twoWeeks: 14, month: 30 } as const;
type Range = keyof typeof ranges | "custom";

export function ReportsScreen() {
  const { t, language } = useAppCopy();
  const { workspace } = useFarmStore();
  const today = useFarmDay();
  const [range, setRange] = useState<Range>("twoWeeks");
  const [dates, setDates] = useState({ from: "", to: "" });
  const [pond, setPond] = useState("");
  if (!workspace) return <><PageHeader title={t.reports.title} /><WorkspacePrompt /></>;

  const { from, to } = range === "custom" ? dates : { from: shiftDay(today, -(ranges[range] - 1)), to: today };
  const invalid = Boolean(from && to && from > to);
  const records = invalid ? [] : filterActivities(workspace.activities, { from, to, pond });
  const totals = activityTotals(records);
  const labelDay = (date: string) => shortDayLabel(date, language);
  const kilos = (value: number) => `${numberLabel(value, language)} ${t.common.kg}`;
  const count = (value: number) => `${numberLabel(value, language)} ${t.common.shrimp}`;
  const money = (value: number) => moneyLabel(value, language);
  const display = (value: number | null, format: (value: number) => string) => value === null ? t.common.missing : format(value);
  return (
    <>
      <PageHeader title={t.reports.title} description={t.reports.intro} />
      <Panel className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <SelectField label={t.reports.dateRange} value={range} onChange={(event) => {
            const value = event.target.value as Range;
            if (value === "custom" && range !== "custom") setDates({ from, to });
            setRange(value);
          }}>
            {(["week", "twoWeeks", "month", "custom"] as const).map((key) => <option key={key} value={key}>{t.reports[key]}</option>)}
          </SelectField>
          <PondFilter value={pond} ponds={workspace.ponds} onChange={setPond} />
          {range === "custom" && <DateFields {...{ from, to }} onChange={(key, value) => setDates((previous) => ({ ...previous, [key]: value }))} />}
        </div>
        {invalid && <ErrorState>{t.common.invalidDates}</ErrorState>}
      </Panel>
      <dl className="grid grid-cols-2 gap-2.5 xl:grid-cols-4 sm:gap-4">
        <MetricCard label={t.reports.feed} value={display(totals.feed, kilos)} icon={Wheat} testId="reports-feed" />
        <MetricCard label={t.reports.expenses} value={display(totals.expenses, money)} icon={Wallet} />
        <MetricCard label={t.reports.sales} value={display(totals.sales, money)} icon={ShoppingBag} />
        <MetricCard label={t.reports.mortality} value={display(totals.mortality, count)} icon={Fish} />
      </dl>
      <p className="text-sm text-muted">{t.reports.totalsNote}</p>
      <div className="grid min-w-0 gap-4 xl:grid-cols-2">
        <SeriesChart title={t.reports.dailyFeed} data={dailySeries(records, "feed", from, to)} label={labelDay} value={kilos} />
        <SeriesChart title={t.reports.feedByPond} data={feedByPond(records, workspace.ponds.filter(({ id }) => !pond || pond === id))}
          label={(key) => {
            const item = workspace.ponds.find(({ id }) => id === key);
            return item ? pondName(item, language) : t.common.missing;
          }} value={kilos} categoryLabel={t.activity.pond} />
        <SeriesChart title={t.reports.expenseCategories} data={expensesByCategory(records)}
          label={(key) => {
            const category = expenseCategories.find((item) => item === key);
            return category ? t.categories[category] : t.common.missing;
          }} value={money} categoryLabel={t.activity.category} />
        <WaterChart activities={records} {...{ from, to }} />
        <SeriesChart title={t.reports.mortalityHistory} data={dailySeries(records, "mortality", from, to)} label={labelDay} value={count} />
      </div>
    </>
  );
}
