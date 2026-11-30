"use client";

import { Mic } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { ActivityCard } from "@/components/activities/activity-card";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { ErrorState, Panel, SectionHeading } from "@/components/ui/screen";
import { executionCopy } from "@/data/execution-copy";
import { authCopy } from "@/data/auth-copy";
import { useAppCopy } from "@/hooks/use-app-copy";
import type { useVoiceExecution } from "@/hooks/use-voice-execution";
import { useFarmStore } from "@/lib/farm/store";

export function VoiceExecution({ execution, onAnother }: {
  execution: ReturnType<typeof useVoiceExecution>; onAnother: () => void;
}) {
  const { language, farmHref } = useAppCopy();
  const { workspace } = useFarmStore();
  const copy = executionCopy[language];
  const { result, issue, working, mayRetry, action, undoOpen, setUndoOpen } = execution;
  const saved = result && "activity" in result ? result : null;
  const undoUntil = saved?.undoUntil;
  const [undoExpiredFor, setUndoExpiredFor] = useState<string | null>(null);
  const focus = useRef<HTMLElement>(null);
  const state = result?.state;
  useEffect(() => { if (state || issue) focus.current?.focus(); }, [state, issue]);
  useEffect(() => {
    if (!undoUntil) return;
    const timer = window.setTimeout(() => setUndoExpiredFor(undoUntil), Math.max(0, Date.parse(undoUntil) - Date.now()));
    return () => window.clearTimeout(timer);
  }, [undoUntil]);
  if (!result && !working && !issue) return null;

  return <Panel ref={focus} tabIndex={-1} className="grid gap-3 focus-visible:outline-2 focus-visible:outline-primary">
    {working && <p role="status" className="font-semibold text-primary-dark">{copy[working]}</p>}
    {saved && <>
      <div role="status"><SectionHeading>{copy[saved.state]}</SectionHeading></div>
      <ActivityCard entry={saved.activity} ponds={workspace?.ponds ?? []} />
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="secondary"><Link href={farmHref("/activities?activity=" + saved.activity.id)}>{copy.view}</Link></Button>
        <Button onClick={onAnother} disabled={Boolean(working)}><Mic aria-hidden="true" className="size-4" />{copy.another}</Button>
        {undoUntil && undoExpiredFor !== undoUntil && issue !== "undo_unavailable" &&
          <Button variant="ghost" disabled={Boolean(working)} onClick={() => setUndoOpen(true)}>{copy.undoAction}</Button>}
      </div>
    </>}
    {result && !("activity" in result) && <p role="status" className="font-semibold text-primary-dark">{copy[result.state]}</p>}
    {issue && <ErrorState>{copy.errors[issue]}</ErrorState>}
    {!working && (mayRetry || (issue && !saved) || result?.state === "undone" || result?.state === "removed") &&
      <div className="flex flex-wrap gap-2">
        {mayRetry && <Button variant="secondary" onClick={() => action("status")}>{copy.check}</Button>}
        {mayRetry && !saved && <Button onClick={() => action("execute")}>{copy.retry}</Button>}
        {!mayRetry && !saved && issue !== "authentication" && <Button onClick={onAnother}>{copy.another}</Button>}
        {issue === "authentication" && <Button asChild><Link href="/login">{authCopy[language].login}</Link></Button>}
      </div>}
    {undoOpen && <ConfirmDialog title={copy.undoTitle} description={copy.undoBody} confirmLabel={copy.undoAction}
      pending={Boolean(working)} onClose={() => setUndoOpen(false)} onConfirm={() => action("undo")} />}
  </Panel>;
}
