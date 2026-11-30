"use client";

import { useEffect, useRef, useState } from "react";

import { newId } from "@/lib/farm/data";
import { AUDIO_LIMITS, transcriptionResponseSchema, type SpeechError, type SpeechLanguage, type TranscriptionResult } from "@/lib/speech/contracts";
import { extensionForMime, validateCapture, type Capture } from "@/lib/speech/recording";

export type TranscriptionState =
  | { phase: "idle" | "validating" | "transcribing" }
  | { phase: "ready"; result: TranscriptionResult }
  | { phase: "error"; error: SpeechError; canRetry: boolean; retryAt?: number };

type Attempt = { capture: Capture; requestId: string; language: SpeechLanguage; count: number; retryAt?: number };

const retryable = new Set<SpeechError>(["offline", "timeout", "rateLimited", "providerUnavailable"]);

function responseError(status: number): SpeechError {
  if (status === 401 || status === 403) return "auth";
  if (status === 413) return "tooLarge";
  if (status === 429) return "rateLimited";
  if (status === 504) return "timeout";
  return "providerUnavailable";
}

export function useTranscription() {
  const [state, setState] = useState<TranscriptionState>({ phase: "idle" });
  const controller = useRef<AbortController | null>(null);
  const retry = useRef<Attempt | null>(null);

  useEffect(() => {
    const clear = () => {
      controller.current?.abort();
      controller.current = null;
      retry.current = null;
    };
    const onPageHide = () => { clear(); setState({ phase: "idle" }); };
    window.addEventListener("pagehide", onPageHide);
    return () => { window.removeEventListener("pagehide", onPageHide); clear(); };
  }, []);

  function clear() {
    controller.current?.abort();
    controller.current = null;
    retry.current = null;
    setState({ phase: "idle" });
  }

  async function send(capture: Capture, language: SpeechLanguage) {
    if (controller.current) return false;
    const previous = retry.current;
    let attempt: Attempt = previous?.capture === capture
      ? previous : { capture, requestId: newId(), language, count: 0 };
    if (attempt.count >= 2 || (attempt.retryAt && Date.now() < attempt.retryAt)) return false;
    retry.current = attempt;
    const current = new AbortController();
    controller.current = current;
    function fail(error: SpeechError, delay?: number): false {
      const canRetry = retryable.has(error) && attempt.count < 2;
      const retryAt = delay ? Date.now() + delay * 1_000 : undefined;
      retry.current = canRetry ? { ...attempt, retryAt } : null;
      setState({ phase: "error", error, canRetry, retryAt });
      return false;
    }
    let timedOut = false;
    let timer: number | undefined;
    try {
      setState({ phase: "validating" });
      await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
      if (controller.current !== current) return false;
      const problem = validateCapture(capture);
      if (problem) return fail(problem);
      if (!navigator.onLine) return fail("offline");
      attempt = { ...attempt, count: attempt.count + 1 };
      retry.current = attempt;
      setState({ phase: "transcribing" });
      timer = window.setTimeout(() => {
        timedOut = true;
        current.abort();
      }, AUDIO_LIMITS.clientTimeoutMs);
      const body = new FormData();
      body.append("audio", capture.blob, `aquavoice.${extensionForMime(capture.mime)}`);
      body.append("language", attempt.language);
      const response = await fetch("/api/transcribe", {
        method: "POST", body, signal: current.signal, cache: "no-store", credentials: "same-origin",
        headers: { "X-AquaVoice-Request-Id": attempt.requestId },
      });
      const parsed = transcriptionResponseSchema.safeParse(await response.json().catch(() => null));
      if (controller.current !== current) return false;
      if (!parsed.success) return fail(responseError(response.status));
      if (!parsed.data.ok) return fail(parsed.data.error.code, parsed.data.error.retryAfter);
      if (!response.ok || parsed.data.result.requestId !== attempt.requestId) return fail("providerUnavailable");
      retry.current = null;
      setState({ phase: "ready", result: parsed.data.result });
      return parsed.data.result;
    } catch {
      if (controller.current !== current) return false;
      return fail(timedOut ? "timeout" : "offline");
    } finally {
      if (timer !== undefined) window.clearTimeout(timer);
      if (controller.current === current) controller.current = null;
    }
  }

  return { state, send, clear };
}
