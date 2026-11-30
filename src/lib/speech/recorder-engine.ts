import { AUDIO_LIMITS, type RecorderError, type SpeechError } from "./contracts";
import { extensionForMime, selectRecordingMime, type Capture, type LevelSummary } from "./recording";

export type RecorderState =
  | { phase: "idle" | "permission" | "cancelled" }
  | { phase: "listening" | "stopping"; elapsedMs: number }
  | { phase: "stopped"; capture: Capture }
  | { phase: "error"; error: RecorderError | SpeechError };

export type RecorderRuntime = {
  readiness: () => RecorderError | undefined;
  getStream: () => Promise<MediaStream>;
  createRecorder: (stream: MediaStream) => MediaRecorder;
  now: () => number;
  every: (callback: () => void, ms: number) => number;
  after: (callback: () => void, ms: number) => number;
  clearEvery: (id: number) => void;
  clearAfter: (id: number) => void;
};

type Meter = {
  prepare: () => void;
  attach: (stream: MediaStream) => void;
  stop: (publish: boolean) => LevelSummary | undefined;
};

type Session = {
  stream?: MediaStream;
  recorder?: MediaRecorder;
  chunks: Blob[];
  bytes: number;
  startedAt: number;
  elapsedMs: number;
  duration?: number;
  tick?: number;
  flush?: number;
  level?: LevelSummary;
};
const initial: RecorderState = { phase: "idle" };

function stopTracks(stream?: MediaStream) {
  stream?.getTracks().forEach((track) => track.stop());
}

function permissionFailure(error: unknown): RecorderError {
  const name = error instanceof Error ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "micDenied";
  if (name === "NotFoundError" || name === "NotReadableError" || name === "OverconstrainedError" || name === "AbortError") return "micUnavailable";
  if (name === "NotSupportedError") return "unsupported";
  return "recordingFailed";
}

export class RecorderEngine {
  private state: RecorderState = initial;
  private readonly listeners = new Set<() => void>();
  private active: Session | null = null;
  private permissionPending = false;

  constructor(private readonly runtime: RecorderRuntime, private readonly meter: Meter) {}

  getSnapshot = () => this.state;
  getServerSnapshot = () => initial;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  private publish(state: RecorderState) {
    this.state = state;
    this.listeners.forEach((listen) => listen());
  }

  start = async () => {
    if (this.active || this.permissionPending) return;
    const unavailable = this.runtime.readiness();
    if (unavailable) { this.publish({ phase: "error", error: unavailable }); return; }
    const session: Session = { chunks: [], bytes: 0, startedAt: 0, elapsedMs: 0 };
    this.active = session;
    this.permissionPending = true;
    this.publish({ phase: "permission" });
    let stream: MediaStream;
    try {
      this.meter.prepare();
      stream = await this.runtime.getStream();
    } catch (error) {
      if (this.active === session) this.fail(permissionFailure(error));
      return;
    } finally {
      this.permissionPending = false;
    }
    if (this.active !== session) { stopTracks(stream); return; }

    session.stream = stream;
    try {
      const recorder = this.runtime.createRecorder(stream);
      session.recorder = recorder;
      recorder.ondataavailable = ({ data }) => {
        if (this.active !== session || !data.size) return;
        if (session.bytes + data.size > AUDIO_LIMITS.maxBytes) { this.fail("tooLarge"); return; }
        session.bytes += data.size;
        session.chunks.push(data);
      };
      recorder.onerror = () => { if (this.active === session) this.fail("recordingFailed"); };
      recorder.onstop = () => this.finish(session);
      stream.getAudioTracks().forEach((track) => track.addEventListener("ended", () => {
        if (this.active === session && session.recorder?.state === "recording") this.stop();
      }, { once: true }));
      recorder.start(800);
      session.startedAt = this.runtime.now();
      this.meter.attach(stream);
      session.tick = this.runtime.every(() => {
        if (this.active !== session || this.state.phase !== "listening") return;
        const elapsedMs = Math.min(AUDIO_LIMITS.maxDurationMs, this.runtime.now() - session.startedAt);
        this.publish({ phase: "listening", elapsedMs });
      }, 200);
      session.duration = this.runtime.after(this.stop, AUDIO_LIMITS.maxDurationMs);
      this.publish({ phase: "listening", elapsedMs: 0 });
    } catch (error) {
      this.fail(permissionFailure(error));
    }
  };

  stop = () => {
    const session = this.active;
    if (!session?.recorder || this.state.phase !== "listening") return;
    session.elapsedMs = Math.min(AUDIO_LIMITS.maxDurationMs, this.runtime.now() - session.startedAt);
    this.publish({ phase: "stopping", elapsedMs: session.elapsedMs });
    this.clearTimers(session);
    session.level = this.meter.stop(true);
    session.flush = this.runtime.after(() => { if (this.active === session) this.fail("recordingFailed"); }, 2_000);
    if (session.recorder.state !== "inactive") {
      try { session.recorder.stop(); } catch { this.fail("recordingFailed"); }
    }
    stopTracks(session.stream);
    session.stream = undefined;
  };

  cancel = () => {
    this.release(true);
    this.publish({ phase: "cancelled" });
  };

  reset = () => {
    this.release(true);
    this.publish(initial);
  };

  dispose = () => {
    this.release(false);
    this.state = initial;
  };

  private clearTimers(session: Session) {
    if (session.tick !== undefined) this.runtime.clearEvery(session.tick);
    if (session.duration !== undefined) this.runtime.clearAfter(session.duration);
    if (session.flush !== undefined) this.runtime.clearAfter(session.flush);
  }

  private release(publish: boolean) {
    const session = this.active;
    this.active = null;
    if (session) {
      this.clearTimers(session);
      if (session.recorder) {
        session.recorder.ondataavailable = null;
        session.recorder.onstop = null;
        session.recorder.onerror = null;
        if (session.recorder.state !== "inactive") {
          try { session.recorder.stop(); } catch { /* Tracks are released below. */ }
        }
      }
      stopTracks(session.stream);
      session.stream = undefined;
      session.chunks.length = 0;
    }
    this.meter.stop(publish);
  }

  private fail(error: RecorderError | SpeechError) {
    this.release(true);
    this.publish({ phase: "error", error });
  }

  private finish(session: Session) {
    if (this.active !== session) return;
    const mime = session.chunks.find(({ type }) => type)?.type || session.recorder?.mimeType || "";
    const blob = new Blob(session.chunks, { type: mime });
    const durationMs = this.state.phase === "stopping" ? session.elapsedMs :
      Math.min(AUDIO_LIMITS.maxDurationMs, this.runtime.now() - session.startedAt);
    const level = session.level ?? this.meter.stop(true);
    this.release(true);
    if (!blob.size) this.publish({ phase: "error", error: "emptyAudio" });
    else if (!extensionForMime(mime)) this.publish({ phase: "error", error: "invalidAudio" });
    else this.publish({ phase: "stopped", capture: { blob, mime, durationMs, level } });
  }
}

export const browserRecorder: RecorderRuntime = {
  readiness: () => {
    if (!window.isSecureContext) return "insecure";
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") return "unsupported";
  },
  getStream: () => navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    video: false,
  }),
  createRecorder: (stream) => {
    const mimeType = selectRecordingMime((mime) => MediaRecorder.isTypeSupported?.(mime) ?? false);
    return new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 48_000 });
  },
  now: () => performance.now(),
  every: (callback, ms) => window.setInterval(callback, ms),
  after: (callback, ms) => window.setTimeout(callback, ms),
  clearEvery: (id) => window.clearInterval(id),
  clearAfter: (id) => window.clearTimeout(id),
};
