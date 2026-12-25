// The patient's half. Every word comes from the tables below, and data/phrases-review.md lists them all.
// Digits stay 1, 2, 3 and medicine names stay in English. {n} is a number, {a} and {b} are strengths.

import type { Amount, MedicineLine, PatientLang, Timing } from "./types";
import { reasonText } from "./review";
import { GIVEN, half, mealsIn, STOPPING, unitForForm } from "./parse";
import { find, plain } from "./text";

type Phrases = Record<string, string>;
export const PHRASES: Record<PatientLang, Phrases> = {
  en: {
    morning: "Morning", noon: "Afternoon", evening: "Evening", night: "Night",
    tablet: "tablet", tablets: "tablets", capsule: "capsule", capsules: "capsules", ml: "ml", drop: "drop", drops: "drops", puff: "puff", puffs: "puffs", respule: "respule", respules: "respules", unit: "unit", units: "units", sachet: "sachet", sachets: "sachets", spoon: "spoon", spoons: "spoons", teaspoon: "teaspoon", teaspoons: "teaspoons", tablespoon: "tablespoon", tablespoons: "tablespoons",
    half: "half (½)", halfCapsule: "half (½)", perDay: "{n} times a day", onceDay: "1 time a day", every: "Every {n} hours", weekly: "Only 1 time a week. Not every day", alternate: "1 day yes, 1 day no", perWeek: "{n} times a week. Not every day", everyDays: "1 time in {n} days. Not every day", everyWeeks: "1 time in {n} weeks. Not every day", onceMonth: "Only 1 time a month. Not every day", perMonth: "{n} times a month. Not every day", everyMonths: "1 time in {n} months. Not every day", once: "Only 1 time, now", onceAt: "Only 1 time. Not every day", needed: "Only if needed", most: "At most {n} times a day", mostOf: "At most {a} in one day",
    before: "Before food", after: "After food", with: "With food", empty: "On an empty stomach", days: "For {n} days", day1: "For 1 day", ongoing: "Keep taking it until the doctor says stop",
    fever: "If there is fever", headache: "If there is a headache", pain: "If there is pain", vomiting: "If there is vomiting", nausea: "If there is nausea", nauseaAndVomiting: "If there is nausea and vomiting", nauseaOrVomiting: "If there is nausea or vomiting", wheezing: "If there is wheezing", gas: "If there is gas", loose: "If there are loose motions", acidity: "If there is acidity", cough: "If there is a cough", itching: "If there is itching", breathless: "If breathing is hard", sleep: "If you can't sleep", dizzy: "If you feel dizzy", eachMotion: "After every loose motion",
    leftEye: "Left eye", rightEye: "Right eye", bothEyes: "Both eyes", leftEar: "Left ear", rightEar: "Right ear", bothEars: "Both ears", left: "Left side", right: "Right side", both: "Both sides",
    eye: "Put in the eye", ear: "Put in the ear", nose: "For the nose", rinse: "Rinse or gargle, then spit it out. Do not swallow", skin: "Put on the skin. Do not swallow", inhale: "Breathe it in", injection: "By injection", tongue: "Keep under the tongue", local: "Do not swallow",
    then: "Then", stopped: "Stop taking this medicine", changed: "Before {a}, now {b}", askTiming: "Ask the doctor when to take it", sips: "Small sips through the day", asBefore: "Keep taking it as before", checkFirst: "Check this medicine with the doctor before taking it", unsure: "Ask the doctor: {a}?", askAmount: "Ask the doctor how much to take",
    sunday: "On Sunday", monday: "On Monday", tuesday: "On Tuesday", wednesday: "On Wednesday", thursday: "On Thursday", friday: "On Friday", saturday: "On Saturday",
    reviewIf: "{a}, come back on {n}", ifStays: "If {a} continues", ifWorse: "If {a} gets worse", ifWorseAny: "If it gets worse", ifNotBetter: "If you are not better", ifNeeded: "If needed", ifTold: "If what the doctor described happens", the_fever: "the fever", the_headache: "the headache", the_pain: "the pain", the_vomiting: "the vomiting", the_loose: "the loose motions", the_acidity: "the acidity", the_cough: "the cough", the_itching: "the itching", the_breathless: "the trouble breathing", the_dizzy: "the dizziness",
    titleMedicines: "Your medicines", titleStop: "Medicines to stop", titleTests: "Tests", titleAdvice: "Advice", titleReview: "Next visit", review: "Come back on {n}", titleAllergy: "Allergy", toConfirm: "to confirm", readToYou: "Ask the doctor or chemist to read this line to you",
  },
  hi: {
    morning: "सुबह", noon: "दोपहर", evening: "शाम", night: "रात",
    tablet: "गोली", tablets: "गोली", capsule: "कैप्सूल", capsules: "कैप्सूल", ml: "ml", drop: "बूंद", drops: "बूंदें", puff: "पफ", puffs: "पफ", respule: "रेस्प्यूल", respules: "रेस्प्यूल", unit: "यूनिट", units: "यूनिट", sachet: "पैकेट", sachets: "पैकेट", spoon: "चम्मच", spoons: "चम्मच", teaspoon: "छोटा चम्मच", teaspoons: "छोटे चम्मच", tablespoon: "बड़ा चम्मच", tablespoons: "बड़े चम्मच",
    half: "आधी (½)", halfCapsule: "आधा (½)", perDay: "दिन में {n} बार", onceDay: "दिन में 1 बार", every: "हर {n} घंटे में", weekly: "हफ्ते में सिर्फ 1 बार। रोज़ नहीं", alternate: "1 दिन छोड़कर 1 दिन", perWeek: "हफ्ते में {n} बार। रोज़ नहीं", everyDays: "{n} दिन में 1 बार। रोज़ नहीं", everyWeeks: "{n} हफ्ते में 1 बार। रोज़ नहीं", onceMonth: "महीने में सिर्फ 1 बार। रोज़ नहीं", perMonth: "महीने में {n} बार। रोज़ नहीं", everyMonths: "{n} महीने में 1 बार। रोज़ नहीं", once: "सिर्फ 1 बार, अभी", onceAt: "सिर्फ 1 बार। रोज़ नहीं", needed: "सिर्फ ज़रूरत पड़ने पर", most: "दिन में ज़्यादा से ज़्यादा {n} बार", mostOf: "एक दिन में ज़्यादा से ज़्यादा {a}",
    before: "खाने से पहले", after: "खाने के बाद", with: "खाने के साथ", empty: "खाली पेट", days: "{n} दिन तक", day1: "1 दिन तक", ongoing: "जब तक डॉक्टर मना न करें, लेते रहें",
    fever: "बुखार होने पर", headache: "सिर दर्द होने पर", pain: "दर्द होने पर", vomiting: "उल्टी होने पर", nausea: "जी मिचलाने पर", nauseaAndVomiting: "जी मिचलाने और उल्टी होने पर", nauseaOrVomiting: "जी मिचलाने या उल्टी होने पर", wheezing: "सांस में सीटी जैसी आवाज़ आने पर", gas: "गैस होने पर", loose: "दस्त होने पर", acidity: "पेट या सीने में जलन होने पर", cough: "खांसी होने पर", itching: "खुजली होने पर", breathless: "सांस लेने में तकलीफ होने पर", sleep: "नींद न आने पर", dizzy: "चक्कर आने पर", eachMotion: "हर दस्त के बाद",
    leftEye: "बाईं आंख में", rightEye: "दाईं आंख में", bothEyes: "दोनों आंखों में", leftEar: "बाएं कान में", rightEar: "दाएं कान में", bothEars: "दोनों कानों में", left: "बाईं तरफ", right: "दाईं तरफ", both: "दोनों तरफ",
    eye: "आंख में डालें", ear: "कान में डालें", nose: "नाक के लिए", rinse: "कुल्ला या गरारा करके थूक दें। निगलें नहीं", skin: "त्वचा पर लगाएं। खाएं नहीं", inhale: "सांस के साथ अंदर खींचें", injection: "इंजेक्शन से", tongue: "जीभ के नीचे रखें", local: "मुंह से न लें",
    then: "फिर", stopped: "यह दवा अब न लें", changed: "पहले {a}, अब {b}", askTiming: "कब लेनी है, डॉक्टर से पूछें", sips: "दिन भर थोड़ा-थोड़ा करके पिएं", asBefore: "पहले की तरह लेते रहें", checkFirst: "यह दवा लेने से पहले डॉक्टर से पूछ लें", unsure: "डॉक्टर से पूछ लें: {a}?", askAmount: "कितनी लेनी है, डॉक्टर से पूछें",
    sunday: "रविवार को", monday: "सोमवार को", tuesday: "मंगलवार को", wednesday: "बुधवार को", thursday: "गुरुवार को", friday: "शुक्रवार को", saturday: "शनिवार को",
    reviewIf: "{a}, तो {n} को दोबारा दिखाएं", ifStays: "अगर {a} ठीक न हो", ifWorse: "अगर {a} बढ़ जाए", ifWorseAny: "अगर तकलीफ़ बढ़ जाए", ifNotBetter: "अगर आराम न हो", ifNeeded: "अगर ज़रूरत हो", ifTold: "अगर डॉक्टर की बताई हुई बात हो", the_fever: "बुखार", the_headache: "सिर दर्द", the_pain: "दर्द", the_vomiting: "उल्टी", the_loose: "दस्त", the_acidity: "जलन", the_cough: "खांसी", the_itching: "खुजली", the_breathless: "सांस की तकलीफ़", the_dizzy: "चक्कर",
    titleMedicines: "आपकी दवाइयां", titleStop: "ये दवाइयां बंद करें", titleTests: "जांच", titleAdvice: "सलाह", titleReview: "अगली बार कब आना है", review: "{n} को दोबारा दिखाएं", titleAllergy: "एलर्जी", toConfirm: "डॉक्टर से पक्का करें", readToYou: "जो लाइन अंग्रेज़ी अक्षरों में है, वह डॉक्टर या दवा की दुकान वाले से पढ़वा लें",
  },
  ta: {
    morning: "காலை", noon: "மதியம்", evening: "மாலை", night: "இரவு",
    tablet: "மாத்திரை", tablets: "மாத்திரைகள்", capsule: "கேப்சூல்", capsules: "கேப்சூல்கள்", ml: "ml", drop: "சொட்டு", drops: "சொட்டுகள்", puff: "பஃப்", puffs: "பஃப்", respule: "ரெஸ்பியூல்", respules: "ரெஸ்பியூல்", unit: "யூனிட்", units: "யூனிட்", sachet: "பாக்கெட்", sachets: "பாக்கெட்டுகள்", spoon: "ஸ்பூன்", spoons: "ஸ்பூன்", teaspoon: "டீஸ்பூன்", teaspoons: "டீஸ்பூன்", tablespoon: "டேபிள்ஸ்பூன்", tablespoons: "டேபிள்ஸ்பூன்",
    half: "அரை (½)", halfCapsule: "அரை (½)", perDay: "ஒரு நாளைக்கு {n} முறை", onceDay: "ஒரு நாளைக்கு 1 முறை", every: "{n} மணி நேரத்துக்கு 1 முறை", weekly: "வாரத்துக்கு 1 முறை மட்டும். தினமும் வேண்டாம்", alternate: "1 நாள் விட்டு 1 நாள்", perWeek: "வாரத்துக்கு {n} முறை. தினமும் வேண்டாம்", everyDays: "{n} நாட்களுக்கு 1 முறை. தினமும் வேண்டாம்", everyWeeks: "{n} வாரங்களுக்கு 1 முறை. தினமும் வேண்டாம்", onceMonth: "மாதத்துக்கு 1 முறை மட்டும். தினமும் வேண்டாம்", perMonth: "மாதத்துக்கு {n} முறை. தினமும் வேண்டாம்", everyMonths: "{n} மாதங்களுக்கு 1 முறை. தினமும் வேண்டாம்", once: "1 முறை மட்டும், இப்போது", onceAt: "1 முறை மட்டும். தினமும் வேண்டாம்", needed: "தேவைப்பட்டால் மட்டும்", most: "ஒரு நாளைக்கு அதிகபட்சம் {n} முறை", mostOf: "ஒரு நாளைக்கு மொத்தம் அதிகபட்சம் {a}",
    before: "சாப்பாட்டுக்கு முன்", after: "சாப்பிட்ட பிறகு", with: "சாப்பாட்டுடன்", empty: "வெறும் வயிற்றில்", days: "{n} நாட்கள்", day1: "1 நாள்", ongoing: "டாக்டர் நிறுத்தச் சொல்லும் வரை தொடரவும்",
    fever: "காய்ச்சல் இருந்தால்", headache: "தலைவலி இருந்தால்", pain: "வலி இருந்தால்", vomiting: "வாந்தி இருந்தால்", nausea: "குமட்டல் இருந்தால்", nauseaAndVomiting: "குமட்டலும் வாந்தியும் இருந்தால்", nauseaOrVomiting: "குமட்டல் அல்லது வாந்தி இருந்தால்", wheezing: "மூச்சில் விசில் சத்தம் வந்தால்", gas: "வாயு தொல்லை இருந்தால்", loose: "வயிற்றுப்போக்கு இருந்தால்", acidity: "நெஞ்செரிச்சல் இருந்தால்", cough: "இருமல் இருந்தால்", itching: "அரிப்பு இருந்தால்", breathless: "மூச்சு விட சிரமம் இருந்தால்", sleep: "தூக்கம் வராவிட்டால்", dizzy: "தலைசுற்றல் இருந்தால்", eachMotion: "ஒவ்வொரு பேதிக்குப் பிறகும்",
    leftEye: "இடது கண்ணில்", rightEye: "வலது கண்ணில்", bothEyes: "இரண்டு கண்களிலும்", leftEar: "இடது காதில்", rightEar: "வலது காதில்", bothEars: "இரண்டு காதுகளிலும்", left: "இடது பக்கம்", right: "வலது பக்கம்", both: "இரண்டு பக்கமும்",
    eye: "கண்ணில் விடவும்", ear: "காதில் விடவும்", nose: "மூக்குக்கு", rinse: "வாய் கொப்பளித்துத் துப்பவும். விழுங்க வேண்டாம்", skin: "தோலில் தடவவும். சாப்பிட வேண்டாம்", inhale: "மூச்சில் உள்ளே இழுக்கவும்", injection: "ஊசி மூலம்", tongue: "நாக்கின் அடியில் வைக்கவும்", local: "வாயில் போட வேண்டாம்",
    then: "பிறகு", stopped: "இந்த மருந்தை இனி எடுக்க வேண்டாம்", changed: "முன்பு {a}, இப்போது {b}", askTiming: "எப்போது எடுக்க வேண்டும் என்று டாக்டரிடம் கேட்கவும்", sips: "நாள் முழுவதும் கொஞ்சம் கொஞ்சமாக குடிக்கவும்", asBefore: "முன்பு எடுத்தது போலவே தொடரவும்", checkFirst: "இந்த மருந்தை எடுக்கும் முன் டாக்டரிடம் கேட்கவும்", unsure: "டாக்டரிடம் கேட்கவும்: {a}?", askAmount: "எவ்வளவு எடுக்க வேண்டும் என்று டாக்டரிடம் கேட்கவும்",
    sunday: "ஞாயிறு அன்று", monday: "திங்கள் அன்று", tuesday: "செவ்வாய் அன்று", wednesday: "புதன் அன்று", thursday: "வியாழன் அன்று", friday: "வெள்ளி அன்று", saturday: "சனி அன்று",
    reviewIf: "{a}, {n} அன்று மீண்டும் வரவும்", ifStays: "{a} குறையவில்லை என்றால்", ifWorse: "{a} அதிகமானால்", ifWorseAny: "தொந்தரவு அதிகமானால்", ifNotBetter: "சரியாகவில்லை என்றால்", ifNeeded: "தேவைப்பட்டால்", ifTold: "டாக்டர் சொன்னது நடந்தால்", the_fever: "காய்ச்சல்", the_headache: "தலைவலி", the_pain: "வலி", the_vomiting: "வாந்தி", the_loose: "வயிற்றுப்போக்கு", the_acidity: "நெஞ்செரிச்சல்", the_cough: "இருமல்", the_itching: "அரிப்பு", the_breathless: "மூச்சுத் திணறல்", the_dizzy: "தலைசுற்றல்",
    titleMedicines: "உங்கள் மருந்துகள்", titleStop: "நிறுத்த வேண்டிய மருந்துகள்", titleTests: "பரிசோதனைகள்", titleAdvice: "ஆலோசனை", titleReview: "அடுத்த முறை எப்போது வர வேண்டும்", review: "{n} அன்று மீண்டும் வரவும்", titleAllergy: "ஒவ்வாமை", toConfirm: "டாக்டரிடம் உறுதி செய்யவும்", readToYou: "ஆங்கில எழுத்தில் உள்ள வரியை டாக்டரிடமோ மருந்துக் கடையிலோ படித்துக் காட்டச் சொல்லவும்",
  },
};
export const patientLabels = (lang: PatientLang) => PHRASES[lang];

