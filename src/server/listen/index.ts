import type { Heard } from "@/domain/types";
import { withCommon } from "./common";
import { hear, ListenError, parseEar, type Ear, type Said } from "./listeners";
import { borrowTimes } from "./times";
import type { Wav } from "./wav";

// Chosen from bench/speech/RESULTS.md. The first two listen. Any after them step in when one of those fails.
const BEST = "gemini:gemini-3.5-flash+hints,deepgram:nova-3-medical+hints,sarvam:codemix+hints";
const WITHOUT_GEMINI = "sarvam:codemix+hints,deepgram:nova-3-medical+hints";
/** Deepgram's medical model knows no Tamil and writes nonsense for it, so for Tamil this one takes its place. */
const FOR_TAMIL = parseEar("deepgram:nova-3/ta");
const knowsTamil = (ear: Ear) => ear.listener !== "deepgram" || Boolean(ear.language);

/** A listener that refuses our key or has no credit left will refuse the next request too, so it is left alone a while. */
const REST_MS = 10 * 60_000;
const refused = new Map<Ear["listener"], { until: number; error: string }>();
/** For tests. */
export const wakeAll = () => refused.clear();
const resting = (ear: Ear) => {
  const rest = refused.get(ear.listener);
  return rest && rest.until > Date.now() ? rest.error : null;
};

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

/**
 * Asks two listeners at once and returns what each heard, the first listener first. Never throws.
 * A listener that could not help is still in the answer, with the reason, so one opinion is never taken for two.
 */
export async function listen(wav: Wav, hints: string[], options: Options = {}): Promise<Heard[]> {
  const { panel = ears(), ask = hear, tryMs = TRY_MS, hedgeMs = HEDGE_MS, enoughMs = ENOUGH_MS } = options;
  if (wav.loudest < SILENT) return panel.slice(0, 2).map((ear) => ({ listener: ear.listener, text: "" }));
  const awake = panel.filter((ear) => !resting(ear));
  // With nobody left to ask, asking again costs nothing.
  const spare = awake.length ? awake : [...panel];
  const asleep = awake.length ? panel.slice(0, 2).filter(resting) : [];
  const first = spare.splice(0, 2);
  const names = withCommon(hints);

  const started = Date.now();
  const enough = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tamil = Promise.withResolvers<void>();
  const once = async (ear: Ear, signal: AbortSignal) => {
    const either = AbortSignal.any([signal, AbortSignal.timeout(tryMs)]);
    const said = await orAbort(ask(ear, { wav: wav.bytes, hints: names, signal: either }), either);
    if (runaway(said.text, wav.seconds)) throw new ListenError("It repeated itself.", true);
    return said;
  };
  // The Tamil model starts late, so the clock that began with the others would cut it off. Its own time limit still holds.
  const one = async (ear: Ear, stop = enough.signal): Promise<Heard[]> => {
    const { tamil: isTamil, ...heard } = await twice(ear, (signal) => once(ear, signal), stop, hedgeMs);
    if (!heard.error) {
      if (isTamil && knowsTamil(ear)) tamil.resolve();
      timer ??= setTimeout(() => enough.abort(), Math.max(300, enoughMs - (Date.now() - started)));
      return [heard];
    }
    const next = enough.signal.aborted ? undefined : spare.shift();
    return next ? [heard, ...(await one(next))] : [heard];
  };
  const answers = first.map((ear) => ({ ear, heard: one(ear) }));
  const knowing = answers.filter((a) => knowsTamil(a.ear)).map((a) => a.heard);
  // The Tamil model is sent in as soon as someone hears Tamil, without waiting for the medical one's nonsense.
  const isTamil = Promise.race([tamil.promise.then(() => true), Promise.all(knowing).then(() => false)]);
  const settled = await Promise.all(answers.map(async (a) => (knowsTamil(a.ear) || !(await isTamil) ? a.heard : one(FOR_TAMIL, new AbortController().signal))));
  const heard: Heard[] = [...asleep.map((ear) => ({ listener: ear.listener, text: "", error: resting(ear) ?? undefined })), ...settled.flat()];
  clearTimeout(timer);
  const timed = heard.find((h) => h.words?.length)?.words;
  return heard.map((h) => (timed && h.text && !h.words?.length ? { ...h, words: borrowTimes(h.text, timed) } : h));
}

/** At most two tries. The second starts when the first fails in a way that may pass, or is slow. The first answer wins. */
function twice(ear: Ear, once: (signal: AbortSignal) => Promise<Said>, enough: AbortSignal, hedgeMs: number): Promise<Heard & Said> {
  return new Promise((resolve) => {
    const over = new AbortController();
    const signal = AbortSignal.any([enough, over.signal]);
    let tries = 0;
    let running = 0;
    const finish = (heard: Omit<Heard, "listener"> & Said) => {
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
        if ([401, 402, 403].includes(error.status)) refused.set(ear.listener, { until: Date.now() + REST_MS, error: error.message });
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
