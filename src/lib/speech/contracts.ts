import { z } from "zod";

export const AUDIO_LIMITS = {
  maxDurationMs: 60_000,
  minDurationMs: 650,
  maxBytes: 4 * 1024 * 1024,
  multipartOverhead: 16 * 1024,
  quietRms: 0.012,
  silenceRms: 0.0015,
  silenceDurationMs: 1_600,
  clipPeak: 0.98,
  providerTimeoutMs: 30_000,
  clientTimeoutMs: 50_000,
} as const;

export const speechLanguageSchema = z.enum(["auto", "te", "en"]);
export type SpeechLanguage = z.infer<typeof speechLanguageSchema>;
export const speechRequestIdSchema = z.uuidv4();
export const languageCodeSchema = z.string().regex(/^[a-z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/).max(32);

export const speechErrorSchema = z.enum([
  "invalidRequest", "invalidAudio", "emptyAudio", "tooShort", "tooLong", "tooLarge", "silence",
  "offline", "timeout", "auth", "rateLimited", "unconfigured", "providerUnavailable",
  "emptyTranscript", "duplicate", "cancelled",
]);
export type SpeechError = z.infer<typeof speechErrorSchema>;
export type RecorderError = "micDenied" | "micUnavailable" | "unsupported" | "insecure" | "recordingFailed";

export const transcriptionResultSchema = z.object({
  transcript: z.string().trim().min(1).max(20_000),
  provider: z.string().regex(/^[a-z][a-z0-9-]{0,39}$/),
  processingMs: z.number().int().nonnegative(),
  requestId: speechRequestIdSchema,
  language: languageCodeSchema.optional(),
  languages: z.array(languageCodeSchema).min(1).max(12).optional(),
});
export type TranscriptionResult = z.infer<typeof transcriptionResultSchema>;

export const transcriptionResponseSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), result: transcriptionResultSchema }),
  z.object({
    ok: z.literal(false),
    error: z.object({ code: speechErrorSchema, retryAfter: z.number().int().positive().optional() }),
  }),
]);
export type TranscriptionResponse = z.infer<typeof transcriptionResponseSchema>;

export interface SpeechProvider {
  readonly id: string;
  transcribe(input: { audio: File; language: SpeechLanguage; signal: AbortSignal }): Promise<{ text: string; languages?: string[] }>;
}

export class SpeechFailure extends Error {
  constructor(readonly code: SpeechError) {
    super(code);
    this.name = "SpeechFailure";
  }
}
