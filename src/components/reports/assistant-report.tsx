"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { ErrorState, Panel, SectionHeading } from "@/components/ui/screen";
import { reportCopy } from "@/data/report-copy";
import { useAppCopy } from "@/hooks/use-app-copy";
import { dateLabel, farmTimeLabel, numberLabel } from "@/lib/farm/dates";
import type { useFarmReport, ReportTurn } from "@/hooks/use-farm-report";
import type { FarmReport, ReportRow } from "@/lib/queries/contracts";
import { formatReportValue, reportDate } from "@/lib/queries/report";

function Metrics({ rows }: { rows: ReportRow[] }) {
  const { language } = useAppCopy();
  const copy = reportCopy[language];
  return <dl className="grid gap-2 sm:grid-cols-2">
    {rows.map((row, index) => <div key={row.label + index} className="min-w-0 rounded-lg bg-wash px-3 py-2">
      <dt className="break-words text-sm text-muted">{row.label}</dt>
      <dd className="break-words font-semibold">{row.detail ?? formatReportValue(row, language)}</dd>
      {row.date && <dd className="text-sm text-muted"><time dateTime={row.occurredAt ?? row.date}>{dateLabel(row.date, language)}{row.occurredAt ? " · " + farmTimeLabel(row.occurredAt, language) : ""}</time></dd>}
      {row.rank && <dd className="text-sm text-muted">{copy.rank[row.rank]}</dd>}
    </div>)}
  </dl>;
}

export function ReportCard({ report, question, audio, children, link }: {
  report: FarmReport; question?: string; audio?: ReactNode; children?: ReactNode; link?: string;
}) {
  const { language } = useAppCopy();
  const copy = reportCopy[language];
  return <Panel className="min-w-0 space-y-3">
    {question && <p className="break-words text-sm text-muted"><span className="sr-only">{copy.question}. </span>{question}</p>}
    <SectionHeading>{report.title}</SectionHeading>
    <p className="break-words text-sm text-muted">{report.farm} · {report.scope} · {reportDate(report.range, language)}</p>
    {audio ?? <p role="status" className="break-words">{report.display}</p>}
    <Metrics rows={report.rows} />
    {report.groups.map(({ label, rows }) => rows.length > 0 && <details key={label} className="rounded-lg border border-line px-3 pb-2">
      <summary className="flex min-h-11 cursor-pointer items-center font-semibold">{label}</summary><Metrics rows={rows} />
    </details>)}
    <div className="flex flex-wrap gap-2">
      {link && <Button asChild variant="secondary"><Link href={link}>{copy.view}</Link></Button>}
      {children}
    </div>
  </Panel>;
}

export function AssistantReport({ turn, state, audio }: { turn: ReportTurn; state: ReturnType<typeof useFarmReport>; audio?: ReactNode }) {
  const { language, farmHref } = useAppCopy();
  const copy = reportCopy[language];
  if (state.loading) return <Panel><p role="status">{copy.loading}</p></Panel>;
  if (state.error) return <Panel className="space-y-3"><ErrorState>{copy.errors[state.error]}</ErrorState>
    {!["authentication", "forbidden", "date_range", "invalid", "too_broad"].includes(state.error) &&
      <Button onClick={() => state.setPage(state.page)}>{copy.retry}</Button>}</Panel>;
  if (!state.result) return null;
  const { report } = state.result;
  const filters = new URLSearchParams();
  const dates = report.range ?? (() => {
    const recorded = report.rows.flatMap(row => row.date ? [row.date] : []).sort();
    return recorded[0] ? { from: recorded[0], to: recorded.at(-1)! } : null;
  })();
  if (dates) { filters.set("from", dates.from); filters.set("to", dates.to); }
  if (report.filter) filters.set("pond", report.filter);
  if (turn.query.otherPond) filters.set("otherPond", turn.query.otherPond.id);
  if (turn.query.category) filters.set("category", turn.query.category);
  return <ReportCard report={report} question={turn.question} audio={audio} link={farmHref("/reports?" + filters)}>
    {state.page > 0 && <Button variant="ghost" onClick={() => state.setPage(state.page - 1)}>{copy.previous}</Button>}
    {report.nextPage !== undefined && <Button variant="ghost" onClick={() => state.setPage(report.nextPage!)}>{copy.more}</Button>}
    <span className="self-center text-sm text-muted">{copy.count(numberLabel(report.recordCount, language))}</span>
  </ReportCard>;
}
