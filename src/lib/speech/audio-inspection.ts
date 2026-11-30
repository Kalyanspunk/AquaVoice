type AudioInfo = { durationMs?: number; minimumDurationMs?: number };

type Element = { id: number; start: number; end: number };

function vint(bytes: Uint8Array, offset: number, max: number, keepMarker: boolean) {
  const first = bytes[offset];
  if (!first) return;
  let marker = 128;
  let width = 1;
  while (!(first & marker)) { marker >>= 1; width++; }
  if (width > max || offset + width > bytes.length) return;
  let value = keepMarker ? first : first & (marker - 1);
  let unknown = !keepMarker && value === marker - 1;
  for (let index = 1; index < width; index++) {
    value = value * 256 + bytes[offset + index];
    unknown &&= bytes[offset + index] === 255;
  }
  if (!unknown && !Number.isSafeInteger(value)) return;
  return { value, width, unknown };
}

function* elements(bytes: Uint8Array, start: number, end: number): Iterable<Element> {
  let offset = start;
  let count = 0;
  while (offset < end && count++ < 20_000) {
    const id = vint(bytes, offset, 4, true);
    if (!id) return;
    const size = vint(bytes, offset + id.width, 8, false);
    if (!size) return;
    const payload = offset + id.width + size.width;
    const next = size.unknown ? end : payload + size.value;
    if (next > end || payload > next || next <= offset) return;
    yield { id: id.value, start: payload, end: next };
    offset = next;
  }
}

function unsigned(bytes: Uint8Array, element: Element) {
  let value = 0;
  if (element.end - element.start > 8) return;
  for (let i = element.start; i < element.end; i++) value = value * 256 + bytes[i];
  return Number.isSafeInteger(value) ? value : undefined;
}

function webm(bytes: Uint8Array, view: DataView): AudioInfo | null {
  const top = elements(bytes, 0, bytes.length)[Symbol.iterator]();
  const header = top.next().value;
  if (!header || header.id !== 0x1a45dfa3 || header.end > 4096) return null;
  const docType = [...elements(bytes, header.start, header.end)].find(({ id }) => id === 0x4282);
  if (!docType || docType.end - docType.start !== 4 || view.getUint32(docType.start) !== 0x7765626d) return null;
  let scale = 1_000_000;
  let duration: number | undefined;
  let lastTimestamp = 0;
  let audioTrack = false;
  let packet = false;
  for (const container of { [Symbol.iterator]: () => top }) {
    if (container.id !== 0x18538067) continue;
    for (const entry of elements(bytes, container.start, container.end)) {
      if (entry.id === 0x1549a966) {
        for (const item of elements(bytes, entry.start, entry.end)) {
          if (item.id === 0x2ad7b1) scale = unsigned(bytes, item) || scale;
          if (item.id === 0x4489) {
            const n = item.end - item.start;
            if (n === 4 || n === 8) duration = n === 4 ? view.getFloat32(item.start) : view.getFloat64(item.start);
          }
        }
      }
      if (entry.id === 0x1654ae6b) {
        for (const track of elements(bytes, entry.start, entry.end)) {
          if (track.id !== 0xae) continue;
          for (const option of elements(bytes, track.start, track.end)) {
            if (option.id === 0x83 && unsigned(bytes, option) === 2) audioTrack = true;
          }
        }
      }
      if (entry.id === 0x1f43b675) {
        let clusterTimestamp = 0;
        for (const item of elements(bytes, entry.start, entry.end)) {
          if (item.id === 0xe7) clusterTimestamp = unsigned(bytes, item) ?? 0;
          if (item.id === 0xa3) {
            const track = vint(bytes, item.start, 8, false);
            if (track && item.start + track.width + 2 <= item.end) {
              lastTimestamp = Math.max(lastTimestamp, clusterTimestamp + view.getInt16(item.start + track.width));
              packet ||= item.start + track.width + 3 < item.end;
            }
          }
          if (item.id === 0xa0) {
            packet ||= [...elements(bytes, item.start, item.end)].some((block) => block.id === 0xa1 && block.end - block.start > 4);
          }
        }
        lastTimestamp = Math.max(lastTimestamp, clusterTimestamp);
      }
    }
    return audioTrack && packet ? {
      durationMs: duration && duration > 0 && Number.isFinite(duration) ? duration * scale / 1_000_000 : undefined,
      minimumDurationMs: lastTimestamp * scale / 1_000_000,
    } : null;
  }
  return null;
}

