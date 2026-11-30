"use client";

import { Mic, PencilLine, Square } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { SelectField, TextField } from "@/components/ui/form-fields";
import { ErrorState, Panel, SectionHeading } from "@/components/ui/screen";
import { speechCopy } from "@/data/speech-copy";
import { useAppCopy } from "@/hooks/use-app-copy";
import { AUDIO_LIMITS, speechLanguageSchema, type RecorderError, type SpeechError, type SpeechLanguage } from "@/lib/speech/contracts";

export function LanguagePreferenceSelector({ value, onChange, disabled }: {
  value: SpeechLanguage; onChange: (value: SpeechLanguage) => void; disabled: boolean;
}) {
  const { language } = useAppCopy();
  const copy = speechCopy[language];
  return <SelectField label={copy.preference} value={value} disabled={disabled} onChange={(event) => {
    const parsed = speechLanguageSchema.safeParse(event.target.value);
    if (parsed.success) onChange(parsed.data);
  }}>
    {speechLanguageSchema.options.map((option) => <option key={option} value={option}>{copy[option]}</option>)}
  </SelectField>;
}

export function RecordingTimer({ elapsedMs }: { elapsedMs: number }) {
  const { language } = useAppCopy();
  const seconds = Math.min(60, Math.floor(elapsedMs / 1_000));
  const timer = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  return <time dateTime={`PT${seconds}S`} className="text-xl font-bold tabular-nums" aria-label={speechCopy[language].duration}>{timer} / 1:00</time>;
}

export function LiveWaveform({ reading }: { reading?: { rms: number; points: number[] } }) {
  const { language } = useAppCopy();
  const level = reading ? Math.min(1, reading.rms / 0.12) : 0;
  return <div className="grid w-full max-w-xs justify-items-center gap-2">
    <svg viewBox="0 0 240 56" preserveAspectRatio="xMidYMid meet" aria-hidden="true" className="h-14 w-full motion-reduce:hidden">
      {(reading?.points ?? Array<number>(24).fill(0)).map((value, index) => {
        const height = Math.max(2, Math.min(51, value * 95));
        return <rect key={index} x={index * 10 + 2} y={(56 - height) / 2} width="6" height={height} rx="3" fill="currentColor" className="text-primary" />;
      })}
    </svg>
    {reading && <meter aria-label={speechCopy[language].signal} min={0} max={1} value={level} className="h-3 w-40 accent-primary" />}
  </div>;
}

export function RecordButton({ listening, disabled, onClick }: { listening: boolean; disabled: boolean; onClick: () => void }) {
  const { language } = useAppCopy();
  const copy = speechCopy[language];
  const Icon = listening ? Square : Mic;
  return <button type="button" onClick={onClick} disabled={disabled}
    className="grid justify-items-center gap-2 rounded-xl font-bold text-primary-dark focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-primary-dark disabled:opacity-55">
    <span className="grid size-24 place-items-center rounded-full border-4 border-white bg-primary text-white ring-2 ring-primary">
      <Icon aria-hidden="true" className="size-9" />
    </span>
    {listening ? copy.stop : copy.start}
  </button>;
}

export function VoiceErrorState({ code, retrySeconds = 0 }: { code: RecorderError | SpeechError; retrySeconds?: number }) {
  const { language } = useAppCopy();
  const copy = speechCopy[language];
  return <ErrorState>
    {copy.errors[code]}
    {retrySeconds > 0 && <p className="mt-1">{copy.waiting(retrySeconds)}</p>}
    {code === "auth" && <Button asChild size="sm" variant="ghost"><Link href="/login">{copy.signIn}</Link></Button>}
  </ErrorState>;
}

export function TranscriptReview({ original, onAgain, onDone, onCancel, onCorrected, onReplace, busy = false }: {
  original: string; onAgain: () => void; onDone: () => void; onCancel: () => void;
  onCorrected?: (value: string) => void; onReplace?: (value: string) => void; busy?: boolean;
}) {
  const { language, t } = useAppCopy();
  const copy = speechCopy[language];
  const [editing, setEditing] = useState(false);
  const [corrected, setCorrected] = useState(original);
  const value = corrected.trim();
  return <Panel>
    <SectionHeading>{copy.transcript}</SectionHeading>
    <p className="mb-3 text-sm text-muted">{copy.transcriptHint}</p>
    <blockquote dir="auto" className="whitespace-pre-wrap break-words rounded-xl bg-background p-4 text-base leading-relaxed">{original}</blockquote>
    {editing && <div className="mt-4">
      <TextField label={copy.edited} dir="auto" rows={5} maxLength={onCorrected ? 4_000 : 20_000} value={corrected} onChange={(event) => setCorrected(event.target.value)} />
      <div className="mt-3 flex flex-wrap gap-2">
        {onCorrected && <Button variant="secondary" disabled={busy || !value || value === original.trim()}
          onClick={() => onCorrected(value)}>{copy.useEdited}</Button>}
        {onReplace && <Button variant="secondary" disabled={busy || !value}
          onClick={() => onReplace(value)}>{copy.useAsNew}</Button>}
      </div>
    </div>}
    <div className="mt-5 flex flex-wrap gap-2">
      <Button size="lg" onClick={onAgain} disabled={busy}><Mic aria-hidden="true" className="size-5" />{copy.again}</Button>
      {!editing && <Button variant="secondary" onClick={() => setEditing(true)}><PencilLine aria-hidden="true" className="size-4" />{copy.edit}</Button>}
      <Button variant="ghost" onClick={onDone}>{copy.done}</Button>
      <Button variant="ghost" disabled={busy} onClick={onCancel}>{t.common.cancel}</Button>
    </div>
  </Panel>;
}

export function isQuiet(rms: number, elapsedMs: number) {
  return elapsedMs >= AUDIO_LIMITS.silenceDurationMs && rms < AUDIO_LIMITS.quietRms;
}
