// The patient's half. Every word comes from the tables below, and data/phrases-review.md lists them all.
// Digits stay 1, 2, 3 and medicine names stay in English. {n} is a number, {a} and {b} are strengths.

import type { Amount, MedicineLine, PatientLang, Timing } from "./types";
import { find, plain } from "./text";

type Phrases = Record<string, string>;
export const PHRASES: Record<PatientLang, Phrases> = {
  en: {
    morning: "Morning", noon: "Afternoon", evening: "Evening", night: "Night",
    tablet: "tablet", tablets: "tablets", capsule: "capsule", capsules: "capsules", ml: "ml", drop: "drop", drops: "drops", puff: "puff", puffs: "puffs", unit: "unit", units: "units", sachet: "sachet", sachets: "sachets", spoon: "spoon", spoons: "spoons",
    half: "half (½)", perDay: "{n} times a day", onceDay: "1 time a day", every: "Every {n} hours", weekly: "Only 1 time a week. Not every day", alternate: "1 day yes, 1 day no", perWeek: "{n} times a week. Not every day", everyDays: "1 time in {n} days. Not every day", everyWeeks: "1 time in {n} weeks. Not every day", onceMonth: "Only 1 time a month. Not every day", perMonth: "{n} times a month. Not every day", everyMonths: "1 time in {n} months. Not every day", once: "Only 1 time, now", needed: "Only if needed", most: "At most {n} times a day",
    before: "Before food", after: "After food", with: "With food", empty: "On an empty stomach", days: "For {n} days", day1: "For 1 day", ongoing: "Keep taking it until the doctor says stop",
    fever: "If there is fever", headache: "If there is a headache", pain: "If there is pain", vomiting: "If there is vomiting", loose: "If there are loose motions", acidity: "If there is acidity", cough: "If there is a cough", itching: "If there is itching", breathless: "If breathing is hard", sleep: "If you can't sleep", dizzy: "If you feel dizzy",
    leftEye: "Left eye", rightEye: "Right eye", bothEyes: "Both eyes", leftEar: "Left ear", rightEar: "Right ear", bothEars: "Both ears", left: "Left side", right: "Right side", both: "Both sides",
    eye: "Put in the eye", ear: "Put in the ear", nose: "For the nose", skin: "Put on the skin. Do not swallow", inhale: "Breathe it in", injection: "By injection", tongue: "Keep under the tongue", local: "Do not swallow",
    then: "Then", stopped: "Stop taking this medicine", changed: "Before {a}, now {b}", askTiming: "Ask the doctor when to take it", checkFirst: "Check this medicine with the doctor before taking it", askAmount: "Ask the doctor how much to take",
    sunday: "On Sunday", monday: "On Monday", tuesday: "On Tuesday", wednesday: "On Wednesday", thursday: "On Thursday", friday: "On Friday", saturday: "On Saturday",
    titleMedicines: "Your medicines", titleStop: "Medicines to stop", titleTests: "Tests", titleAdvice: "Advice", titleReview: "Next visit", review: "Come back on {n}", titleAllergy: "Allergy",
  },
  hi: {
    morning: "सुबह", noon: "दोपहर", evening: "शाम", night: "रात",
    tablet: "गोली", tablets: "गोली", capsule: "कैप्सूल", capsules: "कैप्सूल", ml: "ml", drop: "बूंद", drops: "बूंदें", puff: "पफ", puffs: "पफ", unit: "यूनिट", units: "यूनिट", sachet: "पैकेट", sachets: "पैकेट", spoon: "चम्मच", spoons: "चम्मच",
    half: "आधी (½)", perDay: "दिन में {n} बार", onceDay: "दिन में 1 बार", every: "हर {n} घंटे में", weekly: "हफ्ते में सिर्फ 1 बार। रोज़ नहीं", alternate: "1 दिन छोड़कर 1 दिन", perWeek: "हफ्ते में {n} बार। रोज़ नहीं", everyDays: "{n} दिन में 1 बार। रोज़ नहीं", everyWeeks: "{n} हफ्ते में 1 बार। रोज़ नहीं", onceMonth: "महीने में सिर्फ 1 बार। रोज़ नहीं", perMonth: "महीने में {n} बार। रोज़ नहीं", everyMonths: "{n} महीने में 1 बार। रोज़ नहीं", once: "सिर्फ 1 बार, अभी", needed: "सिर्फ ज़रूरत पड़ने पर", most: "दिन में ज़्यादा से ज़्यादा {n} बार",
    before: "खाने से पहले", after: "खाने के बाद", with: "खाने के साथ", empty: "खाली पेट", days: "{n} दिन तक", day1: "1 दिन", ongoing: "जब तक डॉक्टर मना न करें, लेते रहें",
    fever: "बुखार होने पर", headache: "सिर दर्द होने पर", pain: "दर्द होने पर", vomiting: "उल्टी होने पर", loose: "दस्त होने पर", acidity: "पेट या सीने में जलन होने पर", cough: "खांसी होने पर", itching: "खुजली होने पर", breathless: "सांस लेने में तकलीफ होने पर", sleep: "नींद न आने पर", dizzy: "चक्कर आने पर",
    leftEye: "बाईं आंख में", rightEye: "दाईं आंख में", bothEyes: "दोनों आंखों में", leftEar: "बाएं कान में", rightEar: "दाएं कान में", bothEars: "दोनों कानों में", left: "बाईं तरफ", right: "दाईं तरफ", both: "दोनों तरफ",
    eye: "आंख में डालें", ear: "कान में डालें", nose: "नाक के लिए", skin: "त्वचा पर लगाएं। खाएं नहीं", inhale: "सांस के साथ अंदर खींचें", injection: "इंजेक्शन से", tongue: "जीभ के नीचे रखें", local: "मुंह से न लें",
    then: "फिर", stopped: "यह दवा अब न लें", changed: "पहले {a}, अब {b}", askTiming: "कब लेनी है, डॉक्टर से पूछें", checkFirst: "यह दवा लेने से पहले डॉक्टर से पूछ लें", askAmount: "कितनी लेनी है, डॉक्टर से पूछें",
    sunday: "रविवार को", monday: "सोमवार को", tuesday: "मंगलवार को", wednesday: "बुधवार को", thursday: "गुरुवार को", friday: "शुक्रवार को", saturday: "शनिवार को",
    titleMedicines: "आपकी दवाइयां", titleStop: "ये दवाइयां बंद करें", titleTests: "जांच", titleAdvice: "सलाह", titleReview: "अगली बार कब आना है", review: "{n} को दोबारा दिखाएं", titleAllergy: "एलर्जी",
  },
  ta: {
    morning: "காலை", noon: "மதியம்", evening: "மாலை", night: "இரவு",
    tablet: "மாத்திரை", tablets: "மாத்திரைகள்", capsule: "கேப்சூல்", capsules: "கேப்சூல்கள்", ml: "ml", drop: "சொட்டு", drops: "சொட்டுகள்", puff: "பஃப்", puffs: "பஃப்", unit: "யூனிட்", units: "யூனிட்", sachet: "பாக்கெட்", sachets: "பாக்கெட்டுகள்", spoon: "ஸ்பூன்", spoons: "ஸ்பூன்",
    half: "அரை (½)", perDay: "ஒரு நாளைக்கு {n} முறை", onceDay: "ஒரு நாளைக்கு 1 முறை", every: "{n} மணி நேரத்துக்கு 1 முறை", weekly: "வாரத்துக்கு 1 முறை மட்டும். தினமும் வேண்டாம்", alternate: "1 நாள் விட்டு 1 நாள்", perWeek: "வாரத்துக்கு {n} முறை. தினமும் வேண்டாம்", everyDays: "{n} நாட்களுக்கு 1 முறை. தினமும் வேண்டாம்", everyWeeks: "{n} வாரங்களுக்கு 1 முறை. தினமும் வேண்டாம்", onceMonth: "மாதத்துக்கு 1 முறை மட்டும். தினமும் வேண்டாம்", perMonth: "மாதத்துக்கு {n} முறை. தினமும் வேண்டாம்", everyMonths: "{n} மாதங்களுக்கு 1 முறை. தினமும் வேண்டாம்", once: "1 முறை மட்டும், இப்போது", needed: "தேவைப்பட்டால் மட்டும்", most: "ஒரு நாளைக்கு அதிகபட்சம் {n} முறை",
    before: "சாப்பாட்டுக்கு முன்", after: "சாப்பிட்ட பிறகு", with: "சாப்பாட்டுடன்", empty: "வெறும் வயிற்றில்", days: "{n} நாட்கள்", day1: "1 நாள்", ongoing: "டாக்டர் நிறுத்தச் சொல்லும் வரை தொடரவும்",
    fever: "காய்ச்சல் இருந்தால்", headache: "தலைவலி இருந்தால்", pain: "வலி இருந்தால்", vomiting: "வாந்தி இருந்தால்", loose: "வயிற்றுப்போக்கு இருந்தால்", acidity: "நெஞ்செரிச்சல் இருந்தால்", cough: "இருமல் இருந்தால்", itching: "அரிப்பு இருந்தால்", breathless: "மூச்சு விட சிரமம் இருந்தால்", sleep: "தூக்கம் வராவிட்டால்", dizzy: "தலைசுற்றல் இருந்தால்",
    leftEye: "இடது கண்ணில்", rightEye: "வலது கண்ணில்", bothEyes: "இரண்டு கண்களிலும்", leftEar: "இடது காதில்", rightEar: "வலது காதில்", bothEars: "இரண்டு காதுகளிலும்", left: "இடது பக்கம்", right: "வலது பக்கம்", both: "இரண்டு பக்கமும்",
    eye: "கண்ணில் விடவும்", ear: "காதில் விடவும்", nose: "மூக்குக்கு", skin: "தோலில் தடவவும். சாப்பிட வேண்டாம்", inhale: "மூச்சில் உள்ளே இழுக்கவும்", injection: "ஊசி மூலம்", tongue: "நாக்கின் அடியில் வைக்கவும்", local: "வாயில் போட வேண்டாம்",
    then: "பிறகு", stopped: "இந்த மருந்தை இனி எடுக்க வேண்டாம்", changed: "முன்பு {a}, இப்போது {b}", askTiming: "எப்போது எடுக்க வேண்டும் என்று டாக்டரிடம் கேட்கவும்", checkFirst: "இந்த மருந்தை எடுக்கும் முன் டாக்டரிடம் கேட்கவும்", askAmount: "எவ்வளவு எடுக்க வேண்டும் என்று டாக்டரிடம் கேட்கவும்",
    sunday: "ஞாயிறு அன்று", monday: "திங்கள் அன்று", tuesday: "செவ்வாய் அன்று", wednesday: "புதன் அன்று", thursday: "வியாழன் அன்று", friday: "வெள்ளி அன்று", saturday: "சனி அன்று",
    titleMedicines: "உங்கள் மருந்துகள்", titleStop: "நிறுத்த வேண்டிய மருந்துகள்", titleTests: "பரிசோதனைகள்", titleAdvice: "ஆலோசனை", titleReview: "அடுத்த முறை எப்போது வர வேண்டும்", review: "{n} அன்று மீண்டும் வரவும்", titleAllergy: "ஒவ்வாமை",
  },
};
export const patientLabels = (lang: PatientLang) => PHRASES[lang];