type Box = { type: string; start: number; end: number };

function* boxes(view: DataView, start: number, end: number): Iterable<Box> {
  let count = 0;
  while (start + 8 <= end && count++ < 20_000) {
    const raw = view.getUint32(start);
    const head = raw === 1 ? 16 : 8;
    if (start + head > end) return;
    const size = raw === 0 ? end - start : raw === 1 ? Number(view.getBigUint64(start + 8)) : raw;
    if (size < head || start + size > end) return;
    const type = String.fromCharCode(...Array.from({ length: 4 }, (_, index) => view.getUint8(start + 4 + index)));
    yield { type, start: start + head, end: start + size };
    start += size;
  }
}

function timeHeader(view: DataView, box?: Box) {
  if (!box || box.end - box.start < 20) return;
  const wide = view.getUint8(box.start) === 1;
  if (box.end - box.start < (wide ? 32 : 20)) return;
  const offset = box.start + (wide ? 20 : 12);
  const scale = view.getUint32(offset);
  const duration = wide ? Number(view.getBigUint64(offset + 4)) : view.getUint32(offset + 4);
  const known = duration > 0 && duration < (wide ? Number.MAX_SAFE_INTEGER : 0xffffffff);
  return { scale, durationMs: scale && known ? duration * 1_000 / scale : undefined };
}

function mp4(view: DataView): AudioInfo | null {
  const top = [...boxes(view, 0, view.byteLength)];
  const first = top.find(({ type }) => type !== "free" && type !== "wide");
  const movie = top.find(({ type }) => type === "moov");
  if (first?.type !== "ftyp" || first.end - first.start < 8 || !movie) return null;
  const children = [...boxes(view, movie.start, movie.end)];
  const scales = new Map<number, number>();
  let durationMs = timeHeader(view, children.find(({ type }) => type === "mvhd"))?.durationMs;
  for (const track of children.filter(({ type }) => type === "trak")) {
    const trackBoxes = [...boxes(view, track.start, track.end)];
    const media = trackBoxes.find(({ type }) => type === "mdia");
    if (!media) continue;
    const mediaBoxes = [...boxes(view, media.start, media.end)];
    const handler = mediaBoxes.find(({ type }) => type === "hdlr");
    if (!handler || handler.end - handler.start < 12 || view.getUint32(handler.start + 8) !== 0x736f756e) continue;
    const time = timeHeader(view, mediaBoxes.find(({ type }) => type === "mdhd"));
    if (time?.durationMs) durationMs = Math.max(durationMs ?? 0, time.durationMs);
    const trackHeader = trackBoxes.find(({ type }) => type === "tkhd");
    if (trackHeader && time?.scale && trackHeader.end - trackHeader.start >= 16) {
      const idOffset = trackHeader.start + (view.getUint8(trackHeader.start) === 1 ? 20 : 12);
      if (idOffset + 4 <= trackHeader.end) scales.set(view.getUint32(idOffset), time.scale);
    }
  }
  let minimumDurationMs = 0;
  for (const fragment of top.filter(({ type }) => type === "moof")) {
    for (const item of boxes(view, fragment.start, fragment.end)) {
      if (item.type !== "traf") continue;
      const fragments = [...boxes(view, item.start, item.end)];
      const id = fragments.find(({ type }) => type === "tfhd");
      const time = fragments.find(({ type }) => type === "tfdt");
      if (!id || !time || id.end - id.start < 8 || time.end - time.start < 8) continue;
      const scale = scales.get(view.getUint32(id.start + 4));
      if (!scale) continue;
      const wide = view.getUint8(time.start) === 1;
      const timestamp = wide && time.end - time.start >= 12 ? Number(view.getBigUint64(time.start + 4)) : view.getUint32(time.start + 4);
      minimumDurationMs = Math.max(minimumDurationMs, timestamp * 1_000 / scale);
    }
  }
  return scales.size && top.some(({ type, start, end }) => type === "mdat" && end > start) ? { durationMs, minimumDurationMs } : null;
}

export function inspectAudio(bytes: Uint8Array, format: "webm" | "mp4"): AudioInfo | null {
  if (bytes.length < 12) return null;
  try {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return format === "webm" ? webm(bytes, view) : mp4(view);
  } catch {
    return null;
  }
}
