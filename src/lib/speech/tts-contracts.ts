import { z } from "zod";

export const voiceSpeakers = ["priya", "ishita", "shubh", "ratan"] as const;
export const speakerSchema = z.enum(voiceSpeakers);
export const spokenLanguages = z.enum(["en", "te"]);
export const speechTextsSchema = z.strictObject({ en: z.string().trim().min(1).max(700), te: z.string().trim().min(1).max(700) });
export type SpeechTexts = z.infer<typeof speechTextsSchema>;
export const voicePhrases = {
  welcome: { en: "You can record a farm activity or ask about your farm records.", te: "చెరువు పనిని నమోదు చేయండి లేదా మీ సాగు వివరాలు అడగండి." },
  test: { en: "This is the AquaVoice assistant voice.", te: "ఇది ఆక్వావాయిస్ సహాయక స్వరం." },
  retry: { en: "Try again when the connection is available.", te: "కనెక్షన్ వచ్చాక మళ్లీ ప్రయత్నించండి." },
  recordAgain: { en: "Please try recording again.", te: "దయచేసి మళ్లీ రికార్డ్ చేయండి." },
} satisfies Record<string, SpeechTexts>;
export type VoicePhrase = keyof typeof voicePhrases;
const phrase = z.enum(["welcome", "test", "retry", "recordAgain"]);
const options = { language: spokenLanguages, speaker: speakerSchema.optional(), requestId: z.uuid() };
export const ttsRequestSchema = z.union([
  z.strictObject({ ...options, ticket: z.string().min(60).max(8000) }),
  z.strictObject({ ...options, phrase }),
]);
export const ttsErrorSchema = z.enum(["authentication", "forbidden", "invalid", "expired", "configuration", "limited", "timeout", "provider"]);
export type TtsError = z.infer<typeof ttsErrorSchema>;
export type VoiceAvailability = { provider: "sarvam" | "browser" | "off"; language: "en" | "te" | "interface"; autoplay: boolean; speaker?: z.infer<typeof speakerSchema> };
export const browserVoice: VoiceAvailability = { provider: "browser", language: "interface", autoplay: false };
export class TtsFailure extends Error {
  constructor(readonly code: TtsError) { super(code); }
}
