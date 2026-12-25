// The complaints, conditions, tests and signs doctors and patients name most, in English, Hindi and Tamil.
// Used only to notice that something was said and is nowhere on the pad, or that its "no" was lost.
// It never writes a finding or a diagnosis.

import { find, plain } from "./text";

type Kind = "condition" | "symptom" | "test" | "sign";
export type Concept = { id: string; kind: Kind; words: string };

const group = (kind: Kind, rows: Record<string, string>): Concept[] => Object.entries(rows).map(([id, words]) => ({ id, kind, words }));

export const CONCEPTS: Concept[] = [
  ...group("condition", {
    pregnancy: "pregnant|pregnancy|garbhvati|garbhavati|गर्भवती|प्रेगनेंट|प्रेग्नेंट|pet se hai|mahine ka pet|mahine ki pregnant|garbh se|karpam|karppam|karppini|கர்ப்பம்|கர்ப்பமா|கர்ப்பிணி|conceived",
    breastfeeding: "breastfeeding|breast feeding|breast feed|doodh pilati|doodh pila rahi|दूध पिलाती|दूध पिला रही|thaai paal|தாய்ப்பால்",
    kidney: "kidney|kidneys|kidni|gurda|gurde|किडनी|गुर्दा|गुर्दे|சிறுநீரகம்|dialysis",
    liver: "liver|jaundice|peeliya|piliya|hepatitis|लिवर|पीलिया|manjal kaamaalai|மஞ்சள் காமாலை",
    heart: "heart attack|heart problem|heart disease|stent|bypass|angioplasty|pacemaker|हार्ट अटैक|स्टेंट|மாரடைப்பு",
    asthma: "asthma|asthmatic|dama|अस्थमा|दमा|ஆஸ்துமா",
    ulcer: "ulcer|ulcers|अल्सर|அல்சர்",
    fits: "epilepsy|epileptic|mirgi|seizure|seizures|fits|मिर्गी|வலிப்பு",
    stroke: "stroke|lakwa|paralysis|लकवा|பக்கவாதம்",
    diabetes: "diabetes|diabetic|sugar ki bimari|sugar hai|sugar ka patient|डायबिटीज|मधुमेह|sugar patient|சர்க்கரை நோய்",
    pressure: "hypertension|high bp|bp ki bimari|bp hai|high blood pressure|हाई बीपी|ரத்த அழுத்தம்",
    thyroid: "thyroid|थायराइड|थायरॉयड|தைராய்டு|hypothyroid|hypothyroidism",
  }),
  ...group("symptom", {
    fever: "fever|bukhar|bukhaar|tez bukhar|बुखार|फीवर|kaichal|kaaichal|juram|காய்ச்சல்|febrile",
    cough: "cough|coughing|khansi|khaansi|khasi|खांसी|खाँसी|irumal|இருமல்",
    vomiting: "vomit|vomits|vomiting|vomited|ulti|ultiyan|ultee|उल्टी|उल्टियां|vaanthi|வாந்தி|nausea|jee machlana|ji machlana",
    loose: "loose motion|loose motions|loose stool|loose stools|diarrhoea|diarrhea|dast|दस्त|लूज मोशन|bedhi|பேதி",
    breathless: "breathless|breathlessness|shortness of breath|saans phool|saans phoolti|saans phulti|saans lene mein|सांस फूल|सांस फूलती|moochu thinaral|மூச்சு",
    dizzy: "dizzy|dizziness|giddiness|chakkar|चक्कर|thalai suthudhu|தலை சுத்து",
    itching: "itch|itching|itchy|khujli|खुजली|arippu|அரிப்பு",
    headache: "headache|headaches|sar dard|sir dard|sar mein dard|sir mein dard|सर दर्द|सिर दर्द|सर में दर्द|सिर में दर्द|thalai vali|தலைவலி|தலை வலி",
    chest: "chest pain|chhaati mein dard|chhati mein dard|seene mein dard|छाती में दर्द|सीने में दर्द|nenju vali|நெஞ்சு வலி",
    stomach: "stomach pain|stomach ache|abdominal pain|abdomen pain|pet dard|pet mein dard|पेट दर्द|पेट में दर्द|vayiru vali|vayithu vali|வயிற்று வலி",
    throat: "sore throat|throat pain|gala kharab|gale mein dard|gale mein (?:kharash|kharaash|kharish)|गला खराब|गले में दर्द|thondai vali|தொண்டை வலி",
    swelling: "swelling|swollen|sujan|soojan|सूजन|veekkam|வீக்கம்",
    weak: "weakness|kamzori|kamjori|कमजोरी|thakaan|thakan|थकान|tiredness|fatigue|sorvu|சோர்வு",
    acidity: "acidity|heartburn|acid reflux|seene mein jalan|एसिडिटी|जलन",
    constipation: "constipation|kabz|qabz|कब्ज|malachikkal|மலச்சிக்கல்",
    burn: "burning|jalan|जलन|erichal|எரிச்சல்",
    sleep: "neend nahi|nind nahi|sleepless|sleeplessness|insomnia|not sleeping|can't sleep|नींद नहीं|thookam illa|தூக்கம் இல்ல",
    nose: "runny nose|blocked nose|naak bah|naak band|naak beh|नाक बह|नाक बंद|sardi|zukam|jukam|jukham|सर्दी|जुकाम|mookku ozhugudhu|சளி|sali",
    body: "body ache|bodyache|body pain|badan dard|badan toot|बदन दर्द|बदन टूट|udambu vali|உடம்பு வலி",
    skin: "pimple|pimples|acne|muhase|मुंहासे|ringworm|daad|दाद",
    numb: "numb|numbness|tingling|sunn|jhanjhanahat|सुन्न|झुनझुनी|marathu|மரத்து",
    wound: "wound|ghaav|ghav|chhala|blister|pus|घाव|छाला|मवाद|punn|புண்",
    joint: "knee pain|back pain|neck pain|shoulder pain|joint pain|leg pain|ghutne mein dard|ghutno mein dard|kamar dard|kamar mein dard|gardan mein dard|kandhe mein dard|pair mein dard|घुटने में दर्द|घुटनों में दर्द|कमर दर्द|कमर में दर्द|muttu vali|mootu vali|idhuppu vali|முட்டு வலி|மூட்டு வலி|இடுப்பு வலி",
    periods: "period pain|painful periods|irregular periods|periods mein dard|heavy bleeding|पीरियड्स में दर्द",
    urine: "burning urine|burning urination|peshab mein jalan|पेशाब में जलन",
  }),
  ...group("test", {
    cbc: "cbc|complete blood count|hemogram|सीबीसी|சிபிசி", hba1c: "hba1c|hb a1c|एचबीए1सी", lipid: "lipid|lipid profile|cholesterol test|लिपिड", tsh: "tsh|टीएसएच|டிஎஸ்எச்|டிஎஸ்ஹெச்|thyroid test|thyroid profile|t3 t4",
    ecg: "ecg|ekg|ईसीजी|இசிஜி", xray: "x - ray|xray|x ray|एक्स रे|एक्सरे|எக்ஸ்ரே", scan: "ultrasound|usg|sonography|अल्ट्रासाउंड|सोनोग्राफी|mri|ct scan|echo|doppler|endoscopy|ஸ்கேன்",
    chestxray: "cxr|chest x - ray|chest xray", haemoglobin: "hb|haemoglobin|hemoglobin|हीमोग्लोबिन", eyecheck: "eye check|eye test|aankh check|aankhon ki jaanch", sugarchart: "sugar chart|sugar diary|sugar reading", salts: "potassium|sodium|electrolytes|uric acid|calcium test", vitamins: "vitamin d level|vitamin d test|b12 level|ferritin|iron studies", other: "biopsy|mantoux|sputum|pft|spirometry|tmt|stress test|eeg|dexa|pap smear|stool test|stool routine",
    kidneytest: "kft|rft|creatinine|kidney function|renal function|क्रिएटिनिन", livertest: "lft|liver function|sgpt|sgot", urinetest: "urine test|urine routine|urine culture|peshab ki jaanch|यूरिन टेस्ट|यूरिन",
    bloodtest: "blood test|blood tests|khoon ki jaanch|blood culture|खून की जांच|ரத்த பரிசோதனை|ratha parisodhanai", infection: "ns1|dengue|malaria|widal|typhoid|crp|esr|डेंगू|मलेरिया|டெங்கு|மலேரியா", psa: "psa",
    sugartest: "fasting sugar|sugar test|pp sugar|ppbs|fbs|rbs|शुगर टेस्ट",
  }),
  ...group("sign", {
    bp: "bp \\d+|blood pressure \\d+|बीपी \\d+", pulse: "pulse \\d+|heart rate \\d+|पल्स \\d+", oxygen: "spo2 \\d+|spo 2 \\d+|saturation \\d+|oxygen \\d+", temperature: "temperature \\d+|temp \\d+|temperature is \\d+",
    wheeze: "wheeze|wheezing|crepts|crepitations|rhonchi", chestclear: "chest clear|chest is clear|lungs clear|lungs are clear", tender: "tender|tenderness|guarding",
  }),
];

