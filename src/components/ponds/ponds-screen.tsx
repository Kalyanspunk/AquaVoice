"use client";

import { Mic, Plus, Waves } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { ActivityCard } from "@/components/activities/activity-card";
import { WorkspacePrompt } from "@/components/layout/farm-shell";
import { blankPond, pondDraft, PondFields, validatePond } from "@/components/ponds/farm-fields";
import { PondCard, PondStats, WaterMetrics } from "@/components/ponds/pond-card";
import { SeriesChart } from "@/components/reports/series-chart";
import { WaterChart } from "@/components/reports/water-chart";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState, ErrorState, PageHeader, Panel, SectionHeading } from "@/components/ui/screen";
import { pondName } from "@/data/app-copy";
import { useAppCopy } from "@/hooks/use-app-copy";
import { useFarmDay } from "@/hooks/use-farm-day";
import { activityTotals, filterActivities, newId, sortedActivities } from "@/lib/farm/data";
import { numberLabel, shiftDay, shortDayLabel } from "@/lib/farm/dates";
import { dailySeries } from "@/lib/farm/reports";
import { useFarmRepository, useFarmStore } from "@/lib/farm/store";
import type { Pond } from "@/types/farm";

function PondEditor({ pond, today, onClose }: { pond?: Pond; today: string; onClose: () => void }) {
  const { t } = useAppCopy();
  const repository = useFarmRepository();
  const { requestPending } = useFarmStore();
  const [id] = useState(() => pond?.id ?? newId());
  const [draft, setDraft] = useState(() => pond ? pondDraft(pond) : blankPond);
  const [errors, setErrors] = useState({});
  const [saveError, setSaveError] = useState(false);
  return (
    <Dialog title={pond ? t.pond.edit : t.pond.add} onClose={onClose}>
      <form noValidate className="space-y-4" onSubmit={async (event) => {
        event.preventDefault();
        const parsed = validatePond(draft, today);
        if (!parsed.ok) { setErrors(parsed.errors); return; }
        const entry = { ...pond, ...parsed.pond, id, crop: { ...pond?.crop, ...parsed.pond.crop,
          status: pond?.crop.status === "planned" && parsed.pond.crop.stockedOn ? "active" as const :
            pond?.crop.status === "active" && !parsed.pond.crop.stockedOn ? "planned" as const : pond?.crop.status } };
        if (await repository.savePond(entry)) onClose();
        else setSaveError(true);
      }}>
        <PondFields {...{ draft, errors, today }} onChange={setDraft} />
        {saveError && <ErrorState>{t.common.saveError}</ErrorState>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>{t.common.cancel}</Button>
          <Button type="submit" disabled={requestPending} aria-busy={requestPending}>{t.common.save}</Button>
        </div>
      </form>
    </Dialog>
  );
}

export function PondsScreen() {
  const { t } = useAppCopy();
  const { data, workspace } = useFarmStore();
  const today = useFarmDay();
  const [dialog, setDialog] = useState<"add" | Pond | null>(null);
  if (!workspace || !data.active) return <><PageHeader title={t.pond.title} /><WorkspacePrompt /></>;

  const { ponds, activities } = workspace;
  return (
    <>
      <PageHeader title={t.pond.title} description={t.pond.intro} action={
        <Button onClick={() => setDialog("add")}><Plus aria-hidden="true" className="size-5" />{t.pond.add}</Button>
      } />
      {ponds.length ? <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {ponds.map((pond) => <PondCard key={pond.id} {...{ pond, activities, today }} onEdit={() => setDialog(pond)} />)}
      </div> : <EmptyState title={t.pond.none} description={t.dashboard.noPonds} icon={Waves} />}
      {dialog && <PondEditor pond={dialog === "add" ? undefined : dialog} today={today} onClose={() => setDialog(null)} />}
    </>
  );
}

export function PondDetailScreen({ id }: { id: string }) {
  const { t, language, farmHref } = useAppCopy();
  const { data, workspace } = useFarmStore();
  const today = useFarmDay();
  const [edit, setEdit] = useState(false);
  const pond = workspace?.ponds.find((item) => item.id === id);
  if (!workspace || !data.active) return <><PageHeader title={t.pond.title} /><WorkspacePrompt /></>;
  if (!pond) return <><PageHeader title={t.pond.title} /><EmptyState icon={Waves} description={t.pond.noPond} action={<Button asChild><Link href={farmHref("/ponds")}>{t.pond.back}</Link></Button>} /></>;

  const ponds = workspace.ponds;
  const activities = filterActivities(workspace.activities, { pond: id });
  const recent = sortedActivities(activities);
  const from = shiftDay(today, -13);
  const period = filterActivities(activities, { from, to: today });
  const feed = activityTotals(filterActivities(activities, { from: today, to: today })).feed;
  const feedEntries = recent.filter(({ type }) => type === "feed").slice(0, 5);
  return (
    <>
      <Button asChild variant="ghost" size="sm"><Link href={farmHref("/ponds")}>{t.pond.back}</Link></Button>
      <PageHeader title={pondName(pond, language)} description={pond.crop.species ? t.species[pond.crop.species] : t.common.missing} action={
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setEdit(true)} variant="secondary">{t.pond.edit}</Button>
          <Button asChild><Link href={farmHref(`/assistant?pond=${encodeURIComponent(id)}`)}><Mic className="size-5" aria-hidden="true" />{t.pond.record}</Link></Button>
        </div>
      } />
      <div className="grid min-w-0 gap-4 lg:grid-cols-2">
        <Panel><PondStats {...{ pond, today, feed }} /></Panel>
        <Panel><SectionHeading>{t.pond.readings}</SectionHeading><WaterMetrics activities={activities} showDates /></Panel>
        <SeriesChart title={t.reports.dailyFeed} data={dailySeries(period, "feed", from, today)}
          label={(date) => shortDayLabel(date, language)} value={(value) => `${numberLabel(value, language)} ${t.common.kg}`} />
        <WaterChart activities={period} {...{ from }} to={today} />
        <Panel>
          <SectionHeading>{t.pond.feedHistory}</SectionHeading>
          {feedEntries.length ? <div className="grid gap-2">{feedEntries.map((entry) => <ActivityCard key={entry.id} {...{ entry, ponds }} />)}</div>
            : <EmptyState description={t.pond.noRecords} />}
        </Panel>
        <Panel>
          <SectionHeading>{t.pond.recent}</SectionHeading>
          {recent.length ? <div className="grid gap-2">{recent.slice(0, 5).map((entry) => <ActivityCard key={entry.id} {...{ entry, ponds }} />)}</div>
            : <EmptyState description={t.pond.noRecords} />}
        </Panel>
      </div>
      {edit && <PondEditor {...{ pond, today }} onClose={() => setEdit(false)} />}
    </>
  );
}