export const CONDITIONS: [string, string][] = [
  ["headache", "headache|sir dard|sar dard|sir me dard|सिर दर्द|सिरदर्द|thalai ?vali|தலைவலி"],
  ["fever", "fever|bukhar|bukhaar|बुखार|temperature|kaichal|kaaichal|காய்ச்சல்"],
  // Each phrase says the symptom that was named. "If nausea" once printed as "If there is vomiting", which changes when to take it.
  ["wheezing", "wheez\\S*"],
  ["breathless", "breathless|breathlessness|breathing|saans|सांस|moochu|மூச்சு"],
  ["nauseaAndVomiting", "(?:both )?nausea (?:and|aur) (?:vomit\\S*|ulti)|(?:both )?(?:vomit\\S*|ulti) (?:and|aur) nausea"],
  ["nauseaOrVomiting", "nausea (?:or|ya|/) (?:vomit\\S*|ulti)|(?:vomit\\S*|ulti) (?:or|ya|/) nausea"],
  ["nausea", "nausea|nauseous|nauseated"],
  ["vomiting", "vomit\\S*|ulti|उल्टी|vaanthi|vandhi|வாந்தி"],
  ["loose", "loose|motion|motions|dast|दस्त|diarrh\\S*|bedhi|பேதி|வயிற்றுப்போக்கு"],
  ["gas", "gas|गैस"],
  ["acidity", "acidity|jalan|जलन|nenjerichal|நெஞ்செரிச்சல்"],
  ["cough", "cough|khansi|khaansi|खांसी|irumal|இருமல்"],
  ["itching", "itch\\S*|khujli|खुजली|arippu|அரிப்பு"],
  ["sleep", "sleep|neend|नींद|thookam|தூக்கம்"],
  ["dizzy", "dizz\\S*|giddiness|chakkar|चक्कर|thalai ?sutral|தலைசுற்றல்"],
  ["pain", "pain|dard|दर्द|vali|வலி"],
];

