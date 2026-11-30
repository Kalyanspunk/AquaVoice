export async function withinSignal<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  let stop: (() => void) | undefined;
  try {
    const cancelled = new Promise<never>((_, reject) => {
      stop = () => reject(signal.reason);
      if (signal.aborted) stop();
      else signal.addEventListener("abort", stop, { once: true });
    });
    const result = await Promise.race([promise, cancelled]);
    signal.throwIfAborted();
    return result;
  } finally {
    if (stop) signal.removeEventListener("abort", stop);
  }
}

// The streaming limit applies even if a client omits Content-Length.
export async function jsonBody(request: Request | Response, limit: number, signal: AbortSignal): Promise<unknown> {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") ?? "") ||
      Number(request.headers.get("content-length")) > limit || !request.body) return;
  const reader = request.body.getReader();
  const stop = () => { void reader.cancel().catch(() => {}); };
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let body = "";
  signal.addEventListener("abort", stop, { once: true });
  try {
    signal.throwIfAborted();
    while (true) {
      const next = await reader.read();
      signal.throwIfAborted();
      if (next.done) return JSON.parse(body + decoder.decode());
      size += next.value.byteLength;
      if (size > limit) return;
      body += decoder.decode(next.value, { stream: true });
    }
  } catch {
    signal.throwIfAborted();
    return;
  } finally {
    signal.removeEventListener("abort", stop);
    stop();
    reader.releaseLock();
  }
}
