"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

import { useAudioLevel } from "@/hooks/use-audio-level";
import { RecorderEngine, browserRecorder } from "@/lib/speech/recorder-engine";

export function useAudioRecorder() {
  const meter = useAudioLevel();
  const [engine] = useState(() => new RecorderEngine(browserRecorder, {
    prepare: meter.prepare, attach: meter.attach, stop: meter.stop,
  }));
  const state = useSyncExternalStore(engine.subscribe, engine.getSnapshot, engine.getServerSnapshot);

  useEffect(() => {
    const onVisibility = () => {
      if (!document.hidden) return;
      const phase = engine.getSnapshot().phase;
      if (phase === "listening") engine.stop();
      if (phase === "permission") engine.cancel();
    };
    const onPageHide = () => engine.cancel();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
      engine.dispose();
    };
  }, [engine]);

  return { state, reading: meter.reading, start: engine.start, stop: engine.stop, cancel: engine.cancel, reset: engine.reset };
}