const NEG = "nahi|nahin|nahee|na|no|not|none|नहीं|नही|न|illa|illai|ille|இல்ல|இல்லை|never|absent|denies|without|clear";
/** Where the words name something in the list. */
export const conceptsIn = (text: string): { concept: Concept; at: RegExpExecArray }[] => {
  const words = plain(text);
  return CONCEPTS.flatMap((concept) => {
    const at = find(words, concept.words);
    return at ? [{ concept, at }] : [];
  });
};

const PREGNANT = CONCEPTS.find((c) => c.id === "pregnancy")!.words;
const FEEDING = CONCEPTS.find((c) => c.id === "breastfeeding")!.words;
/** Somebody else's pregnancy, a question, an "if" or a "no" is not this patient's. */
const NOT_HERS = `${NEG}|agar|if|kya|koi|planning|plan|अगर|क्या|avoid in|not in|meri (?:biwi|beti|bahu|behen|bahan|bhabhi)|my (?:wife|daughter|sister)|padosan`;
function stated(text: string, words: string): { start: number; end: number; plain: string } | null {
  let from = 0;
  for (const s of text.split(/(?<=[.?!।\n])(?=\s)|\n/)) {
    const start = text.indexOf(s, from);
    from = start + s.length;
    const p = plain(s);
    if (/[?？]\s*$/.test(s) || !find(p, words) || find(p, NOT_HERS)) continue;
    const lead = s.length - s.trimStart().length;
    return { start: start + lead, end: start + s.trimEnd().length, plain: p };
  }
  return null;
}
export const saysPregnant = (text: string) => stated(text, PREGNANT) !== null;
const MONTH = "months?|mahine|mahina|month's|महीने|महीना|maasam|masam|maasa|மாசம்|மாதம்";
const WEEKS = "weeks?|hafte|हफ्ते|vaaram|வாரம்";
/** "Pregnant, 5 months", with where it was said. */
export function pregnancyIn(text: string): { start: number; end: number; text: string } | null {
  const at = stated(text, PREGNANT);
  if (!at) return null;
  // The number must stand beside the word, so "5 months pregnant, fever for 2 days" gives 5 months.
  const near = (unit: string) => find(at.plain, `(\\d+) (?:${unit}) (?:[^ ]+ ){0,2}(?:${PREGNANT})`) ?? find(at.plain, `(?:${PREGNANT}) (?:[^ ]+ ){0,2}(\\d+) (?:${unit})`);
  const pet = find(at.plain, `(\\d+) (?:mahine|महीने) (?:ka|ki|का|की) (?:pet|pregnant|pregnancy|पेट)`);
  const months = pet ?? near(MONTH);
  const weeks = months ? null : near(WEEKS);
  const n = Number(months?.[1] ?? weeks?.[1] ?? 0);
  return { start: at.start, end: at.end, text: `Pregnant${months && n <= 10 ? `, ${n} ${n === 1 ? "month" : "months"}` : weeks && n <= 43 ? `, ${n} weeks` : ""}` };
}
export function breastfeedingIn(text: string): { start: number; end: number; text: string } | null {
  const at = stated(text, FEEDING);
  return at && { start: at.start, end: at.end, text: "Breastfeeding" };
}

