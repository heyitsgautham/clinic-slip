import type { Listener } from "@/domain/types";

// Fifty brands an Indian general physician writes often, for a doctor whose pad has not learned their own list yet.
// Picked by hand, in English, Hindi and Tamil letters. Only the English ones are sent. See bench/speech/RESULTS.md.
const COMMON: [latin: string, hindi: string, tamil: string][] = [
  ["Dolo", "डोलो", "டோலோ"],
  ["Crocin", "क्रोसिन", "க்ரோசின்"],
  ["Calpol", "कैलपोल", "கால்பால்"],
  ["Combiflam", "कॉम्बिफ्लाम", "காம்பிஃப்ளாம்"],
  ["Zerodol SP", "ज़ीरोडोल एसपी", "ஜீரோடால் எஸ்பி"],
  ["Meftal Spas", "मेफ्टाल स्पास", "மெஃப்டால் ஸ்பாஸ்"],
  ["Augmentin", "ऑगमेंटिन", "ஆக்மென்டின்"],
  ["Azithral", "एज़िथ्रल", "அசித்ரால்"],
  ["Azee", "एज़ी", "அஸீ"],
  ["Moxikind CV", "मॉक्सीकाइंड सीवी", "மாக்ஸிகைண்ட் சிவி"],
  ["Zifi", "ज़िफी", "ஜிஃபி"],
  ["Ciplox", "सिप्लॉक्स", "சிப்லாக்ஸ்"],
  ["Norflox TZ", "नॉरफ्लॉक्स टीज़ेड", "நார்ஃப்ளாக்ஸ் டிசெட்"],
  ["Pan", "पैन", "பான்"],
  ["Pan D", "पैन डी", "பான் டி"],
  ["Pantocid", "पैंटोसिड", "பான்டோசிட்"],
  // Told only about Omez, both listeners wrote Omez for Olmez. With each name goes the one it must not be taken for.
  ["Omez", "ओमेज़", "ஓமெஸ்"],
  ["Olmez", "ओल्मेज़", "ஓல்மெஸ்"],
  ["Rantac", "रैनटैक", "ரான்டாக்"],
  ["Ondem", "ऑनडेम", "ஆன்டெம்"],
  ["Cetzine", "सेटज़ीन", "செட்ஸின்"],
  ["Levocet", "लेवोसेट", "லெவோசெட்"],
  ["Montair LC", "मॉन्टेयर एलसी", "மாண்டேர் எல்சி"],
  ["Allegra", "एलेग्रा", "அலெக்ரா"],
  ["Sinarest", "सिनारेस्ट", "சினாரெஸ்ட்"],
  ["Ascoril", "एस्कोरिल", "அஸ்கோரில்"],
  ["Foracort", "फोराकोर्ट", "ஃபோராகார்ட்"],
  ["Asthalin", "अस्थालिन", "ஆஸ்தாலின்"],
  ["Telma", "टेल्मा", "டெல்மா"],
  ["Amlong", "एमलॉन्ग", "ஆம்லாங்"],
  ["Losar", "लोसार", "லோசார்"],
  ["Met XL", "मेट एक्सएल", "மெட் எக்ஸ்எல்"],
  ["Ecosprin", "इकोस्प्रिन", "எகோஸ்பிரின்"],
  ["Atorva", "एटोरवा", "அடோர்வா"],
  ["Rosuvas", "रोसुवास", "ரோசுவாஸ்"],
  ["Lasix", "लेसिक्स", "லேசிக்ஸ்"],
  ["Glycomet", "ग्लाइकोमेट", "க்ளைக்கோமெட்"],
  ["Glycomet GP", "ग्लाइकोमेट जीपी", "க்ளைக்கோமெட் ஜிபி"],
  ["Janumet", "जैनुमेट", "ஜானுமெட்"],
  ["Mixtard", "मिक्सटार्ड", "மிக்ஸ்டார்ட்"],
  ["Thyronorm", "थायरोनॉर्म", "தைரோநார்ம்"],
  ["Shelcal", "शेलकाल", "ஷெல்கால்"],
  ["Zincovit", "ज़िंकोविट", "ஜின்கோவிட்"],
  ["Neurobion", "न्यूरोबियॉन", "நியூரோபியான்"],
  ["Uprise D3", "अपराइज़ डी थ्री", "அப்ரைஸ் டி த்ரீ"],
  ["Folvite", "फोल्वाइट", "ஃபோல்வைட்"],
  ["Folitrax", "फोलिट्रैक्स", "ஃபாலிட்ராக்ஸ்"],
  ["Wysolone", "वायसोलोन", "வைசோலோன்"],
  ["Betnovate", "बेटनोवेट", "பெட்னோவேட்"],
  ["Electral", "इलेक्ट्रल", "எலக்ட்ரால்"],
];

/** The doctor's own names first, then common ones up to the 50 that Sarvam takes. In English letters, which test best. */
export const withCommon = (hints: string[]): string[] => {
  const known = new Set(hints.map((h) => h.toLowerCase()));
  return [...hints, ...COMMON.map(([name]) => name).filter((name) => !known.has(name.toLowerCase()))].slice(0, 50);
};

/** For the comparison in bench/speech: the common names alone, or with their Hindi or Tamil spelling too. */
export function commonHints(listener: Listener, both: boolean | "tamil"): string[] {
  const latin = COMMON.map(([name]) => name);
  if (!both) return latin;
  const other = COMMON.map(([, hindi, tamil]) => (both === "tamil" ? tamil : hindi));
  // Sarvam takes 50 terms in all, so there the second half of the list gives way to Hindi letters.
  return listener === "sarvam" ? [...latin.slice(0, 25), ...other.slice(0, 25)] : [...latin, ...other];
}
