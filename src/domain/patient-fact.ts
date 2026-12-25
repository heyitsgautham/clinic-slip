// Advice, tests and referrals on the patient's half.
// Nothing here is translated by a model. The patient gets the doctor's own words when they were in the patient's language,
// a checked phrase when the advice is one of the common ones, and the English line in every other case.

import type { Evidence, FactLine, PatientLang, Segment } from "./types";
import { find, plain, tokens } from "./text";

/** The whole line must match, so "Avoid cold drinks and rice" is not cut down to "Avoid cold drinks". {n} is a number from the line. */
export const ADVICE: { id: string; en: string; match: string; hi: string; ta: string }[] = [
  { id: "fluids", en: "Drink plenty of water and fluids", match: "(?:drink |take |have )?(?:plenty of|lots of|more|adequate|enough|extra) (?:water|fluids?|liquids?|oral fluids|water and fluids|fluids and water)(?: orally)?|drink (?:water|fluids) (?:well|often|frequently)|(?:increase|good) (?:fluid|water) intake|stay hydrated|keep hydrated|plenty (?:fluids|water)", hi: "पानी और तरल चीज़ें ज़्यादा पिएं", ta: "தண்ணீர், நீர் ஆகாரம் அதிகம் குடிக்கவும்" },
  { id: "warmplenty", en: "Drink plenty of warm water", match: "(?:drink |take |have )?(?:plenty of|lots of|more|enough) (?:warm|lukewarm|hot) water", hi: "खूब गुनगुना पानी पिएं", ta: "வெதுவெதுப்பான தண்ணீர் நிறைய குடிக்கவும்" },
  { id: "warmwater", en: "Drink warm water", match: "(?:drink |take |have )?(?:only )?(?:warm|lukewarm|hot) water(?: only| to drink)?", hi: "गुनगुना पानी पिएं", ta: "வெதுவெதுப்பான தண்ணீர் குடிக்கவும்" },
  { id: "warmfluids", en: "Drink warm fluids", match: "(?:drink |take |have )?(?:plenty of |lots of |more )?(?:warm|hot) (?:fluids?|liquids?|drinks?)", hi: "गरम तरल चीज़ें पिएं", ta: "சூடான பானங்கள் குடிக்கவும்" },
  { id: "rest", en: "Rest", match: "(?:take |complete |adequate |good |proper |bed |enough |get )?rest(?: at home| well)?|take (?:complete|adequate|good|proper|bed|enough) rest", hi: "आराम करें", ta: "ஓய்வு எடுக்கவும்" },
  { id: "outside", en: "Avoid outside food", match: "(?:avoid|no|do not eat|don't eat|do not have|stop) (?:eating )?(?:outside|street|hotel|junk) food", hi: "बाहर का खाना न खाएं", ta: "வெளி உணவு சாப்பிட வேண்டாம்" },
  { id: "alcohol", en: "No alcohol", match: "(?:avoid|no|do not (?:drink|take)|don't (?:drink|take)|stop) alcohol(?: during (?:the )?(?:treatment|course|this)| with this medicine| while on (?:the |this )?medicine)?", hi: "शराब न पिएं", ta: "மது அருந்த வேண்டாம்" },
  { id: "smoking", en: "No smoking", match: "(?:avoid|no|stop|quit|do not|don't) (?:smoking|smoke)", hi: "बीड़ी-सिगरेट न पिएं", ta: "புகை பிடிக்க வேண்டாம்" },
  { id: "course", en: "Finish the full course", match: "(?:finish|complete|take) (?:the )?(?:full |whole |entire )?(?:course|antibiotic course|course of (?:antibiotics?|medicines?|tablets))(?: of (?:antibiotics?|medicines?|tablets))?", hi: "दवा का पूरा कोर्स करें, बीच में न छोड़ें", ta: "மருந்தை முழு நாட்களும் எடுக்கவும், நடுவில் நிறுத்த வேண்டாம்" },
  { id: "worse", en: "Come back sooner if it gets worse", match: "(?:come back|return|come|show|review|report|visit)(?: back)?(?: sooner| earlier| immediately| at once| early)? if (?:it |symptoms |condition |things |the pain |pain )?(?:gets |get |becomes |is |are )?(?:worse|worsens?|worsening|increases?)", hi: "तकलीफ़ बढ़े तो जल्दी दिखाएं", ta: "தொந்தரவு அதிகமானால் உடனே வரவும்" },
  { id: "light", en: "Eat light food", match: "(?:eat |have |take )?(?:light|soft|bland) (?:food|diet|meals?)(?: only)?", hi: "हल्का खाना खाएं", ta: "எளிதில் செரிக்கும் உணவு சாப்பிடவும்" },
  { id: "spicyoily", en: "Avoid oily and spicy food", match: "(?:avoid|no|less) (?:oily|fried|fatty) (?:and |, )?spicy food|(?:avoid|no|less) spicy (?:and |, )?(?:oily|fried|fatty) food", hi: "तला हुआ और मसालेदार खाना न खाएं", ta: "எண்ணெயில் பொரித்த, காரமான உணவு சாப்பிட வேண்டாம்" },
  { id: "spicy", en: "Avoid spicy food", match: "(?:avoid|no|do not eat|don't eat) spicy (?:food|foods)", hi: "मसालेदार खाना न खाएं", ta: "காரமான உணவு சாப்பிட வேண்டாம்" },
  { id: "oily", en: "Avoid oily food", match: "(?:avoid|no|do not eat|don't eat) (?:oily|fried|fatty) (?:food|foods)", hi: "तला हुआ खाना न खाएं", ta: "எண்ணெயில் பொரித்த உணவு சாப்பிட வேண்டாம்" },
  { id: "cold", en: "Avoid cold food and drinks", match: "(?:avoid|no|do not (?:take|have|drink|eat)|don't (?:take|have|drink|eat)) cold (?:food|drinks?|things|water|items|food and drinks|food or drinks|drinks and food)", hi: "ठंडी चीज़ें न खाएं, न पिएं", ta: "குளிர்ந்த உணவும் பானமும் வேண்டாம்" },
  { id: "saltgargle", en: "Gargle with warm salt water", match: "(?:warm )?(?:saline|salt water|salt) (?:water )?gargles?|gargles? with (?:warm )?(?:saline|salt water|salty water)|warm saline gargles?|(?:do )?warm salt water gargles?", hi: "गुनगुने नमक के पानी से गरारे करें", ta: "வெதுவெதுப்பான உப்பு நீரில் தொண்டை கொப்பளிக்கவும்" },
  { id: "gargle", en: "Gargle with warm water", match: "(?:do )?(?:warm|lukewarm|hot) water gargles?|gargles? with (?:warm|lukewarm|hot) water", hi: "गुनगुने पानी से गरारे करें", ta: "வெதுவெதுப்பான நீரில் தொண்டை கொப்பளிக்கவும்" },
  { id: "steam2", en: "Steam inhalation twice a day", match: "(?:take |do |inhale )?steam(?: inhalation)? (?:twice|2 times) (?:a day|daily)", hi: "दिन में 2 बार भाप लें", ta: "தினமும் 2 முறை ஆவி பிடிக்கவும்" },
  { id: "steam3", en: "Steam inhalation 3 times a day", match: "(?:take |do |inhale )?steam(?: inhalation)? (?:thrice|3 times) (?:a day|daily)", hi: "दिन में 3 बार भाप लें", ta: "தினமும் 3 முறை ஆவி பிடிக்கவும்" },
  { id: "steam", en: "Steam inhalation", match: "(?:take |do |inhale )?steam(?: inhalation)?(?: at (?:home|night))?", hi: "भाप लें", ta: "ஆவி பிடிக்கவும்" },
  { id: "salt", en: "Eat less salt", match: "(?:eat |take |use )?(?:less|low|reduced?) salt(?: in food| diet| intake)?|reduce salt(?: intake| in food)?|(?:follow )?(?:a )?low salt diet|salt restriction|cut down (?:on )?salt", hi: "नमक कम खाएं", ta: "உப்பைக் குறைக்கவும்" },
  { id: "sugar", en: "Eat fewer sweets", match: "(?:eat )?(?:less|fewer|reduce|cut down on) (?:sugar|sweets)(?: intake)?", hi: "मीठा कम खाएं", ta: "இனிப்பைக் குறைக்கவும்" },
  { id: "walkfor", en: "Walk {n} minutes every day", match: "(?:walk|walking|brisk walk)(?: for)? (\\d+) (?:min|mins|minutes)(?: daily| every day| a day| each day)|(\\d+) (?:min|mins|minutes)(?: brisk)? (?:walk|walking)(?: daily| every day| a day)", hi: "रोज़ {n} मिनट पैदल चलें", ta: "தினமும் {n} நிமிடம் நடக்கவும்" },
  { id: "walk", en: "Walk every day", match: "(?:regular|daily|morning) walks?|walk (?:daily|regularly|every day)|regular walking", hi: "रोज़ पैदल चलें", ta: "தினமும் நடக்கவும்" },
  { id: "hands", en: "Wash your hands often", match: "wash (?:your )?hands(?: often| frequently| regularly| well| with soap)*", hi: "हाथ बार-बार धोएं", ta: "கைகளை அடிக்கடி கழுவவும்" },
  { id: "eyes", en: "Do not touch or rub the eyes", match: "(?:do not|don't|avoid) (?:touch|touching|rub|rubbing)(?: or (?:rub|rubbing|touch|touching))? (?:the |your )?eyes?", hi: "आंखों को न छुएं, न मलें", ta: "கண்களைத் தொடவோ தேய்க்கவோ வேண்டாம்" },
  { id: "eardry", en: "Keep the ear dry", match: "keep (?:the |your )?ears? dry|(?:avoid|no) water in (?:the )?ears?", hi: "कान में पानी न जाने दें", ta: "காதில் தண்ணீர் படாமல் பார்த்துக்கொள்ளவும்" },
  { id: "wounddry", en: "Keep the wound clean and dry", match: "keep (?:the )?wound (?:clean and dry|dry and clean|clean|dry)", hi: "घाव साफ़ और सूखा रखें", ta: "காயத்தைச் சுத்தமாகவும் ஈரம் இல்லாமலும் வைக்கவும்" },
  { id: "hot", en: "Hot fomentation", match: "(?:apply |do )?(?:hot|warm) (?:fomentation|compress|pack|water bag)", hi: "गरम सिकाई करें", ta: "சூடான ஒத்தடம் கொடுக்கவும்" },
  { id: "ice", en: "Ice pack", match: "(?:apply |do )?(?:ice|cold) (?:pack|packs|compress|fomentation)|apply ice", hi: "बर्फ़ की सिकाई करें", ta: "ஐஸ் ஒத்தடம் கொடுக்கவும்" },
  { id: "sleep", en: "Sleep early", match: "sleep early(?: at night)?", hi: "रात को जल्दी सोएं", ta: "இரவில் சீக்கிரம் தூங்கவும்" },
  { id: "lift", en: "Do not lift heavy weights", match: "(?:avoid|no|do not|don't) (?:lifting |lift )?(?:heavy (?:weights?|objects?|things|lifting|loads?))", hi: "भारी सामान न उठाएं", ta: "கனமான பொருட்களைத் தூக்க வேண்டாம்" },
  { id: "empty", en: "Do not take the medicine on an empty stomach", match: "(?:do not|don't|never) take (?:it |this |the medicines? |medicines? )?on (?:an )?empty stomach", hi: "दवा खाली पेट न लें", ta: "மருந்தை வெறும் வயிற்றில் எடுக்க வேண்டாம்" },
  { id: "stop", en: "Do not stop the medicines on your own", match: "(?:do not|don't|never) stop (?:the |your |any |taking )*(?:medicines?|tablets|treatment|medication)(?: on (?:your|their) own| suddenly| without asking(?: the doctor)?)?", hi: "अपने आप दवा बंद न करें", ta: "நீங்களாக மருந்தை நிறுத்த வேண்டாம்" },
  { id: "ors", en: "ORS after every loose motion", match: "(?:take |drink |give )?ors (?:sips )?after (?:each|every) (?:loose )?(?:motions?|stools?)", hi: "हर दस्त के बाद ORS पिएं", ta: "ஒவ்வொரு பேதிக்குப் பிறகும் ORS குடிக்கவும்" },
  { id: "boiled", en: "Drink boiled water", match: "(?:drink |use )?(?:only )?boiled(?: and cooled)? water(?: only)?", hi: "उबला हुआ पानी पिएं", ta: "காய்ச்சி ஆறிய தண்ணீர் குடிக்கவும்" },
  { id: "rinse", en: "Rinse the mouth after the inhaler", match: "(?:rinse|wash) (?:the |your )?mouth after (?:the |each |every )?(?:inhaler|puffs?|use|inhaler use|inhalation)|gargle after (?:the |each |every )?(?:inhaler|puffs?|use|inhaler use|inhalation)", hi: "पफ लेने के बाद कुल्ला करें", ta: "பஃப் எடுத்த பிறகு வாய் கொப்பளிக்கவும்" },
];

