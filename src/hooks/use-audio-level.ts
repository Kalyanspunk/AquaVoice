"use client";

import { useCallback, useRef, useState } from "react";

import { AUDIO_LIMITS } from "@/lib/speech/contracts";
import type { LevelSummary } from "@/lib/speech/recording";

type MeterSession = {
  context: AudioContext;
  source?: MediaStreamAudioSourceNode;
  analyser?: AnalyserNode;
  frame?: number;
  frames: number;
  silentFrames: number;
  clippedFrames: number;
  rmsSum: number;
};

export function useAudioLevel() {
  const current = useRef<MeterSession | null>(null);
  const [reading, setReading] = useState<{ rms: number; points: number[] }>();

  const stop = useCallback((publish: boolean): LevelSummary | undefined => {
    const meter = current.current;
    current.current = null;
    if (publish) setReading(undefined);
    if (!meter) return;
    if (meter.frame !== undefined) cancelAnimationFrame(meter.frame);
    meter.source?.disconnect();
    meter.analyser?.disconnect();
    if (meter.context.state !== "closed") void meter.context.close().catch(() => {});
    if (!meter.frames) return;
    return {
      frames: meter.frames, silentFrames: meter.silentFrames,
      clippedFrames: meter.clippedFrames, meanRms: meter.rmsSum / meter.frames,
    };
  }, []);

  const prepare = useCallback(() => {
    if (typeof AudioContext === "undefined") return;
    try {
      const context = new AudioContext();
      current.current = { context, frames: 0, silentFrames: 0, clippedFrames: 0, rmsSum: 0 };
      if (context.state === "suspended") void context.resume().catch(() => {});
    } catch { /* Recording can continue without amplitude measurements. */ }
  }, []);

  const attach = useCallback((stream: MediaStream) => {
    const meter = current.current;
    if (!meter) return;
    try {
      const analyser = meter.context.createAnalyser();
      analyser.fftSize = 1024;
      const source = meter.context.createMediaStreamSource(stream);
      meter.analyser = analyser;
      meter.source = source;
      source.connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      let last = 0;
      const sample = (now: number) => {
        if (current.current !== meter) return;
        meter.frame = requestAnimationFrame(sample);
        if (meter.context.state !== "running" || now - last < 40) return;
        last = now;
        analyser.getFloatTimeDomainData(samples);
        let energy = 0;
        let peak = 0;
        const points = Array<number>(24).fill(0);
        for (let index = 0; index < samples.length; index++) {
          const magnitude = Math.abs(samples[index]);
          energy += magnitude * magnitude;
          peak = Math.max(peak, magnitude);
          const bin = Math.floor(index * points.length / samples.length);
          points[bin] = Math.max(points[bin], magnitude);
        }
        const rms = Math.sqrt(energy / samples.length);
        meter.frames++;
        meter.rmsSum += rms;
        if (rms < AUDIO_LIMITS.silenceRms) meter.silentFrames++;
        if (peak >= AUDIO_LIMITS.clipPeak) meter.clippedFrames++;
        setReading({ rms, points });
      };
      meter.frame = requestAnimationFrame(sample);
    } catch {
      stop(true);
    }
  }, [stop]);

  return { reading, prepare, attach, stop };
}