const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w)\}/g, (_, k: string) => String(v[k] ?? ""));

/** "Morning, evening": only the first word of a line starts with a capital. */
const lower = (x: string) => x.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());
const inLine = (parts: string[]) => parts.filter(Boolean).map((x, i) => (i ? lower(x) : x)).join(", ");

/** "1 teaspoon (5 ml)", or the plain amount. */
const amountWords = (a: Amount, t: Phrases) => (a.spoons ? `${a.spoons === 0.5 ? "½" : half(a.spoons)} ${t[`${a.spoon === "table" ? "tablespoon" : "teaspoon"}${a.spoons > 1 ? "s" : ""}`]} (${a.value} ml)` : many(a.value, a.unit, t));
function many(n: number, unit: Amount["unit"], t: Phrases): string {
  if (unit === "application") return "";
  if (n === 0.5 && (unit === "tablet" || unit === "capsule")) return `${unit === "capsule" ? t.halfCapsule : t.half} ${t[unit]}`;
  const word = t[n > 1 && unit !== "ml" ? `${unit}s` : unit];
  return `${unit === "ml" ? n : half(n)} ${word}`;
}

const SLOTS = ["morning", "noon", "evening", "night"] as const;
type Daily = Extract<Timing, { kind: "daily" }>;

/**
 * How much at one time of day. "2-0-1" already counts puffs, drops or tablets, so one night puff never becomes two.
 * "1-0-1" with "2 puffs" only says when, and the amount is the same each time. Null when the two disagree or nothing was said.
 */