const SOMEONE = "papa|pitaji|father|dad|mother|maa|mummy|mom|bhai|brother|sister|behen|bahan|wife|husband|pati|patni|dada|dadi|nana|nani|uncle|aunty|पापा|पिताजी|मां|माँ|मम्मी|भाई|बहन|पति|पत्नी|appa|amma|அப்பா|அம்மா";
const BEFORE_NOW = "tha|thi|the|was|were|pehle|earlier|before|last|lost|gained|kam ho|kam hua|kam hui|ghat gaya|ghata|badh gaya|badha|था|थी|थे|पहले";
const YEAR = "saal|sal|साल|वर्ष";
const YEARS = "years?|yrs?|y|yo|y o";
/** "Main 45 saal ka hoon", and never "sugar 10 saal ki hai". */
const WHO = "main|mai|mein|bachcha|bachchi|baccha|bacchi|beta|beti|ladka|ladki|yeh|ye|woh|wo|patient|he|she|मैं|बच्चा|बच्ची|बेटा|बेटी|यह|ये|वह|वो";
const LITTLE = "baby|child|infant|newborn|kid|boy|girl|bachcha|bachchi|baccha|bacchi|beta|beti|बच्चा|बच्ची|kuzhandhai|குழந்தை";
const AGE = [
  `(\\d+) (?:-)? ?(?:year|years|yr|yrs) (?:-)? ?old`, `(?:age|aged|umar|umr|उम्र|vayasu|வயது) (?:is |hai |है |: )?(\\d+)(?! (?:months?|weeks?|days?|mahine))`,
  `(?:(?<=^ )|(?:${WHO}) )(\\d+) (?:${YEAR}) (?:ka|ki|ke|का|की|के) (?:hai|hain|hoon|hun|hu|है|हैं|हूं|हूँ|bachcha|bachchi|baccha|bacchi|बच्चा|बच्ची)`, `(\\d+) (?:vayasu|வயது|வயசு)`,
  `(?:${LITTLE}) (?:(?!for |since |after |every |in |from |has |se )[^ ]+ ){0,3}?(\\d+) (?:${YEARS}|${YEAR})`, `(?:${LITTLE}) hai (\\d+) (?:${YEAR})`,
];
const MONTHS_OLD = [`(\\d+) (?:-)? ?(?:month|months) (?:-)? ?old`, `(\\d+) (?:mahine|महीने) (?:ka|ki|का|की) (?:bachcha|bachchi|baccha|bacchi|baby|बच्चा|बच्ची)`, `(?:${LITTLE}) (?:(?!for |since |after |every |in |from |has |se )[^ ]+ ){0,3}?(\\d+) (?:months?|mahine|महीने)`, `age (?:is |: )?(\\d+) months?`];
const WEEKS_OLD = [`(\\d+) (?:-)? ?(?:week|weeks) (?:-)? ?old`, `(?:${LITTLE}) (?:(?!for |since |after |every |in |from |has |se )[^ ]+ ){0,2}?(\\d+) weeks?`];
const HEAVY = "weight|weighs|wt|wajan|vajan|wazan|vazan|वजन|वज़न|edai|எடை";
const KILO = "(\\d+(?:\\.\\d+)?) ?(?:kg|kgs|kilo|kilos|kilogram|kilograms|किलो|கிலோ)";
const POUND = "(\\d+(?:\\.\\d+)?) ?(?:lb|lbs|pound|pounds)";
const CLAUSE = /[,;]|\b(?:but|and|now|lekin|aur|ab|then)\b|अब|और|लेकिन/i;
const NOT_TODAY =
  "birth|born|janam|janm|paida|जन्म|पैदा|pirandha|pirakkum|பிறந்த|had|previous|previously|lose|loses|losing|loss|gain|gains|gaining|(?:gone|goes|go|going|went|came|come) (?:up|down)|(?:up|down) by|increase|increased|increases|decrease|decreased|reduce|reduced|badh|badhe|badhta|badha|बढ़ा|बढ़े|kam kar|kam karo|kam karna|कम|" +
  "lift|lifts|lifting|carry|carrying|pick up|uthana|uthao|uthaye|uthaiye|uthani|उठाना|उठाएं|heavier|heavy|bag|load|more than|less than|not more|over|under|above|below|se zyada|se jyada|se kam|se upar|से ज्यादा|से कम|target|goal|ideal|should be|hona chahiye|(?:per|/) (?:\\d+ )?(?:kg|kgs|kilo|kilos)|(?:kg|kgs|kilo|kilos) (?:per|/)|(?:in|within) (?:a |1 |\\d+ )?(?:days?|weeks?|months?)|(?:hafte|hafta|mahine|din) (?:mein|me)|हफ्ते में|महीने में";
