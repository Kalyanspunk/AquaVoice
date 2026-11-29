"use client";

import { useState } from "react";
import { ActivityEditor } from "@/components/activities/activity-editor";
import { SelectField } from "@/components/ui/form-fields";
import { useAppCopy } from "@/hooks/use-app-copy";
import { newId } from "@/lib/farm/data";
import { activityTypes } from "@/lib/farm/schemas";
import { useFarmRepository, useFarmStore } from "@/lib/farm/store";
import type { Activity, ActivityType, Pond } from "@/types/farm";

function makeDraft(type: ActivityType, id: string, date: string): Activity {
  const base = { id, date, pondId: null, notes: "", createdAt: new Date().toISOString() };
  switch (type) {
    case "feed": return { ...base, type, kg: 0 };
    case "water": return { ...base, type };
    case "expense": return { ...base, type, inr: 0, category: "other" };
    case "mortality": return { ...base, type, count: 0 };
    case "medicine": return { ...base, type, product: "", dose: "" };
    case "sales": return { ...base, type, inr: 0 };
    case "note": return { ...base, type };
  }
}

export function ManualActivity({ ponds, today, onSaved, onCancel }: { ponds: Pond[]; today: string; onSaved: () => void; onCancel: () => void }) {
  const { t } = useAppCopy();
  const repo = useFarmRepository();
  const { requestPending } = useFarmStore();
  const [id] = useState(newId);
  const [type, setType] = useState<ActivityType>(ponds.length ? "feed" : "expense");
  return <div className="space-y-4">
    <SelectField label={t.activity.type} value={type} disabled={requestPending} onChange={(event) => {
      const selected = activityTypes.find((value) => value === event.target.value);
      if (selected) setType(selected);
    }}>
      {activityTypes.map((value) => <option key={value} value={value} disabled={!ponds.length && ["feed", "water", "mortality", "medicine"].includes(value)}>{t.types[value]}</option>)}
    </SelectField>
    <ActivityEditor key={type} isNew activity={makeDraft(type, id, today)} ponds={ponds} today={today} onCancel={onCancel} onSave={async (activity) => {
      const saved = await repo.createActivity({ kind: "create", activity, source: "manual", idempotencyKey: id });
      if (saved) onSaved();
      return saved;
    }} />
  </div>;
}