export function amountAt(timing: Daily, amount: Amount | null, unit: Amount["unit"] | null, slot: (typeof SLOTS)[number]): number | null {
  const counts = SLOTS.map((s) => timing[s]).filter((n) => n > 0);
  if (unit === "tablet" || unit === "capsule" || unit === "unit") return timing[slot];
  if (counts.every((n) => n === 1)) return amount?.value ?? null;
  // "2-0-1" of an inhaler or a drop can only be puffs or drops. Of a syrup it could be spoons, so it is asked.
  if (!amount && unit !== "puff" && unit !== "drop") return null;
  return !amount || Math.max(...counts) === amount.value ? timing[slot] : null;
}

function when(timing: Timing, amount: Amount | null, unit: Amount["unit"] | null, t: Phrases): string[] {
  const each = amount ? amountWords(amount, t) : "";
  switch (timing.kind) {
    case "daily": {
      const slots = SLOTS.filter((s) => timing[s] > 0);
      const amounts = slots.map((s) => amountAt(timing, amount, unit, s));
      const unclear = amounts.includes(null) && (amount !== null || (unit !== null && slots.some((s) => timing[s] !== 1)));
      const at = inLine(slots.map((s, i) => [t[s], amounts[i] !== null && unit ? many(amounts[i], unit, t) : ""].filter(Boolean).join(" ")));
      return unclear ? [at, t.askAmount] : [at];
    }
    case "times":
      return [[timing.perDay === 1 ? t.onceDay : fill(t.perDay, { n: timing.perDay }), each].filter(Boolean).join(", ")];
    case "every":
      return [[fill(t.every, { n: timing.hours }), each].filter(Boolean).join(", ")];
    case "weekly":
      return [[...(timing.day ? [t[timing.day.toLowerCase()]] : []), each].filter(Boolean).join(", "), t.weekly].filter(Boolean);
    case "alternate":
      return [[t.alternate, each].filter(Boolean).join(", ")];
    case "spaced": {
      const size = timing.per === "week" ? 7 : timing.per === "month" ? 30 : 1;
      const gap = timing.days / size;
      const rhythm =
        timing.per && gap === 1
          ? timing.per === "week" ? fill(t.perWeek, { n: timing.times }) : timing.times === 1 ? t.onceMonth : fill(t.perMonth, { n: timing.times })
          : fill(timing.per === "week" ? t.everyWeeks : timing.per === "month" ? t.everyMonths : t.everyDays, { n: gap });
      return [[...(timing.on ?? []).map((d) => t[d.toLowerCase()]), each].filter(Boolean).join(", "), rhythm].filter(Boolean);
    }
    case "once":
      return timing.at ? [[t[timing.at], each].filter(Boolean).join(" "), t.onceAt] : [[t.once, each].filter(Boolean).join(", ")];
    case "sips":
      return [[t.sips, each].filter(Boolean).join(", ")];
    case "asNeeded":
      return [[t.needed, each].filter(Boolean).join(", "), ...(timing.maxPerDay ? [fill(t.most, { n: timing.maxPerDay })] : []), ...(timing.most ? [fill(t.mostOf, { a: amountWords(timing.most, t) })] : [])];
  }
}