/** The words around a weight. Typed without a full stop, a whole visit is one clause, and "250 per 5 syrup" says nothing about the child's 18 kilos. */
function besideWeight(p: string): string {
  const at = find(p, KILO) ?? find(p, POUND) ?? find(p, `(?:${HEAVY}) (?:[^ ]+ ){0,2}(\\d+(?:\\.\\d+)?)`);
  if (!at) return p;
  return ` ${[...p.slice(0, at.index).trim().split(" ").slice(-6), at[0].trim(), ...p.slice(at.index + at[0].length).trim().split(" ").slice(0, 5)].join(" ")} `;
}
/** When a weight in the words was taken. "last" is one from the visit before, which the doctor is asked about. "no" is never the patient's weight today. */
export function whenWeighed(text: string, kg: number): "now" | "last" | "no" | null {
  let best: "last" | "no" | null = null;
  for (const c of text.split(/(?<=[.?!।\n])(?=\s)|\n/).flatMap((s) => s.split(CLAUSE))) {
    const p = plain(c);
    const n = Number(find(p, KILO)?.[1] ?? find(p, `(?:${HEAVY}) (?:[^ ]+ ){0,2}(\\d+(?:\\.\\d+)?)`)?.[1] ?? NaN);
    const lb = Number(find(p, POUND)?.[1] ?? NaN) / 2.2046;
    if (!(Math.abs(n - kg) < 0.5) && !(Math.abs(lb - kg) < 0.5)) continue;
    const near = besideWeight(p);
    // "Weight 71 kg today, it was 74 last visit": today settles it.
    if (find(near, "today|aaj|abhi|now|आज|अभी|innaikku|இன்னைக்கு") && !find(near, "birth|born|paida|जन्म|पैदा")) return "now";
    if (find(near, "pichhli baar|pichli baar|last time|last visit|last month|पिछली बार|pona thadava|போன தடவை")) best = "last";
    else if (find(near, `${BEFORE_NOW}|${NOT_TODAY}`)) best ??= "no";
    else return "now";
  }
  return best;
}
export type Measure = { what: "Age" | "Weight"; n: number; text: string; start: number; end: number };
/** The patient's age or weight in plain words. Never a father's age, an old weight, or how long something has lasted. */
export function measuresIn(text: string): Measure[] {
  const out: Measure[] = [];
  let from = 0;
  for (const s of text.split(/(?<=[.?!।\n])(?=\s)|\n/)) {
    const start = text.indexOf(s, from);
    from = start + s.length;
    const p = plain(s.replace(/^[\p{L} ]{2,14}:\s*/u, ""));
    if (/[?？]\s*$/.test(s) || find(p, SOMEONE)) continue;
    const at = { start: start + s.length - s.trimStart().length, end: start + s.trimEnd().length };
    const read = (all: string[]) => Number(all.map((w) => find(p, w)?.slice(1).find((x) => /^\d/.test(x ?? ""))).find(Boolean) ?? NaN);
    const [years, months, weeks] = [read(AGE), read(MONTHS_OLD), read(WEEKS_OLD)];
    if (years > 0 && years <= 110) out.push({ what: "Age", n: years, text: `${years} y`, ...at });
    else if (months > 0 && months <= 36) out.push({ what: "Age", n: months / 12, text: `${months} ${months === 1 ? "month" : "months"}`, ...at });
    else if (weeks > 0 && weeks <= 60) out.push({ what: "Age", n: weeks / 52, text: `${weeks} ${weeks === 1 ? "week" : "weeks"}`, ...at });
    const near = (unit: string) => [`(?:${HEAVY}) (?:[^ ]+ ){0,2}${unit}`, `${unit} (?:[^ ]+ )?(?:${HEAVY})`, `(?:${LITTLE}) (?:[^ ]+ ){0,4}?${unit}`, `${unit} (?:ka|ki|का|की) (?:hai|है|${LITTLE})`, `(?<=^ )${unit}(?= $| (?:doctor|sir|madam|hai|है) )`];
    // "Birth weight 2.8 kg", "68 kg earlier" and "don't lift more than 10 kg": each clause is looked at on its own, and none of these is today's weight.
    const now = s.replace(/^[\p{L} ]{2,14}:\s*/u, "").split(CLAUSE).map((x) => plain(x)).filter((x) => !find(besideWeight(x), `${BEFORE_NOW}|${NOT_TODAY}`));
    const weigh = (all: string[]) => Number(now.flatMap((x) => all.map((w) => find(x, w)?.slice(1).find((v) => /^\d/.test(v ?? "")))).find(Boolean) ?? NaN);
    const [kg, lb] = [weigh(near(KILO)), weigh(near(POUND))];
    if (kg > 0 && kg <= 250) out.push({ what: "Weight", n: kg, text: `${kg} kg`, ...at });
    else if (lb > 0 && lb <= 550) out.push({ what: "Weight", n: Math.round((lb / 2.2046) * 10) / 10, text: `${Math.round((lb / 2.2046) * 10) / 10} kg (${lb} lb)`, ...at });
  }
  return out;
}

