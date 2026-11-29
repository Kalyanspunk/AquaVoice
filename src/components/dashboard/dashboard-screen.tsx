"use client";

import { CalendarDays, ClipboardList, Mic, Waves, Wheat, Wallet } from "lucide-react";
import Link from "next/link";

import { ActivityCard } from "@/components/activities/activity-card";
import { MetricCard } from "@/components/dashboard/metric-card";
import { WorkspacePrompt } from "@/components/layout/farm-shell";
import { PondCard } from "@/components/ponds/pond-card";
import { Button } from "@/components/ui/button";
import { EmptyState, PageHeader, SectionHeading } from "@/components/ui/screen";
import { useAppCopy } from "@/hooks/use-app-copy";
import { useFarmDay } from "@/hooks/use-farm-day";
import { dashboardMetrics, sortedActivities } from "@/lib/farm/data";
import { dateLabel, moneyLabel, numberLabel } from "@/lib/farm/dates";
import { useFarmStore } from "@/lib/farm/store";
import { authCopy } from "@/data/auth-copy";

export function DashboardScreen() {
  const { t, language, farmHref, mode } = useAppCopy();
  const { workspace } = useFarmStore();
  const today = useFarmDay();
  if (!workspace) return <><PageHeader title={t.dashboard.title} /><WorkspacePrompt /></>;
  const { farm, profile, ponds, activities } = workspace;
  const totals = dashboardMetrics(workspace, today);
  const recent = sortedActivities(activities).slice(0, 5);
  return (
    <>
      <PageHeader title={t.dashboard.greeting(profile.name)} description={farm.name} action={
        <p className="flex items-center gap-2 text-sm font-semibold text-muted">
          <CalendarDays className="size-4" aria-hidden="true" />
          <time dateTime={today} aria-label={t.dashboard.date}>{dateLabel(today, language, "full")}</time>
        </p>
      } />
      <section className="flex flex-wrap items-center justify-between gap-5 rounded-2xl bg-[#07515c] p-5 text-white sm:p-7">
        <div className="max-w-lg">
          <h2 className="text-2xl font-extrabold leading-snug sm:text-3xl">{t.dashboard.speakTitle}</h2>
          <p className="mt-2 leading-relaxed text-teal-50/90">{mode === "account" ? authCopy[language].accountAssistant : t.dashboard.speakHint}</p>
        </div>
        <Button asChild className="bg-white text-primary-dark hover:bg-wash">
          <Link href={farmHref("/assistant")}><Mic className="size-5 shrink-0" aria-hidden="true" />{t.dashboard.speak}</Link>
        </Button>
      </section>
      <dl className="grid grid-cols-2 gap-2.5 xl:grid-cols-4 sm:gap-4">
        <MetricCard label={t.dashboard.dailyFeed} icon={Wheat} testId="dashboard-feed" value={totals.feed === null ? t.common.missing : `${numberLabel(totals.feed, language)} ${t.common.kg}`} />
        <MetricCard label={t.dashboard.activePonds} icon={Waves} value={numberLabel(totals.activePonds, language)} />
        <MetricCard label={t.dashboard.expenses} icon={Wallet} value={totals.expenses === null ? t.common.missing : moneyLabel(totals.expenses, language)} />
        <MetricCard label={t.dashboard.activities} icon={ClipboardList} value={numberLabel(totals.count, language)} />
      </dl>
      <section>
        <SectionHeading action={<Button variant="ghost" size="sm" asChild><Link href={farmHref("/ponds")}>{t.common.viewAll}</Link></Button>}>{t.dashboard.ponds}</SectionHeading>
        {ponds.length ? <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {ponds.slice(0, 3).map((pond) => <PondCard key={pond.id} compact {...{ pond, activities, today }} />)}
        </div> : <EmptyState description={t.dashboard.noPonds} icon={Waves} action={<Button asChild><Link href={farmHref("/ponds")}>{t.pond.add}</Link></Button>} />}
      </section>
      <section>
        <SectionHeading action={<Button variant="ghost" size="sm" asChild><Link href={farmHref("/activities")}>{t.common.viewAll}</Link></Button>}>{t.dashboard.recent}</SectionHeading>
        {recent.length ? <div className="grid gap-2">
          {recent.map((entry) => <ActivityCard key={entry.id} {...{ entry, ponds }} />)}
        </div> : <EmptyState description={t.dashboard.noActivities} />}
      </section>
      <Button variant="secondary" asChild><Link href={farmHref("/reports")}>{t.dashboard.reports}</Link></Button>
    </>
  );
}
