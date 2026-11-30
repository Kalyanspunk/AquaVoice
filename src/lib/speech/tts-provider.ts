import { z } from "zod";

import { jsonBody } from "@/lib/http/body";
import { TtsFailure, type VoiceAvailability, type VoicePhrase, voicePhrases, speakerSchema } from "./tts-contracts";

const maxAudio = 2 * 1024 * 1024;
const resultSchema = z.object({ request_id: z.string().min(1).max(128), audios: z.array(z.string().max(Math.ceil(maxAudio / 3) * 4)
  .regex(/^[A-Za-z0-9+/]+={0,2}$/)).length(1) });
export interface SynthesisProvider {
  synthesize(text: string, language: "en" | "te", voice: NonNullable<VoiceAvailability["speaker"]>, signal: AbortSignal): Promise<Uint8Array<ArrayBuffer>>;
}

export function sarvamProvider(apiKey: string, send: typeof fetch = fetch): SynthesisProvider {
  return {
    async synthesize(text, language, speaker, signal) {
      const voice = speakerSchema.safeParse(speaker);
      if (text.length < 1 || text.length > 700 || !voice.success) throw new TtsFailure("invalid");
      const response = await send("https://api.sarvam.ai/text-to-speech", {
        method: "POST", signal, cache: "no-store", headers: { "Content-Type": "application/json", "api-subscription-key": apiKey },
        body: JSON.stringify({ text, model: "bulbul:v3", language_code: language === "te" ? "te-IN" : "en-IN",
          speaker: voice.data, output_audio_codec: "wav" }),
      });
      if (!response.ok) {
        void response.body?.cancel().catch(() => {});
        throw new TtsFailure(response.status === 429 ? "limited" : "provider");
      }
      const valid = resultSchema.safeParse(await jsonBody(response, Math.ceil(maxAudio / 3) * 4 + 512, signal));
      if (!valid.success) throw new TtsFailure("provider");
      const bytes = Buffer.from(valid.data.audios[0], "base64");
      if (bytes.length < 44 || bytes.length > maxAudio || bytes.toString("ascii", 0, 4) !== "RIFF" ||
          bytes.toString("ascii", 8, 12) !== "WAVE") throw new TtsFailure("provider");
      return Uint8Array.from(bytes);
    },
  };
}

export function phraseText(phrase: VoicePhrase, language: "en" | "te") {
  return voicePhrases[phrase][language];
}
