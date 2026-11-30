"use client";

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { speakerSchema, type VoiceAvailability } from "@/lib/speech/tts-contracts";

const key = "aquavoice:device-voice";
const change = "aquavoice:voice-preferences";
const voicePreferences = z.strictObject({
  enabled: z.boolean(), autoplay: z.boolean(), muted: z.boolean(), speed: z.enum(["0.8", "1", "1.2"]),
  language: z.enum(["interface", "en", "te"]), speaker: speakerSchema.optional(), onDevice: z.boolean(),
}).partial();

const subscribe = (listener: () => void) => {
  window.addEventListener(change, listener);
  window.addEventListener("storage", listener);
  return () => { window.removeEventListener(change, listener); window.removeEventListener("storage", listener); };
};
function saved() {
  try { return localStorage.getItem(key) ?? ""; } catch { return ""; }
}
function parsed(raw: string): z.infer<typeof voicePreferences> {
  try { return voicePreferences.parse(JSON.parse(raw)); } catch { return {}; }
}

export function useVoicePreferences(availability: VoiceAvailability) {
  const raw = useSyncExternalStore(subscribe, saved, () => "");
  const preferences = { enabled: true, autoplay: availability.autoplay, muted: false, speed: "1" as const,
    language: availability.language, speaker: availability.speaker, onDevice: false, ...parsed(raw) };
  return {
    preferences,
    update(updates: z.infer<typeof voicePreferences>) {
      try {
        localStorage.setItem(key, JSON.stringify(voicePreferences.parse({ ...parsed(saved()), ...updates })));
        window.dispatchEvent(new Event(change));
      } catch { /* The current browser may disallow preferences storage. */ }
    },
  };
}