const CONDITIONS: [string, string][] = [
  ["headache", "headache|sir dard|sar dard|sir me dard|सिर दर्द|सिरदर्द|thalai ?vali|தலைவலி"],
  ["fever", "fever|bukhar|bukhaar|बुखार|temperature|kaichal|kaaichal|காய்ச்சல்"],
  ["breathless", "breathless|breathlessness|breathing|wheez\\S*|saans|सांस|moochu|மூச்சு"],
  ["vomiting", "vomit\\S*|nausea|ulti|उल्टी|vaanthi|vandhi|வாந்தி"],
  ["loose", "loose|motion|motions|dast|दस्त|diarrh\\S*|bedhi|பேதி|வயிற்றுப்போக்கு"],
  ["acidity", "acidity|burning|jalan|जलन|gas|nenjerichal|நெஞ்செரிச்சல்"],
  ["cough", "cough|khansi|khaansi|खांसी|irumal|இருமல்"],
  ["itching", "itch\\S*|khujli|खुजली|arippu|அரிப்பு"],
  ["sleep", "sleep|neend|नींद|thookam|தூக்கம்"],
  ["dizzy", "dizz\\S*|giddiness|chakkar|चक्कर|thalai ?sutral|தலைசுற்றல்"],
  ["pain", "pain|dard|दर्द|vali|வலி"],
];

