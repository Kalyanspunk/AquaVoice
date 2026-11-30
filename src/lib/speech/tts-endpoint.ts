import { jsonBody, withinSignal } from "@/lib/http/body";
import { rollingLimit } from "@/lib/http/limits";
import { allowsAppOrigin } from "@/lib/http/origin";
import { TtsFailure, type TtsError, type VoiceAvailability, ttsRequestSchema } from "./tts-contracts";
import { phraseText, type SynthesisProvider } from "./tts-provider";
import { verifySpeech } from "./tts-ticket";

const statuses: Record<TtsError, number> = { authentication: 401, forbidden: 403, invalid: 400, expired: 409, configuration: 503,
  limited: 429, timeout: 504, provider: 502 };
const privateHeaders = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" };
const fail = (code: TtsError) => Response.json({ ok: false, code }, { status: statuses[code], headers: privateHeaders });
const perMinute = rollingLimit(12, 60_000);
const perDay = rollingLimit(120, 86_400_000);

export function createTtsHandler(deps: {
  getAccount(signal: AbortSignal): Promise<string | null>;
  getService(): { provider: SynthesisProvider; secret: string; speaker: NonNullable<VoiceAvailability["speaker"]> } | null;
  origin?: () => string | null;
  rateLimit?: (account: string) => boolean;
  timeoutMs?: number;
}) {
  return async (request: Request) => {
    if (!allowsAppOrigin(request, deps.origin?.())) return fail("forbidden");
    const start = performance.now();
    const deadline = AbortSignal.timeout(deps.timeoutMs ?? 10_000);
    const signal = AbortSignal.any([request.signal, deadline]);
    try {
      const account = await withinSignal(deps.getAccount(signal), signal);
      if (!account) return fail("authentication");
      const parsed = ttsRequestSchema.safeParse(await jsonBody(request, 9000, signal));
      if (!parsed.success) return fail("invalid");
      const input = parsed.data;
      const service = deps.getService();
      if (!service) return fail("configuration");
      const text = "ticket" in input ? verifySpeech(input.ticket, account, service.secret)?.[input.language] : phraseText(input.phrase, input.language);
      if (!text) return fail("expired");
      if (!(deps.rateLimit ?? ((id: string) => perMinute(id) && perDay(id)))(account)) return fail("limited");
      const audio = await withinSignal(service.provider.synthesize(text, input.language, input.speaker ?? service.speaker, signal), signal);
      return new Response(audio, { headers: { ...privateHeaders, "Content-Type": "audio/wav", "Content-Length": String(audio.length),
        "Server-Timing": "tts;dur=" + Math.round(performance.now() - start) } });
    } catch (error) {
      if (deadline.aborted) return fail("timeout");
      return fail(error instanceof TtsFailure ? error.code : "provider");
    }
  };
}
