"use client";

import { useEffect, useRef, useState } from "react";

import { commandResponseSchema, type CommandAction, type CommandError, type CommandRequest, type CommandView } from "@/lib/ai/contracts";
import { newId } from "@/lib/farm/data";
import type { ExecutionReference } from "@/lib/commands/contracts";
import type { WelcomeLanguage } from "@/types/localization";
import type { ReportTurn } from "./use-farm-report";

type Attempt = { request: CommandRequest; count: number; freshId: boolean };
type Issue = { code: CommandError; canRetry: boolean; retryAt?: number };
const retryable = new Set<CommandError>(["network", "timeout", "provider", "busy", "rate_limited", "output", "configuration"]);

export function useCommandConversation(language: WelcomeLanguage, activePondId?: string) {
  const [view, setView] = useState<CommandView | null>(null);
  const [working, setWorking] = useState<"understanding" | "correcting" | "updating" | "confirming" | null>(null);
  const [issue, setIssue] = useState<Issue | null>(null);
  const [confirmation, setConfirmation] = useState<ExecutionReference | null>(null);
  const [queryTurn, setQueryTurn] = useState<ReportTurn | null>(null);
  const [voiceTicket, setVoiceTicket] = useState<string>();
  const state = useRef<CommandView | null>(null);
  const conversation = useRef<string | null>(null);
  const attempt = useRef<Attempt | null>(null);
  const inflight = useRef<AbortController | null>(null);
  const waitUntil = useRef(0);

  useEffect(() => {
    const clear = () => {
      inflight.current?.abort();
      inflight.current = null;
      state.current = null;
      conversation.current = null;
      attempt.current = null;
      waitUntil.current = 0;
    };
    const onPageHide = () => { clear(); setView(null); setWorking(null); setIssue(null); setQueryTurn(null); setVoiceTicket(undefined); };
    window.addEventListener("pagehide", onPageHide);
    return () => { window.removeEventListener("pagehide", onPageHide); clear(); };
  }, []);

  useEffect(() => {
    if (!view || working) return;
    const expire = window.setTimeout(() => {
      state.current = null;
      conversation.current = null;
      attempt.current = null;
      setView(null);
      setQueryTurn(null);
      setVoiceTicket(undefined);
      setIssue({ code: "expired", canRetry: false });
      waitUntil.current = 0;
    }, Math.max(0, Date.parse(view.expiresAt) - Date.now()));
    return () => window.clearTimeout(expire);
  }, [view, working]);

  function apply(next: CommandView | null, conversationId?: string, question?: string, ticket?: string) {
    state.current = next;
    setView(next);
    setVoiceTicket(ticket);
    setQueryTurn(next?.query && conversationId ? { query: next.query, conversationId, id: conversationId + ":" + next.revision, question } : null);
    if (conversationId && next?.status === "confirmed" && next.preview) {
      setConfirmation({ conversationId, commandId: next.preview.activity.id, revision: next.revision });
    }
  }

  async function send(item: Attempt) {
    if (inflight.current || Date.now() < waitUntil.current) return false;
    const request = item.request;
    const controller = new AbortController();
    inflight.current = controller;
    setIssue(null);
    setWorking(request.action.type === "interpret" ? "understanding" : request.action.type === "edit" ? "correcting"
      : request.action.type === "confirm" ? "confirming" : "updating");
    let timedOut = false;
    const timeout = window.setTimeout(() => { timedOut = true; controller.abort(); }, 35_000);
    function failed(code: CommandError, retryAfter?: number, freshId = true) {
      const canRetry = retryable.has(code) && item.count < 3;
      const retryAt = retryAfter ? Date.now() + retryAfter * 1_000 : undefined;
      waitUntil.current = retryAt ?? 0;
      attempt.current = canRetry ? { ...item, freshId } : null;
      setIssue({ code, canRetry, retryAt });
      return false;
    }
    try {
      if (!navigator.onLine) return failed("network", undefined, false);
      const response = await fetch("/api/commands", {
        method: "POST", credentials: "same-origin", cache: "no-store", signal: controller.signal,
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(request),
      });
      const result = commandResponseSchema.safeParse(await response.json().catch(() => null));
      if (inflight.current !== controller) return false;
      if (!result.success) return failed(response.status === 401 ? "authentication" : "network", undefined, false);
      if (result.data.ok) {
        if (!response.ok) return failed("network", undefined, false);
        apply(result.data.view, request.conversationId, request.action.type === "interpret" ? request.action.transcript : undefined, result.data.voiceTicket);
        attempt.current = null;
        return true;
      }
      const { code, retryAfter } = result.data;
      if (code === "stale" && result.data.view) apply(result.data.view, request.conversationId);
      if (code === "expired" || code === "authentication") {
        apply(null);
        conversation.current = null;
      }
      return failed(code, retryAfter, code !== "busy" || !retryAfter);
    } catch {
      if (inflight.current !== controller) return false;
      return failed(timedOut ? "timeout" : "network", undefined, false);
    } finally {
      window.clearTimeout(timeout);
      if (inflight.current === controller) {
        inflight.current = null;
        setWorking(null);
      }
    }
  }

  function act(action: CommandAction) {
    conversation.current ??= newId();
    const current = state.current;
    const next = { request: {
      action, conversationId: conversation.current, requestId: newId(),
      revision: current?.revision ?? 0, pendingId: current?.pendingId ?? null, language, activePondId,
    }, count: 1, freshId: false };
    if (!inflight.current && Date.now() < waitUntil.current) {
      attempt.current = { ...next, count: 0 };
      setIssue((previous) => previous ? { ...previous, canRetry: true } : previous);
      return Promise.resolve(false);
    }
    return send(next);
  }

  function retry() {
    const item = attempt.current;
    if (!item || item.count >= 3) return;
    const request = { ...item.request, requestId: item.freshId ? newId() : item.request.requestId };
    void send({ ...item, request, count: item.count + 1 });
  }

  function startNew() {
    state.current = null;
    conversation.current = null;
    attempt.current = null;
    waitUntil.current = 0;
    setView(null);
    setQueryTurn(null);
    setVoiceTicket(undefined);
    setConfirmation(null);
    setIssue(null);
  }

  return { view, working, issue, act, retry, confirmation, startNew, queryTurn, voiceTicket };
}
