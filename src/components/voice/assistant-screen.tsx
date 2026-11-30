"use client";

import { AudioLines, CircleAlert, MessageSquareText, Mic } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { ActivityEditor } from "@/components/activities/activity-editor";
import { ExploreDemoButton } from "@/components/layout/farm-shell";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState, ErrorState, PageHeader, Panel, SectionHeading } from "@/components/ui/screen";
import { ConversationMessage, RecordConfirmation, DemoPlayButton, VoiceWaveform } from "@/components/voice/voice-parts";
import { pondName } from "@/data/app-copy";
import { authCopy } from "@/data/auth-copy";
import { speechCopy } from "@/data/speech-copy";
import { VoiceErrorState } from "@/components/voice/recording-parts";
import { VoiceRecorder } from "@/components/voice/voice-recorder";
import { AssistantAudio } from "@/components/voice/assistant-audio";
import { useAssistantPlayback } from "@/hooks/use-assistant-playback";
import { browserVoice, type VoiceAvailability } from "@/lib/speech/tts-contracts";
import type { VoiceResponse } from "@/lib/speech/playback";
import { appCopy } from "@/data/app-copy";
import { useAppCopy } from "@/hooks/use-app-copy";
import { useFarmDay } from "@/hooks/use-farm-day";
import { dashboardMetrics, newId } from "@/lib/farm/data";
import { dateLabel, farmDay, numberLabel } from "@/lib/farm/dates";
import { activitySummary } from "@/lib/farm/presentation";
import { LocalDemoRepository, useFarmStore } from "@/lib/farm/store";
import { handleDemoCommand, sampleCommands, type DemoResult } from "@/lib/voice/demo";
import type { Activity, ApplicationPreferences, VoiceCommand, Workspace } from "@/types/farm";

type Sample = (typeof sampleCommands)[number];
type Task = { sample: Sample; id: string; date: string; createdAt: string; retry: boolean };
type VoiceState =
  | { status: "idle" | "listening" | "processing" | "saved" }
  | { status: "clarification"; task: Task }
  | { status: "awaiting"; draft: Activity }
  | { status: "error"; task: Task | null; reason: Extract<DemoResult, { kind: "error" }>["reason"] };
type Message =
  | { type: "transcript"; sample: Sample }
  | { type: "review"; entry: Activity }
  | { type: "answer"; total: number | null }
  | { type: "clarificationText" | "savedText" | "cancelled" | "errorText" | "noPonds" | "saveError" };

