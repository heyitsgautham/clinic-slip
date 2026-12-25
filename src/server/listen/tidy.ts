import { numbersIn } from "@/domain/parse";
import type { Heard } from "@/domain/types";

type Words = NonNullable<Heard["words"]>;

// Puts back the spaces and pauses that a listener left out. No letter or number is ever changed.

// "TabletTelma" reads as one unknown word, and the whole order was once lost with it.
const LATIN = "tablets?|capsules?|syrups?|injections?|ointments?|inhalers?|creams?|drops?|lotions?|sachets?|gels?";
const LONG = "tablet|capsule|syrup|injection|ointment|inhaler";
const HINDI = "टैबलेट|टेबलेट|टैब्लेट|टेब्लेट|टॅबलेट|कैप्सूल|कैप्स्यूल|सिरप|सीरप|इंजेक्शन|इन्जेक्शन|क्रीम|ड्रॉप्स";
const TAMIL = "டேப்லெட்|டேப்லட்|டாப்லெட்|மாத்திரை|கேப்சூல்|கேப்ஸ்யூல்|சிரப்|இன்ஜெக்ஷன்|இன்ஜெக்‌ஷன்";
const START = "(?<![\\p{L}\\p{M}\\p{N}])";

const GLUED = [
  // TabletTelma, TabDolo, Tablet500, Tabletटेल्मा. The next letter shows where the name begins.
  new RegExp(`${START}((?:${upper(`${LATIN}|tabs?|caps?|inj|syp`)}))(?=\\p{Lu}\\p{L}|\\d|[\\u0900-\\u0963\\u0b80-\\u0be5])`, "gu"),
  // PlusTablet, MCGCapsule.
  new RegExp(`(\\p{L})(?=(?:Tablet|Capsule|Syrup|Injection|Ointment|Inhaler)s?(?![\\p{L}\\p{M}]))`, "gu"),
  // tablettelma. "tablets", "tabletop" and "injectionable" are words of their own.
  new RegExp(`${START}(${LONG})(?!s\\b|op|able)(?=[a-z]{3})`, "giu"),
  // Capsulomez, where the two words share a letter's worth of sound. "Capsulitis" is an illness.
  new RegExp(`${START}(capsul)(?!itis|ar|at|ot|ec)(?=[aiou][a-z]{2})`, "giu"),
  // टैबलेटडोलो. A name starts with a full letter, and the endings in टैबलेट्स and टैबलेटों don't.
  new RegExp(`${START}(${HINDI})(?=[\\u0904-\\u0939\\u0958-\\u0961A-Za-z][\\p{L}\\p{M}]{2})`, "gu"),
  // Tamil joins its endings to the word, so those are left alone.
  new RegExp(`${START}(${TAMIL})(?!(?:ட்)?ட[ுைி]|கள|க்|ய|வை)(?=[\\u0b85-\\u0bb9A-Za-z][\\p{L}\\p{M}]{2})`, "gu"),
];

/** Each form word as written by a listener: all small, or with a capital. */
function upper(forms: string): string {
  return forms.replace(/(^|\|)([a-z])/g, (_, bar: string, first: string) => `${bar}[${first}${first.toUpperCase()}]`);
}

export const unglue = (text: string): string => GLUED.reduce((t, glued) => t.replace(glued, "$1 "), text);

/** Splits a glued word's time between its parts by their length. */
function unglueWord(word: Words[number]): Words {
  const parts = unglue(word.text).split(" ");
  if (parts.length < 2) return [word];
  const total = parts.reduce((n, p) => n + p.length, 0);
  let from = word.startMs;
  return parts.map((text) => {
    const startMs = from;
    from += Math.round(((word.endMs - word.startMs) * text.length) / total);
    return { text, startMs, endMs: from };
  });
}

/** Long enough that the two words were not said as one number. */
const PAUSE_MS = 400;
const isNumber = (word: string) => numbersIn(word).length > 0;

/**
 * "Telma forty (pause) one in the morning" must not read as 41. Where two numbers were said apart, a comma says so.
 * Returns the words with their times still matching the text.
 */
export function tidy(said: { text: string; words?: Words }): { text: string; words?: Words } {
  let text = unglue(said.text);
  if (!said.words) return { text };
  const words = said.words.flatMap(unglueWord);
  let at = 0;
  words.forEach((word, i) => {
    const found = text.indexOf(word.text, at);
    if (found < 0) return;
    at = found + word.text.length;
    const next = words[i + 1];
    if (!next || next.startMs - word.endMs < PAUSE_MS || !/[\p{L}\p{M}\p{N}]$/u.test(word.text)) return;
    if (!isNumber(word.text) || !isNumber(next.text) || !/^\s/.test(text.slice(at))) return;
    text = `${text.slice(0, at)},${text.slice(at)}`;
    words[i] = { ...word, text: `${word.text},` };
    at++;
  });
  return { text, words };
}
