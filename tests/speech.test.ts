import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

import { AUDIO_LIMITS, transcriptionResponseSchema, type SpeechProvider } from "../src/lib/speech/contracts";
import { createTranscribeHandler } from "../src/lib/speech/endpoint";
import { RecorderEngine, type RecorderRuntime } from "../src/lib/speech/recorder-engine";
import { audioGuidance, extensionForMime, selectRecordingMime, validateCapture } from "../src/lib/speech/recording";

function element(id: number[], payload: Uint8Array) {
  assert.ok(payload.length < 127);
  return Buffer.concat([Buffer.from([...id, 128 | payload.length]), payload]);
}

function webm(durationMs = 1_900) {
  const duration = Buffer.alloc(8);
  duration.writeDoubleBE(durationMs);
  const header = element([0x1a, 0x45, 0xdf, 0xa3], element([0x42, 0x82], Buffer.from("webm")));
  const info = element([0x15, 0x49, 0xa9, 0x66], element([0x44, 0x89], duration));
  const tracks = element([0x16, 0x54, 0xae, 0x6b], element([0xae], element([0x83], Buffer.from([2]))));
  const cluster = element([0x1f, 0x43, 0xb6, 0x75], Buffer.concat([
    element([0xe7], Buffer.from([0])),
    element([0xa3], Buffer.from([0x81, 0, 0, 0x80, 1])),
  ]));
  return new Uint8Array(Buffer.concat([header, element([0x18, 0x53, 0x80, 0x67], Buffer.concat([info, tracks, cluster]))]));
}

function upload({ id = randomUUID(), audio = new File([webm()], "voice.webm", { type: "audio/webm" }),
  language = "auto", origin, signal }: { id?: string; audio?: File; language?: string; origin?: string; signal?: AbortSignal } = {}) {
  const body = new FormData();
  body.set("audio", audio);
  body.set("language", language);
  const headers = new Headers({ "X-AquaVoice-Request-Id": id });
  if (origin) headers.set("Origin", origin);
  return new Request("https://farm.example/api/transcribe", { method: "POST", headers, body, signal });
}

test("MIME preferences and audio quality checks", () => {
  assert.equal(selectRecordingMime(() => true), "audio/webm;codecs=opus");
  assert.equal(selectRecordingMime((mime) => mime === "audio/mp4"), "audio/mp4");
  assert.equal(selectRecordingMime(() => false), undefined);
  assert.equal(extensionForMime("audio/mp4;codecs=mp4a.40.2"), "mp4");
  assert.equal(extensionForMime("video/webm"), undefined);
  const capture = { blob: new Blob([webm()]), mime: "audio/webm", durationMs: 1_900 };
  const silent = { frames: 40, silentFrames: 40, clippedFrames: 0, meanRms: 0.001 };
  const quiet = { ...silent, silentFrames: 0, meanRms: 0.006 };
  assert.equal(validateCapture(capture), undefined);
  assert.equal(validateCapture({ ...capture, blob: new Blob() }), "emptyAudio");
  assert.equal(validateCapture({ ...capture, durationMs: 600 }), "tooShort");
  assert.equal(validateCapture({ ...capture, level: silent }), "silence");
  assert.equal(validateCapture({ ...capture, level: quiet }), undefined);
  assert.equal(validateCapture({ ...capture, blob: new Blob([new ArrayBuffer(AUDIO_LIMITS.maxBytes + 1)]) }), "tooLarge");
  assert.equal(audioGuidance(quiet), "quiet");
  assert.equal(audioGuidance({ ...quiet, clippedFrames: 10 }), "clipping");
});

test("unauthenticated or cross-origin requests never reach the paid provider", async () => {
  let sessionChecks = 0;
  const handler = createTranscribeHandler({
    getSession: async () => { sessionChecks++; return null; },
    getProvider: () => assert.fail("provider was accessed without a session"),
  });
  assert.equal((await handler(upload({ origin: "https://other.example" }))).status, 403);
  assert.equal(sessionChecks, 0);
  const response = await handler(upload());
  assert.equal(response.status, 401);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(sessionChecks, 1);
});