const AFTER: Record<Exclude<PatientLang, "en">, Record<string, string>> = {
  hi: { day: "{a}, {n} दिन बाद", week: "{a}, {n} हफ्ते बाद", month: "{a}, {n} महीने बाद" },
  ta: { day: "{a}, {n} நாள் கழித்து", week: "{a}, {n} வாரம் கழித்து", month: "{a}, {n} மாதம் கழித்து" },
};
export const TEST_LATER = AFTER;

const HINDI =
  "ka|ki|ke|ko|se|me|mein|hai|hain|nahi|nahin|mat|na|karo|karna|kariye|karein|karwana|karwao|kara|lena|leni|lo|lijiye|khana|khaiye|khao|khaana|peena|piyo|pijiye|pite|raho|rahiye|paani|pani|garam|gungune|thanda|thandi|namak|meetha|mirch|tala|roz|roj|din|hafte|mahine|baad|pehle|agar|to|toh|tez|turant|aana|aaiye|dikhana|aaram|kam|zyada|bahar|haath|hath|saaf|subah|raat|shaam|aur|bhi|hi|wala|wali|khali|khaali|pet|sharab|daru|bidi|tab|jab|ho|bukhar|dard|chai|doodh|dhyan|rakhna|rakho|sona|jaldi|bilkul|dijiye|dena|chalna|chalo|dhona|dho";
