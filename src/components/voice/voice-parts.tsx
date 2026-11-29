"use client";

import { Check, Mic, User, X } from "lucide-react";
import type { ReactNode, Ref } from "react";

import { ActivityCard } from "@/components/activities/activity-card";
import { Button } from "@/components/ui/button";
import { Panel, SectionHeading } from "@/components/ui/screen";
import { useAppCopy } from "@/hooks/use-app-copy";
import { cn } from "@/lib/utils";
import type { Activity, Pond } from "@/types/farm";

const waveHeights = [12, 20, 31, 24, 40, 28, 51, 35, 45, 22, 31, 18, 11];

export function VoiceWaveform({ active }: { active: boolean }) {
  return (
    <div className={cn("flex h-14 items-center justify-center gap-1", active && "voice-wave-active")} aria-hidden="true">
      {waveHeights.map((height, index) => (
        <span key={index} className={cn("w-1.5 rounded-full", active ? "bg-primary" : "bg-[#a0c6c8]")} style={{ height, animationDelay: `${index * -65}ms` }} />
      ))}
    </div>
  );
}

export function VoiceMicrophone({ listening, disabled, onClick }: { listening: boolean; disabled: boolean; onClick: () => void }) {
  const { t } = useAppCopy();
  const Icon = listening ? X : Mic;
  return (
    <button type="button" className="grid size-22 place-items-center rounded-full border-4 border-white bg-primary text-white ring-2 ring-primary focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-primary-dark disabled:opacity-60"
      aria-label={listening ? t.voice.listeningMic : t.voice.mic} disabled={disabled} onClick={onClick}>
      <Icon aria-hidden="true" className="size-8" />
    </button>
  );
}

export function ConversationMessage({ speaker, children, ref }: { speaker: "farmer" | "app"; children: ReactNode; ref?: Ref<HTMLLIElement> }) {
  const { t } = useAppCopy();
  const Icon = speaker === "farmer" ? User : Mic;
  return (
    <li ref={ref} tabIndex={ref ? -1 : undefined} className={cn("flex min-w-0 items-start gap-2 rounded-xl border border-line p-3 focus-visible:outline-2 focus-visible:outline-primary", speaker === "app" ? "bg-background" : "bg-white")}>
      <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary-dark" />
      <div className="min-w-0">
        <p className="text-sm font-bold">{speaker === "farmer" ? t.voice.you : "AquaVoice"}</p>
        <div className="break-words text-sm leading-relaxed text-muted">{children}</div>
      </div>
    </li>
  );
}

export function RecordConfirmation({ record, ponds, onConfirm, onEdit, onCancel, ref }: {
  record: Activity; ponds: Pond[]; onConfirm: () => void; onEdit: () => void; onCancel: () => void; ref: Ref<HTMLElement>;
}) {
  const { t } = useAppCopy();
  return (
    <Panel ref={ref} tabIndex={-1} className="border-primary/30 focus-visible:outline-2 focus-visible:outline-primary" aria-label={t.voice.review}>
      <SectionHeading>{t.voice.review}</SectionHeading>
      <p className="mb-3 text-sm text-muted">{t.voice.reviewHint}</p>
      <ActivityCard entry={record} ponds={ponds} />
      {record.notes && record.type !== "note" && <p className="mt-2 break-words text-sm text-muted">{record.notes}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={onConfirm}><Check aria-hidden="true" className="size-4" />{t.voice.confirm}</Button>
        <Button variant="secondary" onClick={onEdit}>{t.common.edit}</Button>
        <Button variant="ghost" onClick={onCancel}>{t.common.cancel}</Button>
      </div>
    </Panel>
  );
}
