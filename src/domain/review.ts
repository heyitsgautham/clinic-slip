// "Come back if the fever continues beyond 3 days" is a date and a reason. This reads the reason.
// The reason is kept as a short code, so both halves of the page can say it from the checked phrases.

import { ILL, parseReview } from "./parse";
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

const SOONER = "immediately|at once|right away|straight ?away|sooner|earlier|before (?:that|then)|same day|any ?time|emergency|turant|foran|jaldi|pehle|pahle|seedha|तुरंत|फौरन|जल्दी|पहले|udane|odane|munnadi|munnaadi|உடனே|உடனடியாக|முன்னாடி|முன்பே";
/** "Five days or SOS": an "or" in front of an "if" is a second way to come back, unless the visit itself hangs on an "if". */
const OR_IF = /^ ?(?:or|and|ya|aur|या|और) (?:before )?(?:if|when|sos|prn|agar|jab|zaroorat|zarurat|अगर|जब|जरूरत|ज़रूरत)(?= |$)|^ ?(?:sos|prn) ?$/;
/**
 * "Review in three days, or come back immediately if breathing gets worse" is a visit on a date, and advice for before it.
 * Joined, they once told a patient who was getting worse to wait three days. The advice stands on its own line.
 */
export function plannedPart(clause: string): string {
  const next = "(?:come|return|report|call|visit|sooner|earlier|before|immediately|at once|straight|right away|if|when|sos|prn|agar|jab|zaroorat|zarurat|turant|jaldi|pehle|pahle|अगर|जब|जरूरत|ज़रूरत|तुरंत|जल्दी|पहले|udane|உடனே)";
  // "If fever or cough persists" is one clause, so an "or" parts two of them only before a new "come" or "if".
  const parts = clause.split(new RegExp(`[,;.।\\n/]\\s*|\\s+(?=(?:else|otherwise|warna|वरना|illana|இல்லனா)\\s)|\\s+(?=(?:or|but|and|ya|aur|lekin|या|और|लेकिन)\\s+${next}(?![\\p{L}\\p{N}]))|\\s+(?=(?:sooner|earlier)\\s)|\\s*[-–—&(]\\s*(?=(?:sos|prn)(?![\\p{L}\\p{N}]))|(?<!\\s(?:or|and|ya|aur|या|और))\\s+(?=(?:sos|prn)[^\\p{L}\\p{N}]*$)`, "iu"));
  const dated = (x: string) => !!parseReview(x, "2026-01-01").value;
  const planned = parts.filter((x, i) => {
    const words = plain(x);
    const before = parts.slice(0, i).join(", ");
    if (find(words, SOONER)) return false;
    // "5 days, or come back in 2 days if fever persists": the plan is the date with no "if" of its own.
    return !(i > 0 && (OR_IF.test(words) || (find(words, IF) && dated(x) && dated(before))) && !find(plain(before), IF));
  });
  return planned.length === parts.length ? clause : planned.join(", ");
}

/** How many troubles are named. "Headache" and "sir dard" are one, though they hold a pain. */
const troubles = (words: string) => {
  let left = words;
  return CONDITIONS.filter(([, pattern]) => { const hit = find(left, pattern); if (hit) left = left.replace(hit[0].trim(), " "); return !!hit; }).length;
};
const symptom = (words: string) => CONDITIONS.find(([key, pattern]) => key in PHRASES.en && `the_${key}` in PHRASES.en && find(words, pattern))?.[0];

/** "stays:fever", "worse", "better", "needed", or "words:..." for a reason the phrases don't cover. Null when the visit has no "if". */
export function reviewReason(said: string): string | null {
  const clause = plannedPart(said);
  const words = plain(clause);
  // "If fever or cough persists" has no phrase that says both, so it stays in the doctor's words. "Headache" is one symptom, though it holds a pain.
  const own = /(?:^|[\s,])((?:if|unless|in case)\s[^,.;\n]{3,160})/i.exec(clause)?.[1].replace(/\s+(?:come|visit|review|see me)\b.*$/i, "").trim();
  if (own && troubles(plain(own)) > 1) return `words:${own}`;
  const about = symptom(words);
  if (find(words, WORSE) && (about || find(words, IF))) return about ? `worse:${about}` : "worse";
  // "Levipil to continue, EEG review after three months" has no "if" in it, and says nothing of getting better.
  const stays = !!find(words, STAYS) && (!!find(words, IF) || !find(words, "continue|continues|continuing|persist|persists|persisting|remains|stays"));
  if (about && stays) return `stays:${about}`;
  if (find(words, `${NOT_BETTER}|symptoms? (?:continue|persist)|problem (?:continues|persists)`) || (stays && !find(words, ILL))) return "better";
  if (find(words, NEEDED)) return "needed";
  // An "if" we don't know is shown in the doctor's own words, cut at the comma.
  return own ? `words:${own}` : null;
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
