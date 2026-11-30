"use client";

import { Check, Mic } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { ActivityEditor } from "@/components/activities/activity-editor";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ErrorState, Panel, SectionHeading } from "@/components/ui/screen";
import { commandCopy } from "@/data/command-copy";
import { authCopy } from "@/data/auth-copy";
import { useAppCopy } from "@/hooks/use-app-copy";
import type { useCommandConversation } from "@/hooks/use-command-conversation";
import { useFarmDay } from "@/hooks/use-farm-day";
import type { ActivityPreview } from "@/lib/ai/contracts";
import { commandQuestionText } from "@/lib/ai/presentation";
import { dateLabel } from "@/lib/farm/dates";
import { waterUnit } from "@/lib/farm/presentation";
import { measurementKeys } from "@/lib/farm/schemas";
import { useFarmStore } from "@/lib/farm/store";

type Conversation = ReturnType<typeof useCommandConversation>;

function Details({ rows }: { rows: [string, string][] }) {
  return <dl className="grid gap-2 rounded-xl bg-background p-4 sm:grid-cols-2">
    {rows.map(([name, value]) => <div key={name} className="min-w-0">
      <dt className="text-sm text-muted">{name}</dt>
      <dd className="break-words font-semibold" dir="auto">{value}</dd>
    </div>)}
  </dl>;
}