test("local uploads use the incoming host when Next normalizes the request URL", async () => {
  let checked = 0;
  const handler = createTranscribeHandler({
    getSession: async () => { checked++; return null; },
    getProvider: () => assert.fail("provider was accessed without a session"),
    getSiteOrigin: () => "http://localhost:3000",
  });
  const request = (origin: string, site: string) => new Request("http://localhost:3000/api/transcribe", {
    method: "POST", headers: { Host: "127.0.0.1:3000", Origin: origin, "Sec-Fetch-Site": site },
  });
  assert.equal((await handler(request("http://127.0.0.1:3000", "same-origin"))).status, 401);
  assert.equal((await handler(request("http://127.0.0.1:3000", "cross-site"))).status, 403);
  assert.equal((await handler(request("http://127.0.0.1:3001", "same-site"))).status, 403);
  assert.equal(checked, 1);
});

test("checks file signature, duration and size before claiming the request ID", async () => {
  const handler = createTranscribeHandler({
    getSession: async () => ({ reserve: async () => assert.fail("invalid request reached the quota ledger") }),
    getProvider: () => ({ id: "mock", transcribe: async () => assert.fail("invalid audio reached the provider") }),
  });
  async function rejects(audio: File, status: number, code: string) {
    const response = await handler(upload({ audio }));
    assert.equal(response.status, status);
    assert.equal((await response.json()).error.code, code);
  }
  await rejects(new File([], "voice.webm", { type: "audio/webm" }), 422, "emptyAudio");
  await rejects(new File(["mislabeled"], "voice.webm", { type: "audio/webm" }), 415, "invalidAudio");
  await rejects(new File([webm(600)], "voice.webm", { type: "audio/webm" }), 422, "tooShort");
  await rejects(new File([webm(60_001)], "voice.webm", { type: "audio/webm" }), 422, "tooLong");
  await rejects(new File([new ArrayBuffer(AUDIO_LIMITS.maxBytes + 1)], "voice.webm", { type: "audio/webm" }), 413, "tooLarge");

  const request = upload();
  const oversized = new Request(request.url, {
    method: "POST", headers: request.headers,
    body: new ReadableStream({ start: (controller) => {
      controller.enqueue(new Uint8Array(AUDIO_LIMITS.maxBytes + AUDIO_LIMITS.multipartOverhead + 1));
      controller.close();
    } }),
    duplex: "half",
  } as RequestInit);
  assert.equal(await handler(oversized).then((response) => response.status), 413);
});

test("returns validated original speech and prevents a duplicate paid request", async () => {
  const claimed = new Set<string>();
  const transcript = "పాండ్ రెండు feed 12 కిలోలు.";
  const id = randomUUID();
  let calls = 0;
  const handler = createTranscribeHandler({
    getSession: async () => ({ reserve: async (requestId) => {
      if (claimed.has(requestId)) return { state: "duplicate" };
      claimed.add(requestId);
      return { state: "accepted" };
    } }),
    getProvider: () => ({ id: "mock", transcribe: async ({ audio, language }) => {
      calls++;
      assert.equal(audio.name, "aquavoice.webm");
      assert.equal(language, "auto");
      return { text: transcript };
    } }),
  });
  const first = await handler(upload({ id }));
  assert.equal(first.status, 200);
  const response = transcriptionResponseSchema.parse(await first.json());
  assert.ok(response.ok);
  assert.equal(response.result.transcript, transcript);
  assert.equal(response.result.requestId, id);
  assert.equal(response.result.language, undefined);
  assert.equal(response.result.languages, undefined);
  assert.equal((await handler(upload({ id }))).status, 409);
  assert.equal(calls, 1);
  assert.equal(transcriptionResponseSchema.safeParse({ ok: true, result: { transcript: " " } }).success, false);
});

test("reports rate limits, provider timeouts, cancellation and empty transcripts", async () => {
  const limited = createTranscribeHandler({
    getSession: async () => ({ reserve: async () => ({ state: "limited", retryAfter: 30 }) }),
    getProvider: () => ({ id: "mock", transcribe: async () => assert.fail("rate limit bypassed") }),
  });
  const limit = await limited(upload());
  assert.equal(limit.status, 429);
  assert.equal(limit.headers.get("retry-after"), "30");
  assert.equal((await limit.json()).error.code, "rateLimited");

  const withProvider = (transcribe: SpeechProvider["transcribe"]) => createTranscribeHandler({
    getSession: async () => ({ reserve: async () => ({ state: "accepted" }) }),
    getProvider: () => ({ id: "mock", transcribe }), providerTimeoutMs: 10,
  });
  let cancelled = false;
  const timeout = await withProvider(({ signal }) => new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ text: "Late" }), 300);
    signal.addEventListener("abort", () => {
      cancelled = true;
      clearTimeout(timer);
      resolve({ text: "Late" });
    }, { once: true });
  }))(upload());
  assert.equal(timeout.status, 504);
  assert.equal(cancelled, true);
  const abort = new AbortController();
  const disconnected = await withProvider(async () => { abort.abort(); return { text: "Disconnected" }; })(upload({ signal: abort.signal }));
  assert.equal(disconnected.status, 408);
  const empty = await withProvider(async () => ({ text: " " }))(upload());
  assert.equal((await empty.json()).error.code, "emptyTranscript");
});

