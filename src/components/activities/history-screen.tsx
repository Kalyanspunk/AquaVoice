"use client";

import Link from "next/link";
import { useState } from "react";

import { ActivityCard } from "@/components/activities/activity-card";
import { ActivityEditor } from "@/components/activities/activity-editor";
import { ActivityFilters } from "@/components/activities/activity-filters";
import { ManualActivity } from "@/components/activities/manual-activity";
import { WorkspacePrompt } from "@/components/layout/farm-shell";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { EmptyState, PageHeader } from "@/components/ui/screen";
import { pondName } from "@/data/app-copy";
import { authCopy } from "@/data/auth-copy";
import { useAppCopy } from "@/hooks/use-app-copy";
import { useFarmDay } from "@/hooks/use-farm-day";
import { filterActivities, sortedActivities, type ActivityFilter } from "@/lib/farm/data";
import { dateLabel } from "@/lib/farm/dates";
import { activitySummary } from "@/lib/farm/presentation";
import { useFarmRepository, useFarmStore } from "@/lib/farm/store";
import type { Activity } from "@/types/farm";

export function HistoryScreen({ activityId }: { activityId?: string } = {}) {
  const { t, language, mode, farmHref } = useAppCopy();
  const { data, workspace, requestPending } = useFarmStore();
  const repo = useFarmRepository();
  const copy = authCopy[language];
  const today = useFarmDay();
  const [filter, setFilter] = useState<ActivityFilter & { query: string }>({ query: "" });
  const [dialog, setDialog] = useState<{ kind: "details" | "edit" | "delete"; id: string } | null>(
    () => activityId ? { kind: "details", id: activityId } : null,
  );
  const [notice, setNotice] = useState<"updated" | "removed" | "created" | null>(null);
  const [adding, setAdding] = useState(false);
  const [deleteFailed, setDeleteFailed] = useState(false);
  if (!workspace || !data.active) return <><PageHeader title={t.activity.title} /><WorkspacePrompt /></>;

  const { ponds, activities } = workspace;
  const query = filter.query.trim().toLocaleLowerCase(language);
  const records = sortedActivities(filterActivities(activities, filter)).filter((entry) => {
    const pond = ponds.find(({ id }) => entry.pondId === id);
    const fields = [
      entry.notes, entry.date, t.types[entry.type], activitySummary(entry, language),
      pond?.name ?? t.common.farmWide, pond ? pondName(pond, language) : "",
    ];
    return fields.some((value) => value.toLocaleLowerCase(language).includes(query));
  });
  const groups = new Map<string, Activity[]>();
  for (const entry of records) {
    const group = groups.get(entry.date) ?? [];
    group.push(entry);
    groups.set(entry.date, group);
  }
  const selected = dialog ? activities.find(({ id }) => id === dialog.id) : undefined;
  const closeDialog = () => setDialog(null);
  return (
    <>
      <PageHeader title={t.activity.title} description={t.activity.intro} action={mode === "account" &&
        <Button onClick={() => setAdding(true)}>{copy.addActivity}</Button>} />
      <ActivityFilters ponds={ponds} filter={filter} onChange={setFilter} />
      <div className="flex flex-wrap justify-between gap-2 text-sm text-muted">
        <p aria-live="polite">{t.activity.result(records.length)}</p>
        {notice && <p role="status" className="font-bold text-primary-dark">{notice === "created" ? copy.activityCreated : t.activity[notice]}</p>}
      </div>
      {records.length ? (
        <div className="grid gap-5">
          {Array.from(groups, ([day, entries]) => <section key={day} className="grid gap-2">
            <h2 className="font-extrabold">{day === today ? t.common.today : dateLabel(day, language, "full")}</h2>
            {entries.map((entry) => <ActivityCard key={entry.id} {...{ entry, ponds }} showDate={false}
              actions={<Button variant="ghost" size="sm" onClick={() => setDialog({ kind: "details", id: entry.id })}>{t.common.view}</Button>} />)}
          </section>)}
        </div>
      ) : (
        <EmptyState title={t.activity.none} description={activities.length ? t.activity.noMatches : mode === "account" ? copy.noActivities : t.activity.noRecords}
          action={activities.length === 0 && mode === "local" && <Button asChild><Link href={farmHref("/assistant")}>{t.nav.assistant}</Link></Button>} />
      )}
      {adding && <Dialog title={copy.manual} onClose={() => { if (!requestPending) setAdding(false); }}>
        <ManualActivity ponds={ponds} today={today} onCancel={() => setAdding(false)} onSaved={() => { setNotice("created"); setAdding(false); }} />
      </Dialog>}
      {selected && dialog?.kind === "details" && <Dialog title={t.activity.details} onClose={closeDialog}>
        <ActivityCard entry={selected} ponds={ponds} showDetails />
        {selected.type !== "note" && selected.notes && <p className="mt-3 break-words text-muted">{selected.notes}</p>}
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={() => setDialog({ kind: "edit", id: selected.id })}>{t.activity.edit}</Button>
          <Button variant="ghost" className="text-red-800 hover:bg-red-50" onClick={() => { setDeleteFailed(false); setDialog({ kind: "delete", id: selected.id }); }}>{t.activity.delete}</Button>
        </div>
      </Dialog>}
      {selected && dialog?.kind === "edit" && <Dialog title={t.activity.edit} onClose={closeDialog}>
        <ActivityEditor activity={selected} ponds={ponds} today={today} onCancel={closeDialog} onSave={async (entry) => {
          const saved = await repo.editActivity(entry);
          if (saved) { setNotice("updated"); closeDialog(); }
          return saved;
        }} />
      </Dialog>}
      {selected && dialog?.kind === "delete" && <ConfirmDialog title={t.activity.delete} description={t.activity.deleteBody}
        confirmLabel={t.common.delete} pending={requestPending} error={deleteFailed ? copy.actionError : undefined} onClose={closeDialog} onConfirm={async () => {
          if (await repo.deleteActivity(selected.id)) { setNotice("removed"); closeDialog(); }
          else setDeleteFailed(true);
        }} />}
    </>
  );
}