const LOCAL: Record<string, string> = { eye: "eye", ear: "ear", nasal: "nose", cream: "skin", ointment: "skin", gel: "skin", skin: "skin", inhaler: "inhale", respule: "inhale", injection: "injection", local: "local" };
/** A wash is spat out, and a gel or a paint for the mouth is not. "Morning 10 ml" of Hexidine once read like a syrup. */
const isRinse = (line: MedicineLine, form: string) => LOCAL[form] !== "inhale" && ((form === "mouth" && line.amount.value?.unit === "ml") || !!find(plain(`${line.name.text} ${line.asSaid?.text ?? ""} ${line.route.text}`), "mouth ?wash|gargles?|rinse|kulla|kullah|garara|garare|कुल्ला|गरारा|गरारे"));

/**
 * True while the doctor still has a question open on what the medicine is, how strong it is or when to take it.
 * An order that prints in the doctor's own words has nothing guessed in it, so it needs no such warning.
 */
export const needsAsking = (line: MedicineLine): boolean =>
  [line.name, line.strength].some((f) => f.state === "check") || (line.asSaid?.state !== "check" && [line.amount, line.timing, line.duration].some((f) => f.state === "check"));

const IF_WORDS =
  "if|when|whenever|only|there|there's|is|are|a|an|the|any|some|you|your|have|has|having|get|gets|feel|feels|for|in|case|of|and|as|needed|required|sos|prn|agar|jab|sirf|bas|hi|bhi|koi|ho|hone|hota|hoga|hua|to|toh|tab|tabhi|par|pe|aane|aaye|lage|lagne|mein|me|ke|liye|zaroorat|pade|padne|again|" +
  "अगर|जब|सिर्फ|बस|ही|भी|हो|होने|होता|होगा|तो|तब|पर|आने|आए|लगे|लगने|में|के|लिए|irundha|irundhal|irundhaal|vandha|vandhal|vandhaal|mattum|இருந்தா|இருந்தால்|வந்தா|வந்தால்|மட்டும்";
