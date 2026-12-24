import { Resampler } from "./wav";

// Opens the microphone and hands over 16 kHz sound. It knows nothing about speech, saving or sending.

// Runs on the audio thread. It passes on every sample, in 40 ms or smaller pieces, and empties itself when asked.
const WORKLET = `
class Tap extends AudioWorkletProcessor {
  constructor() {
    super();
    this.size = Math.round(sampleRate / 25);
    this.held = new Float32Array(this.size);
    this.count = 0;
    this.port.onmessage = () => { this.pass(); this.port.postMessage("empty"); };
  }
  pass() {
    if (this.count) this.port.postMessage(this.held.slice(0, this.count));
    this.count = 0;
  }
  process(inputs) {
    const sound = inputs[0][0];
    if (sound) {
      if (this.count + sound.length > this.size) this.pass();
      this.held.set(sound, this.count);
      this.count += sound.length;
    }
    return true;
  }
}
registerProcessor("tap", Tap);`;

export type MicEvents = {
  onSound: (samples: Float32Array<ArrayBuffer>) => void;
  /** A phone call or another app has taken the microphone, or it was unplugged. */
  onLost: () => void;
  /** The same microphone is back, without anyone doing anything. */
  onBack: () => void;
};

export type Mic = {
  /** Lets the last sounds through, then switches the microphone off. */
  close(): Promise<void>;
  /** Tries to carry on after an interruption. False when the microphone has to be opened again. */
  revive(): Promise<boolean>;
};

/** Must be called from a tap or click, or Safari keeps the sound off. Rejects with the browser's own error. */
export async function openMic({ onSound, onLost, onBack }: MicEvents): Promise<Mic> {
  if (!navigator.mediaDevices?.getUserMedia || typeof AudioWorkletNode === "undefined") throw new DOMException("No microphone here", "NotSupportedError");
  // Made before the first await, while the tap still counts.
  const context = new AudioContext();
  let stream: MediaStream | undefined;
  try {
    void context.resume();
    stream = await navigator.mediaDevices.getUserMedia({
      // Noise removal is off on purpose. See bench/speech/RESULTS.md. Level control stays on, to lift soft voices.
      audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: true },
    });
    const url = URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" }));
    try {
      await context.audioWorklet.addModule(url);
    } finally {
      URL.revokeObjectURL(url);
    }
    await context.resume();
  } catch (e) {
    stream?.getTracks().forEach((t) => t.stop());
    void context.close();
    throw e;
  }

  const source = context.createMediaStreamSource(stream);
  const tap = new AudioWorkletNode(context, "tap", { numberOfOutputs: 1, channelCount: 1, channelCountMode: "explicit" });
  const resampler = new Resampler(context.sampleRate);
  let emptied = () => {};
  tap.port.onmessage = (e: MessageEvent<Float32Array | "empty">) => {
    if (e.data === "empty") emptied();
    else onSound(resampler.push(e.data));
  };
  source.connect(tap);
  // Safari runs a node only when it leads to the speakers. This one outputs silence.
  tap.connect(context.destination);

  const [track] = stream.getAudioTracks();
  let closed = false;
  let lost = false;
  const check = () => {
    if (closed) return;
    const gone = track.readyState === "ended" || track.muted || context.state !== "running";
    if (gone && !lost) {
      lost = true;
      onLost();
    } else if (!gone && lost) {
      lost = false;
      onBack();
    }
  };
  track.addEventListener("mute", check);
  track.addEventListener("unmute", check);
  track.addEventListener("ended", check);
  context.addEventListener("statechange", check);

  return {
    async close() {
      if (closed) return;
      closed = true;
      // The last word is still on its way through the sound card when the doctor taps Stop.
      if (!lost) await new Promise((r) => setTimeout(r, 200));
      await Promise.race([new Promise<void>((r) => ((emptied = r), tap.port.postMessage("flush"))), new Promise((r) => setTimeout(r, 300))]);
      onSound(resampler.flush());
      tap.port.onmessage = null;
      stream.getTracks().forEach((t) => t.stop());
      await context.close().catch(() => {});
    },
    async revive() {
      if (track.readyState === "ended") return false;
      await Promise.race([context.resume().catch(() => {}), new Promise((r) => setTimeout(r, 1000))]);
      check();
      return !lost;
    },
  };
}
