"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { z } from "zod";

import { executionRequestSchema, executionResponseSchema, voiceRecoveryKey, type ExecutionError,
  type ExecutionOperation, type ExecutionReference, type ExecutionRequest, type ExecutionResponse } from "@/lib/commands/contracts";
import { newId } from "@/lib/farm/data";
import { useFarmStore } from "@/lib/farm/store";

const recoverySchema = z.strictObject({ accountId: z.uuid(), request: executionRequestSchema });
type Issue = ExecutionError | "offline";
type Outcome = Extract<ExecutionResponse, { ok: true }>;
const recoverable = new Set<Issue>(["network", "offline", "timeout", "configuration", "rate_limited", "busy"]);

function clearRecovery() {
  try { sessionStorage.removeItem(voiceRecoveryKey); } catch { /* The tab can block storage. */ }
}

function restore(accountId: string) {
  try {
    const value = JSON.parse(sessionStorage.getItem(voiceRecoveryKey) ?? "null");
    const result = recoverySchema.safeParse(value);
    if (result.success && result.data.accountId === accountId) return result.data.request;
    clearRecovery();
  } catch { clearRecovery(); }
}

function remember(accountId: string, request: ExecutionRequest) {
  try { sessionStorage.setItem(voiceRecoveryKey, JSON.stringify({ accountId, request })); } catch { /* Still usable in memory. */ }
}

async function exchange(operation: ExecutionOperation, reference: ExecutionRequest, signal: AbortSignal): Promise<ExecutionResponse> {
  if (!navigator.onLine) return { ok: false, code: "network" };
  const timeout = AbortSignal.timeout(17_000);
  try {
    const response = await fetch("/api/commands/" + operation, {
      method: "POST", cache: "no-store", credentials: "same-origin", signal: AbortSignal.any([timeout, signal]),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(operation === "undo" ? { ...reference, confirmed: true } : reference),
    });
    const result = executionResponseSchema.safeParse(await response.json().catch(() => null));
    if (!result.success || result.data.ok !== response.ok) return { ok: false, code: "network" };
    return result.data;
  } catch {
    return { ok: false, code: timeout.aborted ? "timeout" : "network" };
  }
}

export function useVoiceExecution(accountId: string | undefined, confirmation: ExecutionReference | null) {
  const { syncActivity } = useFarmStore();
  const [working, setWorking] = useState<ExecutionOperation | null>(null);
  const [issue, setIssue] = useState<Issue | null>(null);
  const [result, setResult] = useState<Outcome | null>(null);
  const [undoOpen, setUndoOpen] = useState(false);
  const reference = useRef<ExecutionRequest | null>(null);
  const controller = useRef<AbortController | null>(null);
  const observedConfirmation = useRef<string | null>(null);

  function apply(next: ExecutionResponse) {
    if (!next.ok) {
      setIssue(next.code);
      if (next.code === "authentication") {
        clearRecovery();
        setResult(null);
        reference.current = null;
      }
      return;
    }
    setResult(next);
    if ("activity" in next) syncActivity?.(next.activity);
    if ("activityId" in next) syncActivity?.(next.activityId);
  }

  async function perform(operation: ExecutionOperation, current: ExecutionRequest) {
    if (controller.current) return;
    if (!navigator.onLine) { setIssue("offline"); setUndoOpen(false); return; }
    const run = new AbortController();
    controller.current = run;
    setWorking(operation);
    setIssue(null);
    let answer = await exchange(operation, operation === "execute" ? current : { ...current, requestId: newId() }, run.signal);
    if (controller.current !== run) return;
    if (operation !== "status" && !answer.ok && (answer.code === "timeout" || answer.code === "network") && navigator.onLine) {
      setWorking("status");
      const checked = await exchange("status", { ...current, requestId: newId() }, run.signal);
      if (controller.current !== run) return;
      if (checked.ok) {
        if (operation === "undo" && checked.state === "already_saved") setIssue("network");
        answer = checked;
      }
    }
    apply(answer);
    setWorking(null);
    setUndoOpen(false);
    controller.current = null;
  }

  const enter = useEffectEvent(() => {
    if (!accountId) return;
    if (confirmation) {
      const identity = confirmation.conversationId + ":" + confirmation.commandId + ":" + confirmation.revision;
      if (observedConfirmation.current === identity) return;
      if (controller.current) return;
      observedConfirmation.current = identity;
      const existing = reference.current;
      const current = existing && existing.conversationId === confirmation.conversationId && existing.commandId === confirmation.commandId &&
        existing.revision === confirmation.revision ? existing : { ...confirmation, requestId: newId() };
      reference.current = current;
      remember(accountId, current);
      void perform("execute", current);
    } else if (!reference.current) {
      const prior = restore(accountId);
      if (prior) { reference.current = prior; void perform("status", prior); }
    }
  });

  useEffect(() => {
    const task = window.setTimeout(() => enter(), 0);
    return () => window.clearTimeout(task);
  }, [accountId, confirmation]);
  useEffect(() => () => { controller.current?.abort(); controller.current = null; }, []);

  function action(operation: ExecutionOperation) {
    if (reference.current) void perform(operation, reference.current);
  }

  function clear() {
    if (controller.current) return;
    reference.current = null;
    setResult(null);
    setIssue(null);
    setUndoOpen(false);
    clearRecovery();
  }

  const mayRetry = Boolean(issue && recoverable.has(issue)) || result?.state === "ready";
  const blocked = Boolean(working || (mayRetry && !result) || result?.state === "ready");
  return { working, issue, result, mayRetry, blocked, undoOpen, setUndoOpen, action, clear };
}