/** The checked phrase for a condition, only when it says all of it. "Fever above 101" and "if the fever has not gone" are more than "if there is fever". */
export function conditionPhrase(words: string): string | null {
  const s = plain(words);
  if (find(s, "(?<=^ )(?:after |आफ्टर )?(?:every|each|har|हर|एवरी) (?:loose |watery )?(?:motions?|stools?|dast|मोशन|दस्त)(?: ke baad| के बाद)?(?= $)")) return "eachMotion";
  const hit = CONDITIONS.map(([k, w]) => ({ k, at: find(s, w) })).find((x) => x.at);
  if (!hit?.at) return null;
  const left = `${s.slice(0, hit.at.index)} ${s.slice(hit.at.index + hit.at[0].length)}`.split(" ").filter((w) => /[\p{L}\p{N}]/u.test(w) && !find(` ${w} `, IF_WORDS));
  return left.length ? null : hit.k;
}

/** What the count at each time of day is a count of. Null when the doctor wrote an amount no field can read, such as "quarter tablet", because then nothing may be counted. */
export const amountUnit = (line: MedicineLine): Amount["unit"] | null =>
  line.amount.value?.unit ?? (line.amount.text === "units" ? "unit" : line.amount.text ? null : unitForForm((line.form.value ?? "").replace("~", "")));

