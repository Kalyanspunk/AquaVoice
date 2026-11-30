"use client";

import { Mic } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { ErrorState, Panel } from "@/components/ui/screen";
import { CommandConversation } from "@/components/voice/command-conversation";
import { VoiceExecution } from "@/components/voice/voice-execution";
import { AssistantAudio } from "@/components/voice/assistant-audio";
import { AssistantReport } from "@/components/reports/assistant-report";
import { LanguagePreferenceSelector, LiveWaveform, RecordButton, RecordingTimer, TranscriptReview, VoiceErrorState, isQuiet } from "@/components/voice/recording-parts";
import { commandCopy } from "@/data/command-copy";
import { speechCopy } from "@/data/speech-copy";
import { useAppCopy } from "@/hooks/use-app-copy";
import { useAssistantPlayback } from "@/hooks/use-assistant-playback";
import { useFarmReport } from "@/hooks/use-farm-report";
import { useAudioRecorder } from "@/hooks/use-audio-recorder";
import { useCommandConversation } from "@/hooks/use-command-conversation";
import { useTranscription } from "@/hooks/use-transcription";
import { useVoiceExecution } from "@/hooks/use-voice-execution";
import type { SpeechLanguage } from "@/lib/speech/contracts";
import { audioGuidance } from "@/lib/speech/recording";
import { commandSpeech, savedSpeech } from "@/lib/ai/presentation";
import { useFarmStore } from "@/lib/farm/store";
import type { VoiceResponse } from "@/lib/speech/playback";
import { voicePhrases, type VoiceAvailability } from "@/lib/speech/tts-contracts";
import { ttsCopy } from "@/data/tts-copy";

