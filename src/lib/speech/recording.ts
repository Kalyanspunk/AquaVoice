import { AUDIO_LIMITS, type SpeechError } from "./contracts";

const recorderTypes = [
  "audio/webm;codecs=opus", "audio/webm", "audio/mp4;codecs=mp4a.40.2", "audio/mp4",
];

export function selectRecordingMime(isSupported: (mime: string) => boolean) {
  return recorderTypes.find(isSupported);
}

export function extensionForMime(mime: string): "webm" | "mp4" | undefined {
  const mediaType = mime.split(";", 1)[0].trim().toLowerCase();
  if (mediaType === "audio/webm") return "webm";
  if (mediaType === "audio/mp4") return "mp4";
}

export type LevelSummary = { frames: number; silentFrames: number; clippedFrames: number; meanRms: number };
export type Capture = { blob: Blob; mime: string; durationMs: number; level?: LevelSummary };
export type AudioGuidance = "quiet" | "clipping";

export function audioGuidance(level?: LevelSummary): AudioGuidance | undefined {
  if (!level || level.frames < 5) return;
  if (level.clippedFrames / level.frames >= 0.08) return "clipping";
  if (level.meanRms < AUDIO_LIMITS.quietRms) return "quiet";
}

export function validateCapture(capture: Capture): SpeechError | undefined {
  if (!capture.blob.size) return "emptyAudio";
  if (capture.blob.size > AUDIO_LIMITS.maxBytes) return "tooLarge";
  if (!extensionForMime(capture.mime)) return "invalidAudio";
  if (capture.durationMs < AUDIO_LIMITS.minDurationMs) return "tooShort";
  const { level } = capture;
  if (level && capture.durationMs >= AUDIO_LIMITS.silenceDurationMs && level.frames >= 10 &&
    level.silentFrames / level.frames >= 0.98 && level.meanRms < AUDIO_LIMITS.silenceRms) return "silence";
}