/** True when the patient reads only the doctor's own words. The count under the sun and the moon must then stay empty, because it may say something else. */
export function inOwnWords(line: MedicineLine): boolean {
  const said = line.asSaid?.text ?? "";
  const timing = line.timing.value;
  // "Stop five days before the operation" says it all, and so does an order that prints only as it was spoken.
  const alone = !timing && !line.amount.value && !line.condition.text && !line.steps?.length;
  // "From tomorrow" and "through a spacer" don't say how often. A hold, or words the doctor confirmed, do say it all.
  const enough = line.asSaid?.state === "doctor" || !!find(plain(said), `${STOPPING}|${GIVEN}`);
  return !!said && (line.ownWords || line.asSaid!.state === "check" || (alone && enough));
}

/**
 * How to take one medicine, without its name, which the page prints in English above it.
 * A gap is never guessed: with no timing it says to ask the doctor.
 * While the medicine, its strength or its schedule is in doubt it gives no dose at all, only the instruction to check first.
 * An order that code did not fully understand prints in the doctor's own words, and never as a guessed schedule.
 */
export function patientText(line: MedicineLine, lang: PatientLang): string {
  const t = PHRASES[lang];
  const stop = lang === "hi" ? "।" : ".";
  const end = (x: string) => (/[.।!?]$/.test(x) ? x : `${x}${stop}`);
  if (line.status === "cancelled" || line.status === "taking") return "";
  if (needsAsking(line)) return `${t.checkFirst}${stop}`;
  if (line.status === "stopped") return `${t.stopped}${stop}`;
  const said = line.asSaid?.text ?? "";
  const timing = line.timing.value;
  const enough = line.asSaid?.state === "doctor" || !!find(plain(said), `${STOPPING}|${GIVEN}`);
  const form = (line.form.value ?? "").replace("~", "");
  const where = isRinse(line, form) ? "rinse" : (LOCAL[form] ?? (line.route.value === "Under the tongue" ? "tongue" : undefined));
  // The doctor's own words say how, and what must not be swallowed is still said.
  if (inOwnWords(line)) return [said, ...(where === "rinse" || where === "skin" || where === "local" ? [t[where]] : [])].map(end).join(" ");
  const amount = line.amount.value;
  const unit = amountUnit(line);
  const out: string[] = [];
  if (line.status === "changed" && line.previously && line.strength.text && !(/units$/.test(line.previously) && !/units?$/i.test(line.strength.text))) out.push(fill(t.changed, { a: line.previously, b: /^\p{L}/u.test(line.previously) ? `${line.name.text} ${line.strength.text}` : line.strength.text }));
  if (line.condition.text) {
    // A reason such as "for knee pain" beside a fixed schedule is not an "if", so the words stay as they were.
    const phrase = timing?.kind === "asNeeded" || !timing ? conditionPhrase(line.condition.text) : /\b(?:if|agar|when|ho to|hone par|ho toh)\b|अगर|हो तो|होने पर|இருந்|வந்/i.test(line.condition.text) ? conditionPhrase(line.condition.text) : null;
    out.push(phrase ? t[phrase] : line.condition.text);
  }
  if (timing) out.push(...when(timing, amount, unit, t));
  else {
    if (amount) out.push(amountWords(amount, t));
    if (line.timing.text) out.push(line.timing.text);
    // "Ecosprin you continue": the doctor said to go on, and nothing about when.
    if (line.status === "continue" && !said && !amount && !line.condition.text) out.push(t.asBefore);
    else if (!line.condition.text && !line.timing.text && !(said && enough)) out.push(t.askTiming);
  }
  // What the doctor typed by hand and no field can read stands as it was typed. The chemist's half has it, so this one must too.
  if (!amount && line.amount.text && line.amount.text !== "units") out.push(line.amount.text);
  else if (!amount && !said && (form === "syrup" || form === "drops")) out.push(t.askAmount);
  // A food or a side still in question is printed as a question. The other half of the paper says "to confirm" there.
  const sure = (x: string, f: { state: string }) => (f.state === "check" ? fill(t.unsure, { a: x }) : x);
  // "After dinner" says when, unless the schedule beside it already names a time of day.
  const meals = timing?.kind !== "daily" ? mealsIn(line.food.text) : [];
  if (line.food.value) out.push(sure(!meals.length ? t[line.food.value] : lang === "en" ? line.food.text : [...meals.map((m) => t[m.slot]), t[line.food.value]].join(", "), line.food));
  else if (line.food.text) out.push(line.food.text);
  const side = line.side.value;
  if (side) {
    const part = where === "eye" ? "Eye" : where === "ear" ? "Ear" : "";
    out.push(sure(part ? t[side === "both" ? `both${part}s` : `${side}${part}`] : t[side], line.side));
  }
  if (said) out.push(said);
  if (where && !(side && (where === "eye" || where === "ear"))) out.push(t[where]);
  const length = (d: typeof line.duration.value) => (!d ? "" : "ongoing" in d ? t.ongoing : d.days === 1 ? t.day1 : fill(t.days, { n: d.from ? `${d.from}-${d.days}` : d.days }));
  if (line.duration.value) out.push(length(line.duration.value));
  else if (line.duration.text) out.push(line.duration.text);
  for (const s of line.steps ?? []) {
    const mg = /^([\d.]+ (?:mg|mcg))/.exec(s.text)?.[1];
    const how = [mg, s.timing ? when(s.timing, s.amount, s.amount?.unit ?? unit, t).join(", ") : s.amount ? amountWords(s.amount, t) : "", length(s.duration), s.said].filter((x): x is string => !!x);
    // A step that no field could hold keeps the words it was given in.
    out.push(how.length ? `${t.then} ${how.map(lower).join(", ")}` : s.text);
  }
  return out.filter(Boolean).map(end).join(" ");
}

const MONTHS: Record<PatientLang, string[]> = {
  en: "January February March April May June July August September October November December".split(" "),
  hi: "जनवरी फरवरी मार्च अप्रैल मई जून जुलाई अगस्त सितंबर अक्टूबर नवंबर दिसंबर".split(" "),
  ta: "ஜனவரி பிப்ரவரி மார்ச் ஏப்ரல் மே ஜூன் ஜூலை ஆகஸ்ட் செப்டம்பர் அக்டோபர் நவம்பர் டிசம்பர்".split(" "),
};
export const PATIENT_MONTHS = MONTHS;
/** "Come back on 7 May 2026", or "If the fever continues, come back on 7 May 2026", in the patient's language. */
export function patientReview(isoDate: string, lang: PatientLang, reason?: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const n = `${d} ${MONTHS[lang][m - 1]} ${y}`;
  return reason ? fill(PHRASES[lang].reviewIf, { a: reasonText(reason, lang), n }) : fill(PHRASES[lang].review, { n });
}