export type Header = { name?: string; ageYears?: number; sex?: "F" | "M"; start: number; end: number };
export const NOT_A_NAME = /^(?:temp|temperature|pulse|spo2|sugar|resp|husband|wife|mother|father|son|daughter|brother|sister|fever|cough|pain|bp|tab|syp|cap|inj|patient|name|age|sex|child|baby|known|case|male|female|mr|mrs|ms|dr|doctor|weight|pregnant|post|acute|chronic|viral|type|day|next|case|follow|review|hb|on|the|a|an|uti|htn|dm|t2dm|rx|dx|diagnosis|advice|allergic|allergy|continue|stop|start)$/i;
/** "Ramesh 50 M", "Suresh 45M", "Name: Sunita Rao, Sex: Female" and "58-year-old female", at the start of a line or after "Next". */
export function headersIn(text: string): Header[] {
  const out: Header[] = [];
  const sexOf = (s?: string) => (!s ? undefined : /^f|^woman|^girl|^lady/i.test(s) ? "F" : ("M" as const));
  const line = /(?:^|\n|[.?!]\s+|\bnext\s*[:!,]?\s*|\b(?:patient|pt)\s*\d*\s*[:.)-]\s*)\s*(?:\d{1,2}[.)]\s*)?(?:name\s*[:-]\s*|(?:mr|mrs|ms|master|baby|smt|shri)\.?\s+)?([A-Z][a-z]+(?:\s+[A-Z][a-z]*\.?){0,2})[\s,:-]+(\d{1,3})\s*(?:years?|yrs?|y\/?o?|\/)?[\s,\/-]*(?:old\s+)?(male|female|m|f)\b/gi;
  for (const m of text.matchAll(line)) {
    // "Family deworming. Om, 33 M" is Om.
    const name = m[1].trim().split(/\.\s+/).at(-1)!;
    if (!/^[A-Z]/.test(name) || name.split(/\s+/).some((w) => NOT_A_NAME.test(w)) || Number(m[2]) > 110) continue;
    const start = m.index + m[0].indexOf(m[1]);
    out.push({ name, ageYears: Number(m[2]), sex: sexOf(m[3]), start, end: m.index + m[0].length });
  }
  const field = (re: RegExp) => re.exec(text);
  const named = field(/\b[Nn]ame\s*[:-]\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})/);
  if (named && !out.some((h) => h.name === named[1])) out.push({ name: named[1], start: named.index, end: named.index + named[0].length });
  const sexed = field(/\b(?:sex|gender)\s*[:-]\s*(male|female|m|f)\b/i) ?? field(/\b\d{1,3}[\s-]*(?:years?|yrs?|y\/?o)[\s-]*(?:old)?[\s-]*(male|female|man|woman|boy|girl|lady|gentleman)\b/i);
  if (sexed && !out.some((h) => h.sex)) out.push({ sex: sexOf(sexed[1]), start: sexed.index, end: sexed.index + sexed[0].length });
  return out.sort((a, b) => a.start - b.start);
}