const TAMIL = "kudinga|kudikkanum|saapidunga|saapidanum|saapida|vendam|venda|koodadhu|thanni|thanneer|uppu|kaaram|kaaramaa|nalla|edunga|edukkanum|pannunga|pannanum|vaanga|varanum|illa|irunga|nadanga|thoongunga|kazhichu|appuram|apram|naal|vaaram|dhinamum|thinamum|kaalaila|raathiri|vellila|saapadu|podunga|kammi|adhigam|konjam";

/** True when the words are in the patient's language, in either script. One borrowed word in an English sentence is not enough. */
function spokenIn(words: string, lang: PatientLang): boolean {
  const letters = words.match(/\p{L}/gu)?.length ?? 0;
  const own = words.match(lang === "hi" ? /[\u0900-\u097F]/g : /[\u0B80-\u0BFF]/g)?.length ?? 0;
  if (letters && own / letters > 0.4) return true;
  const all = tokens(words).filter((t) => t.n === undefined && /\p{L}/u.test(t.c));
  const known = all.filter((t) => find(` ${t.c} `, lang === "hi" ? HINDI : TAMIL)).length;
  return known >= 2 && known / all.length >= 0.4;
}

/** The checked phrase for one piece of advice, or null when no phrase says all of it. */
export function advicePhrase(text: string, lang: PatientLang): string | null {
  const s = plain(text.replace(/[.।]+\s*$/, ""));
  for (const a of ADVICE) {
    const hit = find(s, `(?<=^ )(?:${a.match})(?= $)`);
    if (hit) return (lang === "en" ? a.en : a[lang]).replace("{n}", hit.slice(1).find(Boolean) ?? "");
  }
  return null;
}

