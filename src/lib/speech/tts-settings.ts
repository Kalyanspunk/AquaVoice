import "server-only";

import { voiceExecutionSecret } from "@/lib/commands/settings";
import { type SpeechTexts, type VoiceAvailability, speakerSchema } from "./tts-contracts";
import { sarvamProvider } from "./tts-provider";
import { signSpeech } from "./tts-ticket";

export function voiceAvailability(): VoiceAvailability {
  const provider = process.env.TTS_PROVIDER;
  const language = process.env.TTS_DEFAULT_LANGUAGE;
  return { provider: provider === "off" ? "off" : provider === "sarvam" ? "sarvam" : "browser",
    language: language === "te" || language === "te-IN" ? "te" : language === "en" || language === "en-IN" ? "en" : "interface",
    autoplay: process.env.TTS_AUTOPLAY === "true", speaker: speakerSchema.safeParse(process.env.TTS_SARVAM_SPEAKER).data ?? "priya" };
}

export function cloudVoice() {
  const availability = voiceAvailability();
  const key = process.env.SARVAM_API_KEY;
  const secret = voiceExecutionSecret();
  return availability.provider === "sarvam" && key && secret
    ? { provider: sarvamProvider(key), secret, speaker: availability.speaker ?? "priya" } : null;
}

export function cloudSpeechTicket(account: string, texts: SpeechTexts) {
  const secret = voiceExecutionSecret();
  return voiceAvailability().provider === "sarvam" && secret ? signSpeech(account, texts, secret) : undefined;
}
