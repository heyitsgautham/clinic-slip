// "Come back if the fever continues beyond 3 days" is a date and a reason. This reads the reason.
// The reason is kept as a short code, so both halves of the page can say it from the checked phrases.

import { ILL } from "./parse";
import { CONDITIONS, PHRASES } from "./patient-text";
import { find, plain } from "./text";
import type { PatientLang } from "./types";

const IF = "if|agar|अगर|unless|in case";
// Hindi and Tamil say "if" at the end of the verb, as in "theek na ho to".
const STAYS =
  "continue|continues|continuing|persist|persists|persisting|remains|stays|still there|still have|still has|not gone|does not go|doesn't go|not settle|not settled|not subside|doesn't subside|not come down|doesn't come down|" +
  "(?:na|nahi|न|ना|नहीं) (?:utre|utri|jaye|jaaye|jaye to|jaati|jaata|ruke|ruki|उतरे|जाए|रुके)|(?:kam|theek|thik|band|sahi|कम|ठीक|बंद) (?:na|nahi|न|ना|नहीं) (?:ho|hua|hui|हो|हुआ|हुई)|rahe to|rahe toh|bana rahe|रहे तो|kuraiyala\\S*|kuraiyalana|pogala\\S*|குறையல\\S*|போகல\\S*";
const NOT_BETTER =
  "not better|no better|not feeling better|not feel better|don't feel better|doesn't feel better|not get better|doesn't get better|don't get better|no improvement|no relief|not improve|doesn't improve|not improving|not improved|still unwell|still sick|not well|not okay|not ok|" +
  "(?:aaram|araam|fark|farak|आराम|फर्क) (?:na|nahi|न|ना|नहीं) (?:mile|ho|aaye|lage|मिले|हो|आए|लगे)|(?:theek|thik|sahi|ठीक|सही) (?:na|nahi|न|ना|नहीं) (?:ho|lage|हो|लगे)|sari aagala\\S*|sariyaagala\\S*|gunam aagala\\S*|சரியாகல\\S*|சரி ஆகல\\S*|குணமாகல\\S*";
const WORSE = "worse|worsens|worsening|increases|increase|gets high|goes up|badhe|badh jaye|badh jaaye|badh gaya|zyada ho|zyada hua|बढ़े|बढ़ जाए|ज्यादा हो|adhigam aana\\S*|adhigamaana\\S*|அதிகமா\\S*|அதிகம் ஆனா\\S*";
const NEEDED = "if needed|if required|only if needed|sos|prn|zaroorat ho|zaroorat pade|zarurat ho|zarurat pade|ज़रूरत हो|जरूरत हो|जरूरत पड़े|thevai\\S*|தேவைப்பட்டா\\S*";

const symptom = (words: string) => CONDITIONS.find(([key, pattern]) => key in PHRASES.en && `the_${key}` in PHRASES.en && find(words, pattern))?.[0];

/** "stays:fever", "worse", "better", "needed", or "words:..." for a reason the phrases don't cover. Null when the visit has no "if". */
export function reviewReason(clause: string): string | null {
  const words = plain(clause);
  const about = symptom(words);
  if (find(words, WORSE) && (about || find(words, IF))) return about ? `worse:${about}` : "worse";
  // "Levipil to continue, EEG review after three months" has no "if" in it, and says nothing of getting better.
  const stays = !!find(words, STAYS) && (!!find(words, IF) || !find(words, "continue|continues|continuing|persist|persists|persisting|remains|stays"));
  if (about && stays) return `stays:${about}`;
  if (find(words, `${NOT_BETTER}|symptoms? (?:continue|persist)|problem (?:continues|persists)`) || (stays && !find(words, ILL))) return "better";
  if (find(words, NEEDED)) return "needed";
  // An "if" we don't know is shown in the doctor's own words, cut at the comma.
  const at = /(?:^|[\s,])((?:if|unless|in case)\s[^,.;\n]{3,60})/i.exec(clause);
  return at ? `words:${at[1].replace(/\s+(?:come|visit|review|see me)\b.*$/i, "").trim()}` : null;
}

/** "if the fever continues", in the page's language. */
export function reasonText(reason: string, lang: PatientLang): string {
  const t = PHRASES[lang];
  const cut = reason.indexOf(":");
  const [kind, about] = cut < 0 ? [reason, ""] : [reason.slice(0, cut), reason.slice(cut + 1)];
  if (kind === "words") return lang === "en" ? about : t.ifTold;
  if (kind === "better") return t.ifNotBetter;
  if (kind === "needed") return t.ifNeeded;
  const name = t[`the_${about}`];
  return name ? (kind === "worse" ? t.ifWorse : t.ifStays).replace("{a}", name) : t.ifWorseAny;
}
