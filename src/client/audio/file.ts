import { RATE } from "./cutter";

export const LONGEST_MINUTES = 15;
const BIGGEST = 200 * 1024 * 1024;

/** A problem with a file, in words the doctor can act on. */
export class FileTrouble extends Error {}

/** Opens any sound file this browser can play and returns it as 16 kHz, one channel. */
export async function readSound(file: File): Promise<Float32Array> {
  if (!file.size) throw new FileTrouble("This file is empty.");
  if (file.size > BIGGEST) throw new FileTrouble("This file is too big. The limit is 200 MB.");
  let sound: AudioBuffer;
  try {
    // Decoding at 16 kHz keeps 15 minutes near 100 MB in memory, a third of what 48 kHz would take.
    sound = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await file.arrayBuffer());
  } catch {
    throw new FileTrouble("This browser can’t open that kind of sound file. Try an MP3, M4A or WAV.");
  }
  if (sound.duration > LONGEST_MINUTES * 60 + 1) {
    throw new FileTrouble(`This recording is ${Math.ceil(sound.duration / 60)} minutes long. The limit is ${LONGEST_MINUTES}.`);
  }
  const first = sound.getChannelData(0);
  if (sound.numberOfChannels === 1) return first;
  // Halves of a phone call can sit on separate sides, so the sides are added and never dropped.
  const mixed = new Float32Array(first.length);
  for (let c = 0; c < sound.numberOfChannels; c++) {
    const side = sound.getChannelData(c);
    for (let i = 0; i < mixed.length; i++) mixed[i] += side[i] / sound.numberOfChannels;
  }
  return mixed;
}