function VoiceDemo({ workspace, style, pondId }: {
  workspace: Workspace; style: ApplicationPreferences["voiceStyle"]; pondId?: string;
}) {
  const { t, language } = useAppCopy();
  const today = useFarmDay();
  const [state, setState] = useState<VoiceState>({ status: "idle" });
  const [lastTranscript, setLastTranscript] = useState<Sample | null>(null);
  const [conversation, setConversation] = useState<Message[]>([]);
  const [editing, setEditing] = useState(false);
  const timeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const answeredId = useRef<string | null>(null);
  const outcomeRef = useRef<HTMLElement>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const answerRef = useRef<HTMLLIElement>(null);
  const { ponds } = workspace;
  const pondContext = ponds.find((pond) => pond.id === pondId);
  const phase = state.status;
  const lastMessage = conversation.at(-1)?.type;
  const retrySample = phase === "error" && state.reason === "transcription" ? state.task?.sample : undefined;
  const samples = [...sampleCommands].sort((a, b) => Number(b.style === style) - Number(a.style === style));
  const answer = conversation.at(-1);
  const speechText = (lang: "en" | "te", total: number | null) => {
    const copy = appCopy[lang];
    return total === null ? copy.voice.noFeed : copy.voice.feedAnswer(numberLabel(total, lang) + " " + copy.common.kg);
  };
  const response: VoiceResponse | undefined = answer?.type === "answer" ? { id: "demo:" + conversation.length,
    texts: { en: speechText("en", answer.total), te: speechText("te", answer.total) }, manualOnly: true } : undefined;
  const playback = useAssistantPlayback(response, browserVoice, language, phase === "listening" || phase === "processing");

  useEffect(() => () => {
    if (timeout.current) clearTimeout(timeout.current);
  }, []);

  useEffect(() => {
    if (phase === "awaiting" || phase === "clarification" || phase === "error") outcomeRef.current?.focus();
    if (phase === "saved") statusRef.current?.focus();
    if (phase === "idle" && lastMessage === "answer") answerRef.current?.focus();
  }, [phase, lastMessage]);

  const log = (message: Message) => setConversation((items) => [...items, message]);

  function clearPending() {
    if (timeout.current) clearTimeout(timeout.current);
    timeout.current = null;
  }

  function resolve(task: Task, chosenPond?: string) {
    const outcome = handleDemoCommand(task.sample.id, { ...task, chosenPond, ponds: ponds.map(({ id }) => id) });
    switch (outcome.kind) {
      case "query": {
        setState({ status: "idle" });
        log({ type: "answer", total: dashboardMetrics(workspace, task.date).feed });
        break;
      }
      case "clarify":
        setState({ status: "clarification", task });
        log({ type: "clarificationText" });
        break;
      case "record":
        setState({ status: "awaiting", draft: outcome.record });
        log({ type: "review", entry: outcome.record });
        break;
      case "error":
        setState({ status: "error", reason: outcome.reason, task });
        log({ type: outcome.reason === "transcription" ? "errorText" : outcome.reason === "no-ponds" ? "noPonds" : "saveError" });
        break;
    }
  }

  function start(command: VoiceCommand, retry = false) {
    const sample = sampleCommands.find(({ id }) => id === command);
    if (!sample) return;
    playback.stop();
    clearPending();
    const now = new Date();
    const task = { sample, id: newId(), date: farmDay(now), createdAt: now.toISOString(), retry };
    setLastTranscript(null);
    setState({ status: "listening" });
    timeout.current = setTimeout(() => {
      setState({ status: "processing" });
      timeout.current = setTimeout(() => {
        timeout.current = null;
        if (command !== "transcription-error" || retry) {
          setLastTranscript(sample);
          log({ type: "transcript", sample });
        }
        resolve(task);
      }, 380);
    }, 300);
  }

  async function confirm(draft: Activity) {
    if (answeredId.current === draft.id) return;
    answeredId.current = draft.id;
    const saved = await LocalDemoRepository.createActivity({ kind: "create", activity: draft, source: "voice", idempotencyKey: draft.id });
    if (saved) {
      log({ type: "savedText" });
      setState({ status: "saved" });
    } else {
      log({ type: "saveError" });
      setState({ status: "error", reason: "invalid-record", task: null });
    }
  }

  function cancelDraft() {
    setState({ status: "idle" });
    log({ type: "cancelled" });
    statusRef.current?.focus();
  }

  function messageContent(message: Message) {
    if (message.type === "transcript") return <span lang={message.sample.language}>{message.sample.text}</span>;
    if (message.type === "review") {
      const pond = ponds.find(({ id }) => id === message.entry.pondId);
      return <>{pond ? pondName(pond, language) : t.common.farmWide} · {activitySummary(message.entry, language)} · {dateLabel(message.entry.date, language)}. {t.voice.awaiting}.</>;
    }
    if (message.type === "answer") return message.total === null ? t.voice.noFeed : t.voice.feedAnswer(`${numberLabel(message.total, language)} ${t.common.kg}`);
    return t.voice[message.type];
  }

  return (
    <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
      <div className="grid min-w-0 gap-4">
        <Panel className="grid justify-items-center gap-3 bg-white pt-6 text-center">
          {pondContext && <p className="text-sm font-semibold text-primary-dark">{t.voice.forPond(pondName(pondContext, language))}</p>}
          <DemoPlayButton playing={phase === "listening"} disabled={phase === "processing" || phase === "awaiting" || phase === "clarification"} onClick={() => {
            if (phase === "listening") { clearPending(); setState({ status: "idle" }); }
            else start(samples[0].id);
          }} />
          <VoiceWaveform active={phase === "listening" || phase === "processing"} />
          <p ref={statusRef} tabIndex={-1} role="status" className="font-bold text-primary-dark focus-visible:outline-2 focus-visible:outline-primary" data-testid="voice-state">
            {phase === "error" && state.reason !== "transcription" ? (state.reason === "no-ponds" ? t.voice.noPonds : t.voice.saveError) : t.voice[phase]}
          </p>
        </Panel>
        {state.status === "clarification" && (
          <Panel ref={outcomeRef} tabIndex={-1} aria-label={t.voice.clarification}>
            <SectionHeading>{t.voice.clarification}</SectionHeading>
            <p className="mb-3 text-muted">{t.voice.clarificationText}</p>
            <div className="flex flex-wrap gap-2">
              {ponds.map((pond) => <Button key={pond.id} variant={pond.id === pondContext?.id ? "default" : "secondary"} onClick={() => resolve(state.task, pond.id)}>{t.voice.usePond(pondName(pond, language))}</Button>)}
              <Button variant="ghost" onClick={cancelDraft}>{t.common.cancel}</Button>
            </div>
          </Panel>
        )}
        {state.status === "error" && (
          <Panel ref={outcomeRef} tabIndex={-1} aria-label={t.voice.error} className="space-y-3">
            <ErrorState>{state.reason === "transcription" ? t.voice.errorText : state.reason === "no-ponds" ? t.voice.noPonds : t.voice.saveError}</ErrorState>
            {retrySample && <Button onClick={() => start(retrySample.id, true)}>{t.voice.retry}</Button>}
          </Panel>
        )}
        {state.status === "awaiting" && <>
          <RecordConfirmation ref={outcomeRef} record={state.draft} {...{ ponds }} onConfirm={() => confirm(state.draft)}
            onEdit={() => setEditing(true)} onCancel={cancelDraft} />
          {editing && <Dialog title={t.activity.edit} onClose={() => setEditing(false)}>
            <ActivityEditor activity={state.draft} {...{ ponds, today }} onCancel={() => setEditing(false)} onSave={(draft) => {
              setState({ status: "awaiting", draft }); setEditing(false); return true;
            }} />
          </Dialog>}
        </>}
        <Panel>
          <SectionHeading>{t.voice.samples}</SectionHeading>
          <p className="mb-3 text-sm text-muted">{t.voice.samplesHint}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {samples.map((sample) => (
              <button
                key={sample.id} data-testid={`command-${sample.id}`} type="button" onClick={() => start(sample.id)}
                disabled={phase === "processing" || phase === "awaiting" || phase === "clarification"}
                className="flex min-h-11 min-w-0 items-center gap-2 rounded-xl border border-line px-3 py-2 text-start text-sm font-semibold leading-relaxed hover:bg-wash focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-55"
              >
                {sample.id === "transcription-error" ? <CircleAlert aria-hidden="true" className="size-4 shrink-0 text-primary-dark" /> : <AudioLines aria-hidden="true" className="size-4 shrink-0 text-primary-dark" />}
                <span lang={sample.language} className="break-words">{sample.text}</span>
              </button>
            ))}
          </div>
        </Panel>
      </div>
      <div className="grid min-w-0 gap-4">
        <Panel>
          <SectionHeading>{t.voice.transcript}</SectionHeading>
          {lastTranscript ? <blockquote lang={lastTranscript.language} className="break-words rounded-xl bg-background p-3 font-semibold">{lastTranscript.text}</blockquote> : <p className="text-sm text-muted">{t.voice.noTranscript}</p>}
        </Panel>
        <Panel>
          <SectionHeading action={conversation.length > 0 && <Button size="sm" variant="ghost" onClick={() => {
            clearPending(); setConversation([]); setLastTranscript(null); setState({ status: "idle" });
          }}>{t.voice.clear}</Button>}>{t.voice.conversation}</SectionHeading>
          {conversation.length ? <ol className="grid gap-2" aria-live="polite" aria-relevant="additions">
            {conversation.map((message, index) => <ConversationMessage key={index} ref={message.type === "answer" && index === conversation.length - 1 ? answerRef : undefined}
              speaker={message.type === "transcript" ? "farmer" : "app"}>{messageContent(message)}</ConversationMessage>)}
          </ol> : <EmptyState icon={MessageSquareText} description={t.voice.noConversation} />}
          {response && <div className="mt-3"><AssistantAudio source={response} playback={playback} compact showTranscript={playback.spoken !== language} /></div>}
        </Panel>
      </div>
    </div>
  );
}

