"use client";

import { Button } from "@/components/ui/button";
import { Field, SelectField } from "@/components/ui/form-fields";
import { ErrorState, Panel } from "@/components/ui/screen";
import { pondName } from "@/data/app-copy";
import { useAppCopy } from "@/hooks/use-app-copy";
import type { ActivityFilter } from "@/lib/farm/data";
import { activityTypes } from "@/lib/farm/schemas";
import type { ActivityType, Pond } from "@/types/farm";

export function PondFilter({ value, ponds, onChange }: { value: string; ponds: Pond[]; onChange: (value: string) => void }) {
  const { t, language } = useAppCopy();
  return (
    <SelectField label={t.activity.pond} value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">{t.common.allPonds}</option>
      <option value="farm">{t.common.farmWide}</option>
      {ponds.map((pond) => <option key={pond.id} value={pond.id}>{pondName(pond, language)}</option>)}
    </SelectField>
  );
}

export function DateFields({ from, to, onChange }: { from: string; to: string; onChange: (field: "from" | "to", value: string) => void }) {
  const { t } = useAppCopy();
  return <>
    <Field label={t.activity.from} type="date" value={from} onChange={(event) => onChange("from", event.target.value)} />
    <Field label={t.activity.to} type="date" value={to} onChange={(event) => onChange("to", event.target.value)} />
  </>;
}

export function ActivityFilters({ filter, ponds, onChange }: {
  filter: ActivityFilter & { query: string };
  ponds: Pond[];
  onChange: (value: ActivityFilter & { query: string }) => void;
}) {
  const { t } = useAppCopy();
  const { query, pond = "", type = "", from = "", to = "" } = filter;
  const invalid = from && to && from > to;
  const update = (next: Partial<typeof filter>) => onChange({ ...filter, ...next });
  return (
    <Panel className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[1.4fr_repeat(4,minmax(0,1fr))]">
        <Field label={t.activity.search} type="search" value={query} maxLength={150} placeholder={t.activity.searchHint} onChange={(event) => update({ query: event.target.value })} />
        <PondFilter value={pond} ponds={ponds} onChange={(value) => update({ pond: value })} />
        <SelectField label={t.activity.type} value={type} onChange={(event) => update({ type: event.target.value as ActivityType | "" })}>
          <option value="">{t.common.allTypes}</option>
          {activityTypes.map((value) => <option key={value} value={value}>{t.types[value]}</option>)}
        </SelectField>
        <DateFields {...{ from, to }} onChange={(key, value) => update({ [key]: value })} />
      </div>
      {invalid && <ErrorState>{t.common.invalidDates}</ErrorState>}
      {Boolean(query || pond || type || from || to) && <Button variant="ghost" size="sm" onClick={() => onChange({ query: "" })}>{t.common.clear}</Button>}
    </Panel>
  );
}
