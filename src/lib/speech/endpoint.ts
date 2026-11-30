import { z } from "zod";
import { allowsAppOrigin } from "../http/origin";

import { inspectAudio } from "./audio-inspection";
import {
  AUDIO_LIMITS, SpeechFailure, speechLanguageSchema, speechRequestIdSchema,
  transcriptionResultSchema, type SpeechError, type SpeechProvider, type TranscriptionResponse,
} from "./contracts";
import { extensionForMime } from "./recording";

export const quotaResultSchema = z.discriminatedUnion("state", [
  z.object({ state: z.literal("accepted") }),
  z.object({ state: z.literal("forbidden") }),
  z.object({ state: z.literal("duplicate") }),
  z.object({ state: z.literal("limited"), retryAfter: z.number().int().positive() }),
]);
type Quota = { reserve(id: string, signal: AbortSignal): Promise<z.infer<typeof quotaResultSchema>> };

const status: Record<SpeechError, number> = {
  invalidRequest: 400, invalidAudio: 415, emptyAudio: 422, tooShort: 422, tooLong: 422,
  tooLarge: 413, silence: 422, offline: 503, timeout: 504, auth: 401, rateLimited: 429,
  unconfigured: 503, providerUnavailable: 503, emptyTranscript: 422, duplicate: 409, cancelled: 408,
};

function json(body: TranscriptionResponse, statusCode: number, retryAfter?: number) {
  const headers = new Headers({ "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" });
  if (retryAfter) headers.set("Retry-After", String(retryAfter));
  return Response.json(body, { status: statusCode, headers });
}

function error(code: SpeechError, retryAfter?: number, statusCode = status[code]) {
  return json({ ok: false, error: { code, retryAfter } }, statusCode, retryAfter);
}

async function abortable<T>(promise: PromiseLike<T>, signal: AbortSignal): Promise<T> {
  let onAbort: (() => void) | undefined;
  try {
    const abort = new Promise<never>((_, reject) => {
      onAbort = () => reject(signal.reason);
      if (signal.aborted) onAbort();
      else signal.addEventListener("abort", onAbort, { once: true });
    });
    return await Promise.race([promise, abort]);
  } finally {
    if (onAbort) signal.removeEventListener("abort", onAbort);
  }
}

async function audioForm(request: Request, signal: AbortSignal) {
  const contentType = request.headers.get("content-type") ?? "";
  if (!/^multipart\/form-data\s*;/i.test(contentType) || contentType.length > 320 || !request.body) {
    throw new SpeechFailure("invalidRequest");
  }
  const limit = AUDIO_LIMITS.maxBytes + AUDIO_LIMITS.multipartOverhead;
  const rawLength = request.headers.get("content-length");
  if (rawLength !== null) {
    if (!/^\d{1,16}$/.test(rawLength)) throw new SpeechFailure("invalidRequest");
    if (Number(rawLength) > limit) throw new SpeechFailure("tooLarge");
  }
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let count = 0;
  let finished = false;
  try {
    while (!finished) {
      signal.throwIfAborted();
      const value = await abortable(reader.read(), signal);
      if (value.done) { finished = true; break; }
      count += value.value.byteLength;
      if (count > limit) throw new SpeechFailure("tooLarge");
      chunks.push(value.value);
    }
  } finally {
    if (!finished) void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  const body = new Uint8Array(count);
  let offset = 0;
  for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength; }
  try {
    return await new Response(body, { headers: { "Content-Type": contentType } }).formData();
  } catch {
    throw new SpeechFailure("invalidRequest");
  }
}

export function createTranscribeHandler(dependencies: {
  getSession: () => Promise<Quota | null>;
  getProvider: () => SpeechProvider | null;
  getSiteOrigin?: () => string | null;
  providerTimeoutMs?: number;
}) {
  return async function transcribe(request: Request) {
    if (!allowsAppOrigin(request, dependencies.getSiteOrigin?.())) {
      return error("invalidRequest", undefined, 403);
    }
    const budget = AbortSignal.timeout(52_000);
    const signal = AbortSignal.any([request.signal, budget]);
    try {
      const session = await abortable(dependencies.getSession(), signal);
      if (!session) return error("auth");
      const provider = dependencies.getProvider();
      if (!provider) return error("unconfigured");
      const id = speechRequestIdSchema.safeParse(request.headers.get("x-aquavoice-request-id"));
      if (!id.success) return error("invalidRequest");
      const form = await audioForm(request, signal);
      if ([...form.keys()].some((key) => key !== "audio" && key !== "language") ||
        form.getAll("audio").length !== 1 || form.getAll("language").length > 1) return error("invalidRequest");
      const language = speechLanguageSchema.safeParse(form.get("language") ?? "auto");
      const audio = form.get("audio");
      if (!language.success || !(audio instanceof File)) return error("invalidRequest");
      if (!audio.size) return error("emptyAudio");
      if (audio.size > AUDIO_LIMITS.maxBytes) return error("tooLarge");
      const extension = extensionForMime(audio.type);
      if (!extension) return error("invalidAudio");
      const bytes = new Uint8Array(await audio.arrayBuffer());
      const info = inspectAudio(bytes, extension);
      if (!info) return error("invalidAudio");
      if (Math.max(info.durationMs ?? 0, info.minimumDurationMs ?? 0) > AUDIO_LIMITS.maxDurationMs) return error("tooLong");
      if (info.durationMs !== undefined && Math.max(info.durationMs, info.minimumDurationMs ?? 0) < AUDIO_LIMITS.minDurationMs) {
        return error("tooShort");
      }
      signal.throwIfAborted();
      const quota = await abortable(session.reserve(id.data, signal), signal);
      if (quota.state === "limited") return error("rateLimited", quota.retryAfter);
      if (quota.state === "duplicate") return error("duplicate");
      if (quota.state === "forbidden") return error("auth", undefined, 403);

      const timeout = AbortSignal.timeout(dependencies.providerTimeoutMs ?? AUDIO_LIMITS.providerTimeoutMs);
      const providerSignal = AbortSignal.any([signal, timeout]);
      const startedAt = performance.now();
      try {
        providerSignal.throwIfAborted();
        const safeAudio = new File([bytes], `aquavoice.${extension}`, { type: audio.type });
        const result = await abortable(provider.transcribe({ audio: safeAudio, language: language.data, signal: providerSignal }), providerSignal);
        providerSignal.throwIfAborted();
        if (!result.text.trim()) return error("emptyTranscript");
        const validated = transcriptionResultSchema.safeParse({
          transcript: result.text, provider: provider.id,
          processingMs: Math.round(performance.now() - startedAt),
          requestId: id.data, languages: result.languages,
          language: result.languages?.length === 1 ? result.languages[0] : undefined,
        });
        return validated.success ? json({ ok: true, result: validated.data }, 200) : error("providerUnavailable");
      } catch (failure) {
        if (request.signal.aborted) return error("cancelled");
        if (timeout.aborted || budget.aborted) return error("timeout");
        if (failure instanceof SpeechFailure) return error(failure.code);
        return error("providerUnavailable");
      }
    } catch (failure) {
      if (request.signal.aborted) return error("cancelled");
      if (budget.aborted) return error("timeout");
      if (failure instanceof SpeechFailure) return error(failure.code);
      return error("providerUnavailable");
    }
  };
}
