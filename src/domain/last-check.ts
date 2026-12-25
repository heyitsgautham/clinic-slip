// The last look over a finished pad. Whatever a doctor would miss most is either on the page or in "Heard, not used":
// a referral, a sign to come back for, something refused, a later step, and any number with a unit.
// Medicines, doses, lengths, allergies and complaints are looked for in orphans.ts, and the words inside an order in whole.ts.

import type { Evidence, Segment, TrayItem } from "./types";
import { conceptsIn } from "./concepts";
import { numbersIn, UNIT_WORDS } from "./parse";
import { find, plain, tokens } from "./text";

const REFER =
  "refer|referred|referring|referral|(?:sending|send|sent|shifting|shift) (?:you|him|her|them|the patient|patient) (?:to|for)|(?:see|consult|meet|visit|show (?:it )?to) (?:a |an |the |our |dr )?(?:[^ ]+ )?(?:specialist|surgeon|cardiologist|neurologist|orthopaedic|orthopedic|gynaecologist|gynecologist|dermatologist|ophthalmologist|eye doctor|ent|paediatrician|pediatrician|psychiatrist|physiotherapist|dentist|oncologist|urologist|nephrologist|endocrinologist|gastroenterologist|pulmonologist)|" +
  "(?:specialist|surgeon|bade doctor|bade hospital|cardiologist|neurologist|hospital|emergency) (?:ko |mein |me |ke paas )?(?:dikhao|dikhana|dikhaiye|dikha|bhej|bhejna|jaana|jao|jaiye|le jao|le jaana|refer)|bhej (?:raha|rahi|rahe)|ambulance|admit|admission|bharti|भर्ती|रेफर|भेज रहा|भेज रही|एम्बुलेंस|refer pannaren|anuppuren|அனுப்பறேன்|ரெஃபர்|ஆம்புலன்ஸ்";
const COME_BACK = "bring (?:him|her|it|them|the (?:child|baby)) (?:in|back|to)|come back|come (?:sooner|earlier|immediately|straight)|return|rush|go to (?:the |a )?(?:hospital|emergency|er|casualty)|report immediately|call me|tell me (?:at once|immediately)|show (?:me )?immediately|earlier if|sooner if|turant (?:aana|aaiye|dikhana|dikhao|le aana|batana|hospital)|jaldi (?:aana|dikhana)|foran|wapas (?:aana|aaiye)|(?:dikhana|dikhao|aana|aaiye|batana|phone karna)|तुरंत|दिखाना|दिखाइए|आना|आइए|बताना|udane|udanadiya|vaanga|உடனே|வாங்க";
const IF = "if|when|in case|agar|jab|[^ ]+(?:e|en|ein|ye) (?:to|toh)|ho to|ho toh|hua to|hui to|aaye to|lage to|badhe to|unless|अगर|जब|हो तो|आए तो|लगे तो|irundha|vandha|இருந்தா|வந்தா";
/** "No alcohol", "don't rub it" and "thanda mat peena". A patient's "bukhar nahi hai" is not one of these. */
const REFUSED =
  "(?:no|avoid|don't|dont|do not|never|stop) (?:[^ ]+ ){0,3}?(?:alcohol|smoking|smoke|beer|drinks?|driving|drive|sugar|salt|sweets|spicy|oily|fried|outside|junk|cold|ice|lifting|lift|bending|bend|gym|exercise|running|swimming|sun|makeup|soap|rub|rubbing|scratch|scratching|touch|milk|tea|coffee|red meat|meat|squat|squatting|antibiotics?|painkillers?|bath|water)|" +
  "(?:[^ ]+ ){1,2}(?:mat|nahi|na|मत|नहीं) (?:khana|khaiye|khao|peena|piyo|pijiye|karna|karo|kariye|kijiye|lagana|lagao|chhuna|ragadna|uthana|chalana|jaana|rakhna|lena|खाना|खाइए|पीना|पीजिए|करना|कीजिए|लगाना|उठाना|जाना)|(?:[^ ]+ )(?:saapidaadheenga|saapida koodadhu|kudikka koodadhu|pannaadheenga|saapidatheenga|சாப்பிடாதீங்க|சாப்பிடக்கூடாது|குடிக்காதீங்க|பண்ணாதீங்க)";