function Preview({ preview }: { preview: ActivityPreview }) {
  const { language, t } = useAppCopy();
  const copy = commandCopy[language];
  const locale = language === "te" ? "te-IN" : "en-IN";
  const format = new Intl.NumberFormat(locale, { maximumFractionDigits: 9 });
  const money = new Intl.NumberFormat(locale, { style: "currency", currency: "INR", minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const { activity } = preview;
  const rows: [string, string][] = [
    [t.activity.pond, preview.pond?.name ?? t.common.farmWide],
    [t.activity.date, (preview.dateDefaulted ? copy.today + " · " : "") + dateLabel(activity.date, language)],
  ];
  const add = (label: string, value?: string) => { if (value) rows.push([label, value]); };
  if (preview.time) add(copy.fields.time, preview.time);
  switch (activity.type) {
    case "feed":
      add(copy.fields.quantity, format.format(activity.kg) + " " + t.common.kg);
      add(copy.fields.feed_type, activity.feedType);
      break;
    case "water":
      for (const key of measurementKeys) {
        if (activity[key] !== undefined) add(copy.fields[key], (format.format(activity[key]) + " " + waterUnit(key, language)).trim());
      }
      break;
    case "expense":
      add(copy.fields.amount, money.format(activity.inr));
      add(copy.fields.category, t.categories[activity.category]);
      add(copy.fields.description, activity.description);
      break;
    case "mortality":
      add(copy.fields.count, format.format(activity.count));
      add(copy.fields.reason, activity.suspectedReason);
      break;
    case "medicine":
      add(copy.fields.product, activity.product);
      if (activity.quantity !== undefined) add(copy.fields.quantity, format.format(activity.quantity) + " " + activity.unit);
      add(copy.fields.purpose, activity.purpose);
      break;
    case "sales":
      if (activity.kg !== undefined) add(copy.fields.quantity, format.format(activity.kg) + " " + t.common.kg);
      add(copy.fields.price_basis, money.format(activity.inr));
      add(copy.fields.buyer, activity.buyer);
      break;
    case "note": add(copy.fields.note, activity.notes); break;
  }
  return <><p className="font-extrabold">{t.types[activity.type]}</p><Details rows={rows} /></>;
}

export function CommandConversation({ conversation, recording, onSpeak }: {
  conversation: Conversation; recording: boolean; onSpeak: () => void;
}) {
  const { language, t } = useAppCopy();
  const { workspace } = useFarmStore();
  const today = useFarmDay();
  const copy = commandCopy[language];
  const { view, issue, working, act, retry } = conversation;
  const [editRevision, setEditRevision] = useState<number | null>(null);
  const [seconds, setSeconds] = useState(0);
  const panel = useRef<HTMLElement>(null);
  const revision = view?.revision;
  const retryAt = issue?.retryAt;
  const disabled = Boolean(working || recording || (retryAt && seconds > 0));

  useEffect(() => { if (revision !== undefined) panel.current?.focus(); }, [revision]);
  useEffect(() => {
    if (!retryAt) return;
    const update = () => setSeconds(Math.max(0, Math.ceil((retryAt - Date.now()) / 1_000)));
    const initial = window.setTimeout(update, 0);
    const id = window.setInterval(update, 1_000);
    return () => { window.clearTimeout(initial); window.clearInterval(id); };
  }, [retryAt]);

  return <div className="grid gap-3">
    {working && <p className="rounded-xl bg-wash p-4 font-bold text-primary-dark" role="status">{copy[working]}</p>}
    {issue && <ErrorState>
      <p>{copy.errors[issue.code]}</p>
      {retryAt && seconds > 0 && <p>{copy.retryDelay(seconds)}</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        {issue.canRetry && <Button size="sm" variant="secondary" onClick={retry} disabled={disabled}>{copy.retry}</Button>}
        {issue.code === "authentication" && <Button asChild size="sm" variant="secondary"><Link href="/login">{authCopy[language].login}</Link></Button>}
      </div>
    </ErrorState>}
    {view && !view.query && view.status !== "confirmed" && (view.question || view.preview || view.notice) && <Panel ref={panel} tabIndex={-1} className="grid gap-3 focus-visible:outline-2 focus-visible:outline-primary">
      {view.notice && view.notice !== "unknown" && <p role="status" className="font-semibold text-primary-dark">{copy[view.notice]}</p>}
      {view.question && <>
        <SectionHeading>{commandQuestionText(view.question, copy)}</SectionHeading>
        {view.question.ponds && view.question.ponds.length > 0 &&
          <div className="flex flex-wrap gap-2">
            {view.question.ponds.slice(0, 12).map((pond) => <Button key={pond.id} variant="secondary" disabled={disabled}
              onClick={() => void act({ type: "choose_pond", pondId: pond.id })}>{pond.name}</Button>)}
          </div>}
        <div className="flex flex-wrap gap-2">
          <Button onClick={onSpeak} disabled={disabled}><Mic aria-hidden="true" className="size-4" />
            {view.question.code === "multipleActivities" ? copy.recordOne : copy.recordAnswer}</Button>
          {view.pendingId && !view.replacing && view.question.code === "invalid" && view.question.field === "time" &&
            <Button variant="secondary" disabled={disabled} onClick={() => void act({ type: "skip_time" })}>{copy.skipTime}</Button>}
          {view.replacing && <>
            <Button variant="secondary" disabled={disabled} onClick={() => void act({ type: "replace" })}>{copy.replaceAction}</Button>
            <Button variant="secondary" disabled={disabled} onClick={() => void act({ type: "keep" })}>{copy.keepAction}</Button>
          </>}
          {view.pendingId && <Button variant="ghost" disabled={disabled} onClick={() => void act({ type: "cancel" })}>{t.common.cancel}</Button>}
        </div>
      </>}
      {view.preview && !view.replacing && <>
        <SectionHeading>{copy.preview}</SectionHeading>
        <Preview preview={view.preview} />
        {view.pendingId && view.status === "awaiting_confirmation" && <>
          <p className="text-sm text-muted">{copy.speakConfirm}</p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={disabled} onClick={onSpeak}><Mic aria-hidden="true" className="size-4" />{copy.speakCorrection}</Button>
            <Button disabled={disabled} variant="secondary" onClick={() => void act({ type: "confirm" })}><Check aria-hidden="true" className="size-4" />{copy.confirm}</Button>
            <Button disabled={disabled} variant="secondary" onClick={() => setEditRevision(view.revision)}>{copy.edit}</Button>
            <Button disabled={disabled} variant="ghost" onClick={() => void act({ type: "cancel" })}>{t.common.cancel}</Button>
          </div>
        </>}
        {view.pendingId && workspace && editRevision === view.revision && <Dialog title={copy.edit} onClose={() => setEditRevision(null)}>
          <ActivityEditor activity={view.preview.activity} ponds={workspace.ponds} today={today} submitLabel={copy.update}
            onCancel={() => setEditRevision(null)} onSave={async (activity) => {
              const updated = await act({ type: "edit", activity });
              if (updated) setEditRevision(null);
              return updated;
            }} />
        </Dialog>}
      </>}
    </Panel>}
  </div>;
}
