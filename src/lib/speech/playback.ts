import type { SpeechTexts, VoicePhrase } from "./tts-contracts";

export type VoiceResponse = { id: string; texts: SpeechTexts; ticket?: string; phrase?: VoicePhrase; manualOnly?: boolean };
export type PlaybackState = "idle" | "loading" | "playing" | "paused" | "finished" | "blocked" | "failed" | "no_voice";

export function chooseDeviceVoice<T extends { lang: string; localService: boolean; default: boolean }>(voices: readonly T[], language: "en" | "te") {
  const local = voices.filter(voice => voice.localService && voice.lang.toLowerCase().split("-")[0] === language);
  return local.find(voice => voice.lang.toLowerCase() === language + "-in") ?? local.find(voice => voice.default) ?? local[0];
}

export function playbackError(error: unknown): PlaybackState {
  return error instanceof DOMException && error.name === "NotAllowedError" ? "blocked" : "failed";
}