export function AssistantScreen({ pondId, accountId, speechConfigured = false, commandEnabled = false, voice = browserVoice }: {
  pondId?: string; accountId?: string; speechConfigured?: boolean; commandEnabled?: boolean; voice?: VoiceAvailability;
}) {
  const { t, mode, language, farmHref } = useAppCopy();
  const { data, workspace } = useFarmStore();
  if (mode === "account") {
    const copy = authCopy[language];
    return <>
      <PageHeader title={t.voice.title} description={speechConfigured ? speechCopy[language].heading : undefined} />
      {!workspace ? <EmptyState description={speechCopy[language].setup} action={<Button asChild><Link href={farmHref("/onboarding")}>{t.common.setup}</Link></Button>} /> :
        speechConfigured ? <VoiceRecorder commandEnabled={commandEnabled} accountId={accountId} voice={voice}
          activePondId={workspace.ponds.find(({ id }) => id === pondId)?.id} /> :
          <VoiceErrorState code="unconfigured" />}
      <div className="flex flex-wrap gap-2">
        {workspace && <Button asChild variant="ghost"><Link href={farmHref("/activities")}>{copy.addActivity}</Link></Button>}
        <ExploreDemoButton destination="/assistant" />
      </div>
    </>;
  }
  return (
    <>
      <PageHeader title={t.voice.title} description={t.voice.intro} />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-primary/20 bg-wash px-4 py-3 text-sm text-primary-dark">
        <span className="inline-flex items-center gap-1.5 font-extrabold"><Mic aria-hidden="true" className="size-4" />{t.common.demo}</span>
        {t.voice.demoNotice}
        <Button asChild variant="ghost" size="sm"><Link href="/account/assistant">{t.voice.useMicrophone}</Link></Button>
      </div>
      {data.active === "demo" && workspace
        ? <VoiceDemo key={pondId ?? "farm"} {...{ workspace, pondId }} style={data.preferences.voiceStyle} />
        : <EmptyState icon={Mic} description={t.voice.exploreHint} action={<ExploreDemoButton destination="/assistant" variant="default" />} />}
    </>
  );
}
