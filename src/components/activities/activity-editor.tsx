"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Field, SelectField, TextField } from "@/components/ui/form-fields";
import { ErrorState } from "@/components/ui/screen";
import { pondName } from "@/data/app-copy";
import { authCopy } from "@/data/auth-copy";
import { useAppCopy } from "@/hooks/use-app-copy";
import { accountActivitySchema, activitySchema, expenseCategories, measurementKeys, waterKeys } from "@/lib/farm/schemas";
import { waterUnit } from "@/lib/farm/presentation";
import { useFarmStore } from "@/lib/farm/store";
import type { Activity, Pond } from "@/types/farm";

export function ActivityEditor({ activity, ponds, today, onSave, onCancel, isNew = false, submitLabel }: {
  activity: Activity; ponds: Pond[]; today: string; onSave: (activity: Activity) => boolean | Promise<boolean>; onCancel: () => void; isNew?: boolean;
  submitLabel?: string;
}) {
  const { t, language, mode } = useAppCopy();
  const { requestPending } = useFarmStore();
  const copy = authCopy[language];
  const account = mode === "account";
  const waterFields = account ? measurementKeys : waterKeys;
  const [error, setError] = useState<"pond" | "water" | "value" | "note" | "save" | null>(null);
  const failureMessage = {
    pond: t.activity.needPond, water: t.activity.needWater, value: t.activity.invalidValue,
    note: t.activity.writtenNote, save: t.common.saveError,
  };
  const requiresPond = ["feed", "water", "mortality", "medicine"].includes(activity.type);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (key: string) => String(form.get(key) ?? "").trim();
    const numeric = (key: string) => text(key) === "" ? undefined : Number(text(key));
    const pondId = text("pondId") || null;
    const date = text("date");
    const common = { ...activity, pondId, date, notes: text("notes"),
      cropCycleId: pondId === activity.pondId && date === activity.date ? activity.cropCycleId : undefined };
    const values = {
      feed: { kg: numeric("kg"), feedType: text("feedType") || undefined, feedingTime: text("feedingTime") || undefined },
      water: Object.fromEntries(waterFields.map((key) => [key, numeric(key)])),
      expense: { inr: numeric("inr"), category: text("category") },
      mortality: { count: numeric("count"), suspectedReason: text("suspectedReason") || undefined },
      medicine: { product: text("product"), dose: text("dose"), quantity: numeric("quantity"),
        unit: text("unit") || undefined, purpose: text("purpose") || undefined },
      sales: { inr: numeric("inr"), kg: numeric("kg"), buyer: text("buyer") || undefined },
      note: {},
    };
    const validated = (account ? accountActivitySchema : activitySchema).safeParse({ ...common, ...values[activity.type] });
    if (!validated.success) {
      const path = validated.error.issues[0]?.path[0];
      setError(path === "pondId" ? "pond" : path === "water" ? "water" : path === "notes" ? "note" : "value");
      return;
    }
    if (validated.data.date > today) { setError("value"); return; }
    setError(null);
    if (!(await onSave(validated.data))) setError("save");
  }

  return (
    <form noValidate className="space-y-4" onSubmit={submit}>
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField label={t.activity.pond} name="pondId" defaultValue={activity.pondId ?? ""} required={requiresPond} error={error === "pond" ? failureMessage.pond : undefined}>
          <option value="">{requiresPond ? t.activity.needPond : t.common.farmWide}</option>
          {ponds.map((pond) => <option key={pond.id} value={pond.id}>{pondName(pond, language)}</option>)}
        </SelectField>
        <Field label={t.activity.date} name="date" type="date" defaultValue={activity.date} max={today} required />
      </div>
      {activity.type === "feed" && <>
        <Field label={t.activity.feed} name="kg" type="number" step="any" min="0" inputMode="decimal" defaultValue={isNew ? undefined : activity.kg} required />
        {account && <div className="grid gap-3 sm:grid-cols-2">
          <Field label={copy.feedType} name="feedType" defaultValue={activity.feedType} optional={t.common.optional} maxLength={100} />
          <Field label={copy.feedingTime} name="feedingTime" type="time" step="1" defaultValue={activity.feedingTime} optional={t.common.optional} />
        </div>}
      </>}
      {activity.type === "water" && <div className="grid grid-cols-2 gap-3">
        {waterFields.map((key) => <Field key={key} label={[key === "ammonia" ? copy.ammonia : t.water[key], waterUnit(key, language)].filter(Boolean).join(" · ")}
          name={key} type="number" step="any" min="0" defaultValue={activity[key]} inputMode="decimal" />)}
      </div>}
      {(activity.type === "expense" || activity.type === "sales") && <Field label={t.activity.amount} name="inr" type="number" step={account ? "0.01" : "any"} min="0" defaultValue={isNew ? undefined : activity.inr} inputMode="decimal" required />}
      {activity.type === "expense" && <SelectField label={t.activity.category} name="category" defaultValue={activity.category}>
        {expenseCategories.map((key) => <option key={key} value={key}>{t.categories[key]}</option>)}
      </SelectField>}
      {activity.type === "mortality" && <>
        <Field label={t.activity.count} name="count" type="number" min="0" step="1" inputMode="numeric" defaultValue={isNew ? undefined : activity.count} required />
        {account && <Field label={copy.reason} name="suspectedReason" defaultValue={activity.suspectedReason} optional={t.common.optional} maxLength={100} />}
      </>}
      {activity.type === "medicine" && <>
        <Field label={t.activity.product} name="product" maxLength={80} defaultValue={activity.product} required />
        {account ? <>
          <div className="grid grid-cols-2 gap-3">
            <Field label={copy.detailQuantity} name="quantity" type="number" min="0" step="any" defaultValue={activity.quantity} required />
            <Field label={copy.unit} name="unit" defaultValue={activity.unit} maxLength={30} required />
          </div>
          <Field label={copy.purpose} name="purpose" defaultValue={activity.purpose} optional={t.common.optional} maxLength={100} />
        </> : <Field label={t.activity.dose} name="dose" maxLength={100} defaultValue={activity.dose} optional={t.common.optional} />}
      </>}
      {activity.type === "sales" && <>
        <Field label={t.activity.salesKg} name="kg" type="number" step="any" min="0" defaultValue={activity.kg} inputMode="decimal" optional={account ? undefined : t.common.optional} required={account} />
        {account && <Field label={copy.buyer} name="buyer" defaultValue={activity.buyer} optional={t.common.optional} maxLength={100} />}
      </>}
      <TextField label={t.activity.notes} name="notes" rows={3} maxLength={500} defaultValue={activity.notes} required={activity.type === "note"} />
      {error && error !== "pond" && <ErrorState>{failureMessage[error]}</ErrorState>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onCancel} disabled={requestPending}>{t.common.cancel}</Button>
        <Button type="submit" disabled={requestPending} aria-busy={requestPending}>{submitLabel ?? t.common.save}</Button>
      </div>
    </form>
  );
}
