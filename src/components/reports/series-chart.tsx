"use client";

import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { EmptyState, Panel, SectionHeading } from "@/components/ui/screen";
import { useAppCopy } from "@/hooks/use-app-copy";
import { numberLabel } from "@/lib/farm/dates";
import type { Datum } from "@/lib/farm/reports";

export function SeriesChart({ title, data, label, value, kind = "bar", categoryLabel, action, description }: {
  title: string; data: Datum[]; label: (key: string) => string; value: (value: number) => string;
  kind?: "bar" | "line"; categoryLabel?: string; action?: ReactNode; description?: string;
}) {
  const { t, language } = useAppCopy();
  const Chart = kind === "line" ? LineChart : BarChart;
  const formatTick = (key: string) => {
    const formatted = label(key);
    return formatted.length > 15 ? `${formatted.slice(0, 14)}…` : formatted;
  };
  const recorded = data.filter((row) => row.value !== null).length;
  return (
    <Panel>
      <SectionHeading action={action}>{title}</SectionHeading>
      {description && <p className="mb-3 text-sm text-muted">{description}</p>}
      {recorded ? <>
        <p className="sr-only">{t.reports.chartSummary(recorded, data.length)}</p>
        <div className="h-52 min-w-0" aria-hidden="true">
          <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 240, height: 208 }}>
            <Chart data={data} accessibilityLayer={false} margin={{ left: 0, right: 8, top: 10, bottom: 0 }}>
              <CartesianGrid stroke="#d7e4e4" vertical={false} />
              <XAxis dataKey="key" tickFormatter={formatTick} minTickGap={12} tickMargin={8} tick={{ fontSize: 11, fill: "#475569" }} />
              <YAxis width={44} tickFormatter={(number) => numberLabel(Number(number), language)} tick={{ fontSize: 11, fill: "#475569" }} />
              <Tooltip labelFormatter={(key) => label(String(key))} formatter={(item) => [item == null ? t.common.missing : value(Number(item)), t.reports.value]} />
              {kind === "line"
                ? <Line dataKey="value" isAnimationActive={false} type="linear" stroke="#087f8c" strokeWidth={3} dot={{ r: 3, fill: "#087f8c" }} />
                : <Bar dataKey="value" isAnimationActive={false} fill="#087f8c" radius={[4, 4, 0, 0]} maxBarSize={38} />}
            </Chart>
          </ResponsiveContainer>
        </div>
        <details className="group mt-3 border-t border-line">
          <summary className="flex min-h-11 cursor-pointer items-center rounded-md font-semibold text-primary-dark focus-visible:outline-2 focus-visible:outline-primary">
            <ChevronDown aria-hidden="true" className="mr-2 size-4 group-open:rotate-180" />{t.reports.chartValues}<span className="sr-only"> · {title}</span>
          </summary>
          <table className="w-full table-fixed text-sm">
            <caption className="sr-only">{title}</caption>
            <thead><tr className="border-b border-line text-start text-muted"><th className="px-2 py-2 text-left" scope="col">{categoryLabel ?? t.reports.date}</th><th className="px-2 py-2 text-right" scope="col">{t.reports.value}</th></tr></thead>
            <tbody>{data.map((row) => <tr className="border-b border-line last:border-0" key={row.key}>
              <th className="break-words px-2 py-2 text-left font-medium" scope="row">{label(row.key)}</th>
              <td className="break-words px-2 py-2 text-right tabular-nums">{row.value === null ? t.common.missing : value(row.value)}</td>
            </tr>)}</tbody>
          </table>
        </details>
      </> : <EmptyState description={t.reports.noData} />}
    </Panel>
  );
}
