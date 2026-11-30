import { expect, test } from "@playwright/test";

import { inspectAudio } from "../src/lib/speech/audio-inspection";
import { extensionForMime, selectRecordingMime } from "../src/lib/speech/recording";

test.use({ launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] } });

test("demo uses sample commands without requesting the microphone or calling transcription", async ({ page }) => {
  let uploads = 0;
  await page.addInitScript(() => {
    Object.defineProperty(window, "testMicrophoneRequests", { value: { count: 0 } });
    const requests = Reflect.get(window, "testMicrophoneRequests") as { count: number };
    navigator.mediaDevices.getUserMedia = async () => {
      requests.count++;
      throw new Error("The demo requested the microphone");
    };
  });
  page.on("request", (request) => {
    if (["/api/transcribe", "/api/commands"].includes(new URL(request.url()).pathname)) uploads++;
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Explore Demo" }).click();
  await page.getByRole("navigation", { name: "Farm navigation" }).getByRole("link", { name: "Speak" }).click();
  await page.getByRole("button", { name: "Try a sample command" }).click();
  await expect(page.getByRole("region", { name: "Record preview" })).toContainText("25 kg");
  expect(await page.evaluate(() => (Reflect.get(window, "testMicrophoneRequests") as { count: number }).count)).toBe(0);
  expect(uploads).toBe(0);
});

test("a same-origin browser upload reaches authentication on the IP address", async ({ page }) => {
  await page.goto("/");
  const result = await page.evaluate(async () => {
    const response = await fetch("/api/transcribe", { method: "POST", body: new FormData() });
    return { status: response.status, cache: response.headers.get("cache-control"), data: await response.json() };
  });
  expect(result).toEqual({ status: 401, cache: "private, no-store", data: { ok: false, error: { code: "auth" } } });
});

test("production command API authenticates before processing text", async ({ request }) => {
  const response = await request.post("/api/commands", { data: { action: { type: "interpret", transcript: "P2 25 kg feed" } } });
  expect(response.status()).toBe(401);
  expect(response.headers()["cache-control"]).toBe("private, no-store");
  expect(await response.json()).toEqual({ ok: false, code: "authentication" });
});

test("production save, status and Undo APIs require an authenticated farmer", async ({ request }) => {
  for (const operation of ["execute", "status", "undo"]) {
    const response = await request.post("/api/commands/" + operation, { data: {} });
    expect(response.status()).toBe(401);
    expect(response.headers()["cache-control"]).toBe("private, no-store");
    expect(await response.json()).toEqual({ ok: false, code: "authentication" });
  }
});

test("browser records supported audio containers from a simulated microphone and releases the track", async ({ page }) => {
  await page.goto("/");
  const mimeOptions = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4;codecs=mp4a.40.2", "audio/mp4"];
  const supported = await page.evaluate((options) => options.filter((mime) => MediaRecorder.isTypeSupported(mime)), mimeOptions);
  const preferred = selectRecordingMime((mime) => supported.includes(mime));
  expect(preferred).toBeDefined();
  const mp4 = supported.find((mime) => extensionForMime(mime) === "mp4");
  const formats = [...new Set([preferred!, ...(mp4 ? [mp4] : [])])];
  for (const mimeType of formats) {
    const capture = await page.evaluate(async (mimeType) => {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      try {
        const recorder = new MediaRecorder(stream, { mimeType });
        const chunks: Blob[] = [];
        const ended = new Promise<void>((resolve, reject) => {
          recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
          recorder.onstop = () => resolve();
          recorder.onerror = () => reject(new Error("Browser recording failed"));
        });
        recorder.start(800);
        await new Promise<void>((resolve) => window.setTimeout(resolve, 1_850));
        recorder.stop();
        stream.getTracks().forEach((track) => track.stop());
        await ended;
        const mime = chunks.find((chunk) => chunk.type)?.type || recorder.mimeType;
        const blob = new Blob(chunks, { type: mime });
        return {
          mime, bytes: Array.from(new Uint8Array(await blob.arrayBuffer())),
          released: stream.getTracks().every((track) => track.readyState === "ended"),
        };
      } finally {
        stream.getTracks().filter((track) => track.readyState === "live").forEach((track) => track.stop());
      }
    }, mimeType);
    const extension = extensionForMime(capture.mime);
    expect(extension).toBe(extensionForMime(mimeType));
    expect(inspectAudio(Uint8Array.from(capture.bytes), extension!)).not.toBeNull();
    expect(capture.released).toBe(true);
    test.info().annotations.push({ type: "recorded MIME", description: capture.mime });
  }
});
