import type { Heard } from "@/domain/types";
import { hear, ListenError, parseEar, type Ear } from "./listeners";
import { borrowTimes } from "./times";
import type { Wav } from "./wav";

// Chosen from bench/speech/RESULTS.md. The first two listen. Any after them step in when one of those fails.
const BEST = "gemini:gemini-3.5-flash+hints,deepgram:nova-3-medical+hints,sarvam:codemix+hints";
const WITHOUT_GEMINI = "sarvam:codemix+hints,deepgram:nova-3-medical+hints";

/** The longest one request may take. */
const TRY_MS = 5_000;
/** Nine answers in ten take under 1.7 seconds. After this, a second request races the first. */
const HEDGE_MS = 2_000;
/** Once one listener has answered, the doctor waits no longer than this, counted from the start, for the other. */
const ENOUGH_MS = 3_500;
/** Below this the recording is digital silence, and asking anyone would only invite invented words. */
const SILENT = 0.0005;

/** LISTENERS overrides the choice, for example "sarvam:codemix+hints,deepgram:nova-3-medical+hints". */
export function ears(env: Partial<Record<string, string>> = process.env): Ear[] {
  const google = env.GOOGLE_SERVICE_ACCOUNT_JSON || env.GOOGLE_APPLICATION_CREDENTIALS;
  return (env.LISTENERS || (google ? BEST : WITHOUT_GEMINI)).split(",").map(parseEar);
}

type Options = { panel?: Ear[]; ask?: typeof hear; tryMs?: number; hedgeMs?: number; enoughMs?: number };

/** Asks two listeners at once and returns what each heard, the first listener first. Never throws. */
export async function listen(wav: Wav, hints: string[], options: Options = {}): Promise<Heard[]> {
  const { panel = ears(), ask = hear, tryMs = TRY_MS, hedgeMs = HEDGE_MS, enoughMs = ENOUGH_MS } = options;
  const spare = [...panel];
  const first = spare.splice(0, 2);
  if (wav.loudest < SILENT) return first.map((ear) => ({ listener: ear.listener, text: "" }));

  const started = Date.now();
  const enough = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const once = async (ear: Ear, signal: AbortSignal) => {
    const either = AbortSignal.any([signal, AbortSignal.timeout(tryMs)]);
    const said = await orAbort(ask(ear, { wav: wav.bytes, hints, signal: either }), either);
    if (runaway(said.text, wav.seconds)) throw new ListenError("It repeated itself.", true);
    return said;
  };
  const one = async (ear: Ear): Promise<Heard[]> => {
    const heard = await twice(ear, (signal) => once(ear, signal), enough.signal, hedgeMs);
    if (!heard.error) {
      timer ??= setTimeout(() => enough.abort(), Math.max(300, enoughMs - (Date.now() - started)));
      return [heard];
    }
    const next = enough.signal.aborted ? undefined : spare.shift();
    return next ? [heard, ...(await one(next))] : [heard];
  };
  const heard = (await Promise.all(first.map(one))).flat();
  clearTimeout(timer);
  const timed = heard.find((h) => h.words?.length)?.words;
  return heard.map((h) => (timed && h.text && !h.words?.length ? { ...h, words: borrowTimes(h.text, timed) } : h));
}

/** At most two tries. The second starts when the first fails in a way that may pass, or is slow. The first answer wins. */
function twice(ear: Ear, once: (signal: AbortSignal) => Promise<Omit<Heard, "listener">>, enough: AbortSignal, hedgeMs: number): Promise<Heard> {
  return new Promise((resolve) => {
    const over = new AbortController();
    const signal = AbortSignal.any([enough, over.signal]);
    let tries = 0;
    let running = 0;
    const finish = (heard: Omit<Heard, "listener">) => {
      clearTimeout(slow);
      resolve({ listener: ear.listener, ...heard });
      over.abort();
    };
    const go = () => {
      tries++;
      running++;
      once(signal).then(finish, (e: unknown) => {
        running--;
        const error = e instanceof ListenError ? e : new ListenError("It failed.", false);
        if (error.retry && tries < 2 && !signal.aborted) {
          clearTimeout(slow);
          slow = setTimeout(go, error.status === 429 ? 400 : 0);
        } else if (!running) finish({ text: "", error: error.message });
      });
    };
    let slow = setTimeout(() => tries < 2 && !signal.aborted && go(), hedgeMs);
    go();
  });
}

/** Some steps, such as signing in to Google, can't be cancelled, so the wait is. */
function orAbort<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const stop = () => reject(new ListenError("It took too long.", true));
    if (signal.aborted) stop();
    signal.addEventListener("abort", stop, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener("abort", stop));
  });
}

/** Speech models can fall into a loop and write one sentence hundreds of times. Nobody says 8 words a second. */
export function runaway(text: string, seconds: number): boolean {
  return text.split(/\s+/).length > 15 + 8 * seconds;
}
