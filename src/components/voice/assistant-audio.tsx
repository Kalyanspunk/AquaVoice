"use client";

import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/screen";
import { ttsCopy } from "@/data/tts-copy";
import { useAppCopy } from "@/hooks/use-app-copy";
import type { useAssistantPlayback } from "@/hooks/use-assistant-playback";
import type { VoiceResponse } from "@/lib/speech/playback";

export function AssistantAudio({ source, playback, compact = false, playLabel, showTranscript = true }: {
  source?: VoiceResponse; playback: ReturnType<typeof useAssistantPlayback>; compact?: boolean; playLabel?: string; showTranscript?: boolean;
}) {
  const { language } = useAppCopy();
  const copy = ttsCopy[language];
  const { spoken, state, play, pause, stop, muted, mute, enabled, suspended, progress } = playback;
  if (!source) return null;
  const status = state === "no_voice" ? spoken === "te" ? copy.teUnavailable : copy.no_voice
    : state === "loading" || state === "blocked" || state === "failed" ? copy[state] : null;
  const controls = <div className="flex flex-wrap gap-2">
    {state === "playing" ? <Button variant="secondary" onClick={pause}>{copy.pause}</Button>
      : <Button variant="secondary" disabled={muted || suspended || state === "loading"} onClick={() => void play()}>
        {state === "paused" ? copy.resume : state === "finished" ? copy.replay : playLabel ?? copy.play}
      </Button>}
    {(state === "playing" || state === "paused" || state === "loading" || state === "blocked") &&
      <Button variant="ghost" onClick={stop}>{copy.stop}</Button>}
    <Button variant="ghost" onClick={mute} aria-pressed={muted}>{muted ? copy.unmute : copy.mute}</Button>
  </div>;
  const content = <>
    {showTranscript && <p aria-live="polite" className="break-words text-sm text-ink" lang={spoken}>{source.texts[spoken]}</p>}
    {enabled && controls}
    {enabled && status && <p role="status" className="text-sm text-muted">{status}</p>}
    {enabled && progress !== undefined && <progress className="w-full" aria-label={copy.progress} value={progress} max="1" />}
  </>;
  return compact ? <div className="grid gap-2" aria-label={copy.transcript}>{content}</div>
    : <Panel className="grid gap-2" aria-label={copy.transcript}>{content}</Panel>;
}
