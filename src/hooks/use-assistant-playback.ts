"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";

import { newId } from "@/lib/farm/data";
import { chooseDeviceVoice, playbackError, type PlaybackState, type VoiceResponse } from "@/lib/speech/playback";
import type { VoiceAvailability } from "@/lib/speech/tts-contracts";
import { useVoicePreferences } from "./use-voice-preferences";

type Active = { controller: AbortController; audio?: HTMLAudioElement; url?: string; utterance?: SpeechSynthesisUtterance };
type Display = { id: string; state: PlaybackState; progress?: number };
const maxAudio = 2 * 1024 * 1024;

export function useAssistantPlayback(source: VoiceResponse | undefined, availability: VoiceAvailability, language: "en" | "te", suspended = false) {
  const { preferences, update } = useVoicePreferences(availability);
  const [display, setDisplay] = useState<Display | null>(null);
  const current = useRef<Active | null>(null);
  const blobs = useRef(new Map<string, Blob>());
  const heard = useRef<string | undefined>(undefined);
  const voices = useRef<SpeechSynthesisVoice[]>([]);
  const spoken = preferences.language === "interface" ? language : preferences.language;
  const enabled = preferences.enabled && availability.provider !== "off";
  const sourceId = source?.id ?? "";
  const state = display?.id === sourceId ? display.state : "idle";

  useEffect(() => {
    const device = window.speechSynthesis;
    const inspect = () => { voices.current = device?.getVoices() ?? []; };
    inspect();
    device?.addEventListener("voiceschanged", inspect);
    return () => device?.removeEventListener("voiceschanged", inspect);
  }, []);

  function release() {
    const play = current.current;
    if (!play) return;
    current.current = null;
    play.controller.abort();
    if (play.audio) {
      play.audio.pause();
      play.audio.removeAttribute("src");
      play.audio.load();
    }
    if (play.url) URL.revokeObjectURL(play.url);
    if (play.utterance) window.speechSynthesis?.cancel();
  }

  function stop() { release(); setDisplay(null); }

  function mark(play: Active, state: PlaybackState, progress?: number) {
    if (current.current === play) setDisplay({ id: sourceId, state, progress });
  }

  function finish(play: Active) {
    if (current.current !== play) return;
    mark(play, "finished");
    release();
  }

  function deviceSpeech(play: Active, text: string) {
    const engine = window.speechSynthesis;
    const voice = chooseDeviceVoice(voices.current.length ? voices.current : (engine?.getVoices() ?? []), spoken);
    if (!engine || !voice || !("SpeechSynthesisUtterance" in window)) { mark(play, "no_voice"); return; }
    const utterance = new SpeechSynthesisUtterance(text);
    play.utterance = utterance;
    utterance.voice = voice;
    utterance.lang = voice.lang;
    utterance.rate = Number(preferences.speed);
    utterance.onstart = () => mark(play, "playing");
    utterance.onpause = () => mark(play, "paused");
    utterance.onresume = () => mark(play, "playing");
    utterance.onend = () => finish(play);
    utterance.onerror = event => mark(play, event.error === "not-allowed" ? "blocked" : "failed");
    engine.speak(utterance);
  }

  async function cloudAudio(play: Active, key: string, request: { phrase: string } | { ticket: string }) {
    let blob = blobs.current.get(key);
    if (!blob) {
      const response = await fetch("/api/tts", {
        method: "POST", cache: "no-store", credentials: "same-origin",
        signal: AbortSignal.any([play.controller.signal, AbortSignal.timeout(12_000)]),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...request, language: spoken, speaker: preferences.speaker, requestId: newId() }),
      });
      if (!response.ok || response.headers.get("content-type") !== "audio/wav" ||
          Number(response.headers.get("content-length")) > maxAudio) throw new Error("Speech unavailable");
      blob = await response.blob();
      if (current.current !== play) return;
      if (!blob.size || blob.size > maxAudio) throw new Error("Audio could not be validated");
      if (blobs.current.size >= 5) {
        const oldest = blobs.current.keys().next().value;
        if (oldest) blobs.current.delete(oldest);
      }
      blobs.current.set(key, blob);
    }
    if (current.current !== play) return;
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    play.audio = audio;
    play.url = url;
    audio.playbackRate = Number(preferences.speed);
    audio.onplaying = () => mark(play, "playing");
    audio.onpause = () => { if (!audio.ended) mark(play, "paused"); };
    audio.onended = () => finish(play);
    audio.onerror = () => mark(play, "failed");
    audio.ontimeupdate = () => {
      if (!audio.paused && Number.isFinite(audio.duration) && audio.duration > 0) mark(play, "playing", audio.currentTime / audio.duration);
    };
    await audio.play();
    mark(play, "playing");
  }

  async function play() {
    if (!source || !enabled || preferences.muted || suspended) return;
    if (state === "paused" && current.current?.audio) {
      const active = current.current;
      try { await active.audio?.play(); } catch (error) { mark(active, playbackError(error)); }
      return;
    }
    if (state === "paused" && current.current?.utterance) { window.speechSynthesis?.resume(); return; }
    release();
    const active: Active = { controller: new AbortController() };
    current.current = active;
    mark(active, "loading");
    const request = source.ticket ? { ticket: source.ticket } : source.phrase ? { phrase: source.phrase } : null;
    if (availability.provider === "sarvam" && !preferences.onDevice && request) {
      try {
        await cloudAudio(active, [source.id, spoken, preferences.speaker].join(":"), request);
        return;
      } catch (error) {
        if (current.current !== active) return;
        if (playbackError(error) === "blocked") { mark(active, "blocked"); return; }
      }
    }
    try { deviceSpeech(active, source.texts[spoken]); } catch { mark(active, "failed"); }
  }

  function pause() {
    const active = current.current;
    if (!active) return;
    if (active.audio) active.audio.pause();
    else if (active.utterance) window.speechSynthesis?.pause();
    mark(active, "paused");
  }

  const autoplay = useEffectEvent(() => {
    if (!source || source.manualOnly || !enabled || suspended || preferences.muted || !preferences.autoplay || heard.current === source.id) return;
    heard.current = source.id;
    void play();
  });

  useEffect(() => {
    const frame = window.setTimeout(() => { if (!current.current) setDisplay(null); autoplay(); }, 0);
    return () => { window.clearTimeout(frame); release(); };
  }, [sourceId, enabled, suspended, preferences.autoplay, preferences.muted, spoken, preferences.speaker, preferences.speed, preferences.onDevice]);

  useEffect(() => {
    const cache = blobs.current;
    return () => cache.clear();
  }, []);

  return { play, pause, stop, enabled, suspended, muted: preferences.muted, spoken, state,
    progress: display?.id === sourceId ? display.progress : undefined,
    mute: () => { if (!preferences.muted) stop(); update({ muted: !preferences.muted }); } };
}
