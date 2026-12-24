/** The one kind of sound /api/listen takes: 16 kHz, one channel, 16-bit WAV. */
export const RATE = 16_000;
const HEADER = 44;

export type Wav = {
  seconds: number;
  /** The same sound behind a fresh header, so nothing else in the upload is passed on. */
  bytes: Uint8Array<ArrayBuffer>;
  /** Loudest 20 ms, from 0 to 1. */
  loudest: number;
};

/** Returns null when the file is not exactly the sound we take. */
export function readWav(file: ArrayBuffer): Wav | null {
  if (file.byteLength < HEADER) return null;
  const view = new DataView(file);
  const tag = (at: number) => String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3));
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") return null;

  let rightKind = false;
  for (let at = 12; at + 8 <= file.byteLength; ) {
    const size = view.getUint32(at + 4, true);
    const body = at + 8;
    if (tag(at) === "fmt " && size >= 16 && body + 16 <= file.byteLength) {
      rightKind =
        view.getUint16(body, true) === 1 &&
        view.getUint16(body + 2, true) === 1 &&
        view.getUint32(body + 4, true) === RATE &&
        view.getUint16(body + 14, true) === 16;
    } else if (tag(at) === "data") {
      const length = Math.min(size, file.byteLength - body) & ~1;
      return rightKind && length > 0 ? rebuild(file, body, length) : null;
    }
    at = body + size + (size & 1);
  }
  return null;
}

function rebuild(file: ArrayBuffer, start: number, length: number): Wav {
  const bytes = new Uint8Array(HEADER + length);
  const view = new DataView(bytes.buffer);
  const tag = (at: number, text: string) => [...text].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  tag(0, "RIFF");
  view.setUint32(4, 36 + length, true);
  tag(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, RATE, true);
  view.setUint32(28, RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  tag(36, "data");
  view.setUint32(40, length, true);
  bytes.set(new Uint8Array(file, start, length), HEADER);

  const frame = RATE / 50;
  let loudest = 0;
  for (let at = HEADER; at < bytes.length; at += frame * 2) {
    const end = Math.min(at + frame * 2, bytes.length);
    let sum = 0;
    for (let i = at; i < end; i += 2) sum += (view.getInt16(i, true) / 32768) ** 2;
    loudest = Math.max(loudest, Math.sqrt(sum / ((end - at) / 2)));
  }
  return { seconds: length / 2 / RATE, bytes, loudest };
}