const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w)\}/g, (_, k: string) => String(v[k] ?? ""));
const digits = (n: number) => (Number.isInteger(n) ? String(n) : n % 1 === 0.5 ? `${Math.floor(n) || ""}½` : String(n));

function many(n: number, unit: Amount["unit"], t: Phrases): string {
  if (unit === "application") return "";
  if (n === 0.5 && (unit === "tablet" || unit === "capsule")) return `${t.half} ${t[unit]}`;
  const word = t[n > 1 && unit !== "ml" ? `${unit}s` : unit];
  return `${unit === "ml" ? n : digits(n)} ${word}`;
}

function when(timing: Timing, amount: Amount | null, unit: Amount["unit"] | null, t: Phrases): string[] {
  const each = amount ? many(amount.value, amount.unit, t) : "";
  switch (timing.kind) {
    case "daily": {
      const counted = unit === "tablet" || unit === "capsule" || unit === "unit";
      const slots = (["morning", "noon", "evening", "night"] as const).filter((s) => timing[s] > 0);
      return [slots.map((s) => [t[s], counted ? many(timing[s], unit, t) : each].filter(Boolean).join(" ")).join(", ")];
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
      return [[t.once, each].filter(Boolean).join(", ")];
    case "asNeeded":
      return [[t.needed, each].filter(Boolean).join(", "), ...(timing.maxPerDay ? [fill(t.most, { n: timing.maxPerDay })] : [])];
  }
}

const LOCAL: Record<string, string> = { eye: "eye", ear: "ear", nasal: "nose", cream: "skin", ointment: "skin", gel: "skin", skin: "skin", inhaler: "inhale", respule: "inhale", injection: "injection", local: "local" };

/** True while the doctor still has a question open on what the medicine is or how to take it. */
export const needsAsking = (line: MedicineLine): boolean => [line.name, line.strength, line.amount, line.timing, line.duration].some((f) => f.state === "check");

/**
 * How to take one medicine, without its name, which the page prints in English above it.
 * A gap is never guessed: with no timing it says to ask the doctor.
 * While anything is unsettled it gives no dose and no timing at all, only the instruction to check first.
 */
export function patientText(line: MedicineLine, lang: PatientLang): string {
  const t = PHRASES[lang];
  const stop = lang === "hi" ? "।" : ".";
  if (line.status === "cancelled" || line.status === "taking") return "";
  if (needsAsking(line)) return `${t.checkFirst}${stop}`;
  if (line.status === "stopped") return `${t.stopped}${stop}`;
  const form = (line.form.value ?? "").replace("~", "");
  const amount = line.amount.value;
  const unit = amount?.unit ?? (line.amount.text === "units" ? "unit" : form === "tablet" || form === "capsule" ? form : null);
  const out: string[] = [];
  if (line.status === "changed" && line.previously && line.strength.text) out.push(fill(t.changed, { a: line.previously, b: line.strength.text }));
  const timing = line.timing.value;
  const condition = line.condition.text ? CONDITIONS.find(([, words]) => find(plain(line.condition.text), words))?.[0] : undefined;
  if (condition) out.push(t[condition]);
  if (timing) out.push(...when(timing, amount, unit, t));
  else {
    if (amount) out.push(many(amount.value, amount.unit, t));
    out.push(t.askTiming);
  }
  if (!amount && (form === "syrup" || form === "drops")) out.push(t.askAmount);
  if (line.food.value) out.push(t[line.food.value]);
  const side = line.side.value;
  const where = LOCAL[form] ?? (line.route.value === "Under the tongue" ? "tongue" : undefined);
  if (side) {
    const part = where === "eye" ? "Eye" : where === "ear" ? "Ear" : "";
    out.push(part ? t[side === "both" ? `both${part}s` : `${side}${part}`] : t[side]);
  }
  if (where && !(side && (where === "eye" || where === "ear"))) out.push(t[where]);
  const length = (d: typeof line.duration.value) => (!d ? "" : "ongoing" in d ? t.ongoing : d.days === 1 ? t.day1 : fill(t.days, { n: d.days }));
  if (line.duration.value) out.push(length(line.duration.value));
  for (const s of line.steps ?? []) {
    const mg = /^([\d.]+ (?:mg|mcg))/.exec(s.text)?.[1];
    out.push([t.then, [mg, s.timing ? when(s.timing, s.amount, s.amount?.unit ?? unit, t).join(", ") : s.amount ? many(s.amount.value, s.amount.unit, t) : "", length(s.duration)].filter(Boolean).join(", ")].join(" "));
  }
  return out.filter(Boolean).map((x) => (x.endsWith(stop) ? x : `${x}${stop}`)).join(" ");
}

const MONTHS: Record<PatientLang, string[]> = {
  en: "January February March April May June July August September October November December".split(" "),
  hi: "जनवरी फरवरी मार्च अप्रैल मई जून जुलाई अगस्त सितंबर अक्टूबर नवंबर दिसंबर".split(" "),
  ta: "ஜனவரி பிப்ரவரி மார்ச் ஏப்ரல் மே ஜூன் ஜூலை ஆகஸ்ட் செப்டம்பர் அக்டோபர் நவம்பர் டிசம்பர்".split(" "),
};
export const PATIENT_MONTHS = MONTHS;
/** "Come back on 7 May 2026", in the patient's language. */
export function patientReview(isoDate: string, lang: PatientLang): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  return fill(PHRASES[lang].review, { n: `${d} ${MONTHS[lang][m - 1]} ${y}` });
}