export function VoiceRecorder({ commandEnabled = false, activePondId, accountId, voice }: {
  commandEnabled?: boolean; activePondId?: string; accountId?: string; voice: VoiceAvailability;
}) {
  const { language, t } = useAppCopy();
  const { workspace } = useFarmStore();
  const copy = speechCopy[language];
  const recording = useAudioRecorder();
  const transcription = useTranscription();
  const command = useCommandConversation(language, activePondId);
  const report = useFarmReport(command.queryTurn, language);
  const execution = useVoiceExecution(accountId, command.confirmation);
  const [preferredLanguage, setPreferredLanguage] = useState<SpeechLanguage>("auto");
  const [transcriptWasReply, setTranscriptWasReply] = useState(false);
  const [retrySeconds, setRetrySeconds] = useState(0);
  const outcome = useRef<HTMLDivElement>(null);
  const microphone = useRef<HTMLElement>(null);
  const replaceOnUpload = useRef(false);
  const { state } = recording;
  const result = transcription.state;
  const phase = result.phase !== "idle" ? result.phase : state.phase;
  const listening = state.phase === "listening";
  const busy = phase === "validating" || phase === "transcribing" || phase === "permission" || phase === "stopping";
  const capture = state.phase === "stopped" ? state.capture : undefined;
  const error = result.phase === "error" ? result.error : state.phase === "error" ? state.error : undefined;
  const retryAt = result.phase === "error" ? result.retryAt : undefined;
  const guidance = audioGuidance(capture?.level);
  const commandTexts = commandSpeech(command.view);
  const saved = execution.result && "activity" in execution.result ? execution.result : null;
  const voiceError = error ? "recordAgain" : command.issue || execution.issue || report.error ? "retry" : null;
  let response: VoiceResponse | undefined;
  if (report.result) response = { id: report.id, texts: report.result.report.speech, ticket: report.result.voiceTicket };
  else if (saved) response = { id: saved.activity.id + ":" + saved.state, ticket: saved.voiceTicket,
    texts: savedSpeech(saved.activity, workspace?.ponds.find(pond => pond.id === saved.activity.pondId) ?? null, saved.state) };
  else if (voiceError) response = { id: "error:" + voiceError, texts: voicePhrases[voiceError], phrase: voiceError };
  else if (commandTexts) response = { id: "command:" + command.view?.expiresAt + ":" + command.view?.revision, texts: commandTexts, ticket: command.voiceTicket };
  else if (!command.view && phase === "idle") response = { id: "welcome", texts: voicePhrases.welcome, phrase: "welcome", manualOnly: true };
  const playback = useAssistantPlayback(response, voice, language,
    listening || busy || Boolean(command.working || execution.working || phase === "stopped" || report.loading));

  useEffect(() => {
    if (phase === "ready" || phase === "error" || phase === "stopped") outcome.current?.focus();
  }, [phase]);

  useEffect(() => {
    if (!retryAt) return;
    const update = () => setRetrySeconds(Math.max(0, Math.ceil((retryAt - Date.now()) / 1_000)));
    const timeout = window.setTimeout(update, 0);
    const interval = window.setInterval(update, 1_000);
    return () => { window.clearTimeout(timeout); window.clearInterval(interval); };
  }, [retryAt]);

  function start() {
    if (command.working || execution.blocked) return;
    playback.stop();
    replaceOnUpload.current = command.view?.question?.code === "multipleActivities";
    if (command.confirmation || execution.result || execution.issue) {
      execution.clear();
      command.startNew();
    }
    microphone.current?.focus();
    transcription.clear();
    void recording.start();
  }


  function clear(cancelled: boolean) {
    transcription.clear();
    if (cancelled) recording.cancel();
    else recording.reset();
  }

  async function upload() {
    if (!capture) return;
    const replaceDraft = replaceOnUpload.current;
    const wasReply = !replaceDraft && Boolean(command.view?.pendingId);
    const transcript = await transcription.send(capture, preferredLanguage);
    if (!transcript) return;
    setTranscriptWasReply(wasReply);
    recording.reset();
    if (commandEnabled) void command.act({ type: "interpret", transcript: transcript.transcript, replaceDraft: replaceDraft ? true : undefined });
  }

  return <div className="grid max-w-3xl gap-4">
    <p className="rounded-xl border border-line bg-white p-4 text-sm text-ink">{commandEnabled ? commandCopy[language].privacy : copy.privacy}</p>
    {playback.enabled && <p className="text-sm text-muted">{ttsCopy[language].disclosure} {voice.provider === "sarvam" && ttsCopy[language].cloud}</p>}
    {!commandEnabled && <ErrorState>{commandCopy[language].configuration}</ErrorState>}
    <Panel ref={microphone} tabIndex={-1} className="grid gap-5 focus-visible:outline-2 focus-visible:outline-primary">
      <div className="max-w-xs">
        <LanguagePreferenceSelector value={preferredLanguage} onChange={setPreferredLanguage}
          disabled={busy || listening || result.phase === "error" || result.phase === "ready"} />
      </div>
      <div className="grid justify-items-center gap-3 text-center">
        {(phase === "idle" || phase === "cancelled" || phase === "permission" || phase === "listening") &&
          <RecordButton listening={listening} disabled={busy || command.working !== null || execution.blocked} onClick={listening ? recording.stop : start} />}
        <p role="status" className="font-extrabold text-primary-dark" data-testid="recording-state">{copy.phases[phase]}</p>
        {(state.phase === "listening" || state.phase === "stopping") && <RecordingTimer elapsedMs={state.elapsedMs} />}
        {listening && <LiveWaveform reading={recording.reading} />}
        {state.phase === "listening" && recording.reading && isQuiet(recording.reading.rms, state.elapsedMs) &&
          <p className="text-sm text-muted">{copy.quiet}</p>}
        {(phase === "permission" || phase === "listening" || busy) &&
          <Button variant="ghost" onClick={() => clear(true)}>{t.common.cancel}</Button>}
      </div>
    </Panel>
    <div ref={outcome} tabIndex={-1} className="grid gap-3 rounded-2xl focus-visible:outline-2 focus-visible:outline-primary">
      {phase === "stopped" && capture && <Panel className="space-y-3">
        <RecordingTimer elapsedMs={capture.durationMs} />
        {guidance && <p className="text-sm text-muted">{copy[guidance]}</p>}
        <div className="flex flex-wrap gap-2">
          <Button size="lg" onClick={() => void upload()}>{copy.upload}</Button>
          <Button variant="secondary" onClick={start}><Mic aria-hidden="true" className="size-4" />{copy.again}</Button>
          <Button variant="ghost" onClick={() => clear(true)}>{t.common.cancel}</Button>
        </div>
      </Panel>}
      {error && <Panel className="space-y-3">
        <VoiceErrorState code={error} retrySeconds={retryAt ? retrySeconds : 0} />
        <div className="flex flex-wrap gap-2">
          {result.phase === "error" && result.canRetry && capture &&
            <Button disabled={Boolean(retryAt && retrySeconds > 0)} onClick={() => void upload()}>{copy.retry}</Button>}
          <Button size="lg" variant="secondary" onClick={start}><Mic aria-hidden="true" className="size-4" />{copy.again}</Button>
          <Button variant="ghost" onClick={() => clear(true)}>{t.common.cancel}</Button>
        </div>
      </Panel>}
      {result.phase === "ready" && <TranscriptReview key={result.result.requestId} original={result.result.transcript}
        onAgain={start} onDone={() => clear(false)} onCancel={() => {
          clear(true);
          if (command.view?.pendingId) void command.act({ type: "cancel" });
        }} busy={command.working !== null || execution.blocked}
        onCorrected={commandEnabled ? (transcript) => void command.act({
          type: "interpret", transcript, replaceDraft: transcriptWasReply ? undefined : true,
        }) : undefined}
        onReplace={commandEnabled && transcriptWasReply && command.view?.pendingId
          ? (transcript) => void command.act({ type: "interpret", transcript, replaceDraft: true }) : undefined} />}
    </div>
    {commandEnabled && <CommandConversation conversation={command} recording={listening || busy || phase === "stopped" || execution.blocked} onSpeak={start} />}
    <VoiceExecution execution={execution} onAnother={start} />
    {command.queryTurn && <AssistantReport turn={command.queryTurn} state={report}
      audio={report.result ? <AssistantAudio source={response} playback={playback} compact /> : undefined} />}
    {!report.result && <AssistantAudio source={response} playback={playback} playLabel={response?.id === "welcome" ? ttsCopy[language].welcome : undefined} />}
  </div>;
}