const LATER = "(?:phir|then|after that|followed by|uske baad|फिर|उसके बाद|apram|appuram|அப்புறம்|பிறகு) (?:[^ ]+ ){0,2}?\\d+";
/** A result with its number: "TSH 9 aaya hai". A test for later has the number of days instead. */
const RESULT = "(?:tsh|t3|t4|hba1c|a1c|sugar|fasting|pp|creatinine|potassium|sodium|hb|haemoglobin|hemoglobin|uric acid|cholesterol|ldl|platelets?|esr|crp|vitamin d|b12|spo2|inr|urea|sgpt|sgot|bilirubin|टीएसएच|शुगर|हीमोग्लोबिन|சுகர்) (?:is |was |has come (?:back )?(?:a little )?(?:high |low )?at |at |ka |ki |level )?(\\d+(?:\\.\\d+)?)(?! (?:days?|weeks?|months?|din|hafte|mahine|baar|times?|दिन|हफ्ते|महीने))";
const VACCINE = "vaccine|vaccines|vaccination|tika|teeka|टीका|injection now|dose (?:today|now)|booster|தடுப்பூசி";

/**
 * `shown` holds every word that is on the page or already listed. `page` is what the page says, for words the reader put in English.
 */
export function lastCheck(segments: Segment[], shown: Evidence[], page: string): TrayItem[] {
  const out: TrayItem[] = [];
  const onPage = plain(page);
  for (const seg of segments) {
    if (seg.source === "photo") continue;
    const covered = shown.filter((e) => e.segmentId === seg.id);
    let from = 0;
    for (const s of seg.text.split(/(?<=[.?!।\n])(?=\s)|\n/)) {
      const start = seg.text.indexOf(s, from);
      from = start + s.length;
      if (!s.trim() || /[?？]\s*$/.test(s)) continue;
      const words = tokens(s).filter((t) => /[\p{L}\p{N}]/u.test(t.c));
      const open = words.filter((w) => !covered.some((e) => e.start < start + w.end && start + w.start < e.end));
      if (!open.length) continue;
      const clause = plain(s);
      const miss = (pattern: string) => {
        const hit = find(clause, pattern);
        if (!hit) return null;
        const first = clause.slice(0, hit.index).split(" ").length - 2;
        const mine = words.slice(Math.max(0, first), first + hit[0].trim().split(" ").length);
        // Said, and none of it is on the page.
        return mine.length && mine.every((w) => open.includes(w)) ? hit : null;
      };
      const add = (reason: string) => {
        const lead = s.length - s.trimStart().length;
        const at = { segmentId: seg.id, start: start + lead, end: start + s.trimEnd().length };
        if (!out.some((t) => t.id.startsWith(`t-${seg.id}-${at.start}-`))) out.push({ id: `t-${seg.id}-${at.start}-last`, text: s.trim().slice(0, 160), reason, important: true, evidence: [at] });
      };
      if (miss(REFER) && !find(onPage, "refer|referred|referral|ambulance|admit|admission|emergency")) add("Referral heard, not on the page");
      else if (miss(COME_BACK) && find(clause, IF)) add("Return sign heard, not on the page");
      else if (miss(LATER)) add("A later step heard, not on the page");
      else if (miss(REFUSED)) add('A "no" heard, not on the page');
      else if (miss(VACCINE) && !conceptsIn(page).length && !find(onPage, "vaccine|vaccines|vaccination")) add("Vaccine or injection heard, not on the page");
      else {
        const result = find(clause, RESULT);
        const value = result?.[1];
        if (value && !find(onPage, value.replace(".", "\\."))) add("Result heard, not on the page");
        const stray = numbersIn(s).find((n) => ["strength", "amount"].includes(n.kind) && find(` ${n.unit} `, `${UNIT_WORDS}|mg|mcg|ml|units?`) && open.some((w) => w.start === n.start));
        if (stray && !find(onPage, String(stray.n))) add("Number heard, not on the page");
      }
    }
  }
  return out;
}
