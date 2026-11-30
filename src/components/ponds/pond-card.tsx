"use client";

import { Waves } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/screen";
import { pondName } from "@/data/app-copy";
import { useAppCopy } from "@/hooks/use-app-copy";
import { activityTotals, filterActivities, latestWater } from "@/lib/farm/data";
import { dateLabel, daysOfCulture, farmTimeLabel, numberLabel } from "@/lib/farm/dates";
import { waterLabel, waterValue } from "@/lib/farm/presentation";
import { measurementKeys } from "@/lib/farm/schemas";
import type { Activity, Pond } from "@/types/farm";

export function WaterMetrics({ activities, showDates = false }: { activities: Activity[]; showDates?: boolean }) {
  const { language, mode } = useAppCopy();
  return (
    <dl className="grid grid-cols-2 gap-2">
      {latestWater(activities, mode === "account" ? measurementKeys : undefined).map(({ key, value, date, occurredAt }) => (
        <div key={key} className="min-w-0 rounded-lg bg-background p-2.5">
          <dt className="break-words text-sm text-muted">{waterLabel(key, language)}</dt>
          <dd className="break-words text-sm font-bold tabular-nums">{waterValue(key, value, language)}</dd>
          {showDates && date && <dd className="text-xs text-muted"><time dateTime={occurredAt ?? date}>
            {dateLabel(date, language)}{occurredAt && " · " + farmTimeLabel(occurredAt, language)}
          </time></dd>}
        </div>
      ))}
    </dl>
  );
}

export function PondStats({ pond, feed, today, compact = false }: { pond: Pond; feed: number | null; today: string; compact?: boolean }) {
  const { t, language } = useAppCopy();
  const culture = daysOfCulture(pond.crop.stockedOn, today);
  const facts = [
    [t.pond.feedToday, feed === null ? t.common.missing : `${numberLabel(feed, language)} ${t.common.kg}`],
    [t.pond.culture, culture === null ? t.common.missing : `${numberLabel(culture, language)} ${t.common.days}`],
    [t.pond.acres, pond.acres === undefined ? t.common.missing : `${numberLabel(pond.acres, language)} ${t.common.acres}`],
    [t.pond.stocked, pond.crop.stockedOn ? dateLabel(pond.crop.stockedOn, language) : t.common.missing],
  ];
  return (
    <dl className="grid grid-cols-2 gap-x-3 gap-y-2">
      {(compact ? facts.slice(0, 2) : facts).map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="break-words text-sm text-muted">{label}</dt>
          <dd className="break-words text-sm font-extrabold tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function PondCard({ pond, activities, today, compact = false, onEdit }: {
  pond: Pond; activities: Activity[]; today: string; compact?: boolean; onEdit?: () => void;
}) {
  const { t, language, farmHref } = useAppCopy();
  const name = pondName(pond, language);
  const records = filterActivities(activities, { pond: pond.id });
  const { feed } = activityTotals(filterActivities(records, { from: today, to: today }));
  return (
    <Panel className="flex flex-col gap-4" data-testid="pond-card">
      <div className="flex items-start gap-2.5">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-wash text-primary-dark"><Waves className="size-5" aria-hidden="true" /></span>
        <div className="min-w-0">
          <h3 className="break-words text-lg font-extrabold">{name}</h3>
          <p className="text-sm text-muted">{pond.crop.species ? t.species[pond.crop.species] : t.common.missing}</p>
        </div>
      </div>
      <PondStats {...{ pond, today, feed, compact }} />
      {!compact && <WaterMetrics activities={records} />}
      <div className="mt-auto flex flex-wrap gap-2">
        <Button asChild variant="secondary" size="sm"><Link aria-label={`${t.common.view}: ${name}`} href={farmHref(`/ponds/${pond.id}`)}>{t.common.view}</Link></Button>
        {onEdit && <Button type="button" variant="ghost" size="sm" onClick={onEdit} aria-label={`${t.pond.edit}: ${name}`}>{t.common.edit}</Button>}
      </div>
    </Panel>
  );
}