const KIN: [string, string][] = [
  ["mother", "mummy|mummyji|mom|mother|maa|ma|amma|मम्मी|मां|माँ|அம்மா"], ["father", "papa|pitaji|father|dad|daddy|appa|पापा|पिताजी|அப்பா"], ["child", "bachche|bachcha|bachchi|baccha|bacche|bacchi|baby|beta|beti|bete|son|daughter|child|बच्चे|बच्ची|बेटे|बेटी|kuzhandhai|குழந்தை"],
  ["wife", "wife|patni|biwi|पत्नी|manaivi|மனைவி"], ["husband", "husband|pati|पति|kanavar|கணவர்"], ["elder", "dada|dadi|nana|nani|dadaji|dadiji|grandmother|grandfather|दादा|दादी|नाना|नानी|thatha|paatti|தாத்தா|பாட்டி"],
];
/** Who a sentence is about: "Mummy ko rash hua tha", "Mummy ke liye Mox". */
export const kinIn = (text: string): string[] => {
  const s = plain(text);
  return KIN.filter(([, w]) => find(s, `(?:${w}) (?:ko|ke liye|ka|ki|ke|को|के लिए|का|की|ku|kku|has|had|got|is)|(?:for|give|my|her|his|your) (?:${w})|(?:${w})ukku`)).map(([k]) => k);
};

/** "Bukhar nahi hai, khansi hai" says no to the fever and not to the cough. */
export function saidNo(said: string, text: string): boolean {
  const words = plain(said);
  return conceptsIn(text).some(({ concept }) => {
    const at = find(words, concept.words);
    if (!at) return false;
    // Up to three words on, or straight before, and never past the next thing named.
    const after = words.slice(at.index + at[0].length).trim().split(" ").slice(0, 4);
    const next = after.findIndex((_, i) => conceptsIn(after.slice(i).join(" ")).some((x) => x.concept.id !== concept.id && x.at.index <= 1));
    const near = ` ${after.slice(0, next < 0 ? 3 : next).join(" ")} `;
    const before = ` ${words.slice(0, at.index).trim().split(" ").slice(-2).join(" ")} `;
    return !!find(near, NEG) || !!find(before, "no|not|denies|without|never|koi");
  });
}