function recorderFixture() {
  let allow: (stream: MediaStream) => void = () => assert.fail("permission was never requested");
  let permissionRequests = 0;
  let stoppedTracks = 0;
  let clock = 0;
  let timerId = 0;
  const timers = new Map<number, { callback: () => void; ms: number }>();
  const stream = {
    getTracks: () => [{ stop: () => { stoppedTracks++; } }],
    getAudioTracks: () => [{ addEventListener: () => {} }],
  } as unknown as MediaStream;
  const recorder = {
    state: "inactive", mimeType: "audio/mp4",
    onstop: null as null | (() => void),
    ondataavailable: null as null | ((event: { data: Blob }) => void),
    start() { this.state = "recording"; },
    stop() {
      this.state = "inactive";
      this.ondataavailable?.({ data: new Blob(["audio"], { type: this.mimeType }) });
      this.onstop?.();
    },
  };
  const after: RecorderRuntime["after"] = (callback, ms) => {
    timers.set(++timerId, { callback, ms });
    return timerId;
  };
  const engine = new RecorderEngine({
    readiness: () => undefined,
    getStream: () => { permissionRequests++; return new Promise((resolve) => { allow = resolve; }); },
    createRecorder: () => recorder as unknown as MediaRecorder,
    now: () => clock, every: after, after,
    clearEvery: (id) => { timers.delete(id); }, clearAfter: (id) => { timers.delete(id); },
  }, { prepare: () => {}, attach: () => {}, stop: () => undefined });
  return {
    engine, recorder, timers, allow: () => allow(stream),
    permissionRequests: () => permissionRequests, stoppedTracks: () => stoppedTracks,
    advance: (ms: number) => {
      clock = ms;
      [...timers.values()].find((timer) => timer.ms === ms)?.callback();
    },
  };
}

test("recorder requests permission on start, prevents overlap, and auto-stops at 60 seconds", async () => {
  const fixture = recorderFixture();
  const { engine } = fixture;
  assert.equal(engine.getSnapshot().phase, "idle");
  assert.equal(fixture.permissionRequests(), 0);
  const pending = engine.start();
  assert.equal(engine.getSnapshot().phase, "permission");
  await engine.start();
  assert.equal(fixture.permissionRequests(), 1);
  fixture.allow();
  await pending;
  assert.equal(engine.getSnapshot().phase, "listening");
  fixture.advance(200);
  assert.deepEqual(engine.getSnapshot(), { phase: "listening", elapsedMs: 200 });
  fixture.advance(AUDIO_LIMITS.maxDurationMs);
  const stopped = engine.getSnapshot();
  assert.equal(stopped.phase, "stopped");
  if (stopped.phase !== "stopped") assert.fail();
  assert.equal(stopped.capture.durationMs, 60_000);
  assert.equal(stopped.capture.mime, "audio/mp4");
  assert.equal(fixture.stoppedTracks(), 1);
  assert.equal(fixture.timers.size, 0);
});

test("cancelling a pending permission and unmounting release all microphone tracks", async () => {
  const fixture = recorderFixture();
  const { engine } = fixture;
  const pending = engine.start();
  engine.cancel();
  assert.equal(engine.getSnapshot().phase, "cancelled");
  fixture.allow();
  await pending;
  assert.equal(fixture.stoppedTracks(), 1);
  assert.equal(engine.getSnapshot().phase, "cancelled");
  const second = engine.start();
  fixture.allow();
  await second;
  engine.dispose();
  assert.equal(fixture.stoppedTracks(), 2);
  assert.equal(fixture.timers.size, 0);
  assert.equal(engine.getSnapshot().phase, "idle");
});