/**
 * One line of advice, a test or a referral, in the patient's language.
 * `segments` are the words of the visit. A line the doctor typed by hand has no words behind it.
 */
export function patientFact(line: FactLine, lang: PatientLang, segments: Segment[]): string {
  if (lang === "en") return line.text;
  const words = line.state === "doctor" ? "" : line.evidence.map((e: Evidence) => segments.find((s) => s.id === e.segmentId)?.text.slice(e.start, e.end).trim() ?? "").filter(Boolean).join(". ");
  if (words && words.length <= 160 && spokenIn(words, lang)) return words.replace(/^[\p{L} ]{2,14}:\s*/u, "");
  const whole = advicePhrase(line.text, lang);
  if (whole) return whole;
  // "Rest. Drink more water" is two pieces of advice. Every piece needs its phrase, or the line stays in English.
  const parts = line.text.split(/[.;]\s+|,\s+(?=[A-Za-z])|\s+and\s+(?=(?:rest|drink|avoid|no|take|eat|walk|gargle|wash|sleep|steam)\b)/i).filter((x) => x.trim());
  const each = parts.map((x) => advicePhrase(x, lang));
  if (parts.length > 1 && each.every(Boolean)) return each.join(lang === "hi" ? "। " : ". ");
  const later = /^(.+?)\s+(?:after|in)\s+(\d+)\s+(day|week|month)s?$/i.exec(line.text.trim());
  if (later) return AFTER[lang][later[3].toLowerCase()].replace("{a}", later[1]).replace("{n}", later[2]);
  return line.text;
}
