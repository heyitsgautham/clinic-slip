// Does the model's short English say more than the words did? "Yahan dukhta hai? Haan" is not "tenderness".
// Nothing here adds a fact. It only takes one back, or puts the speaker's own words in its place.
import { CONCEPTS } from "@/domain/concepts";
import { parseReview } from "@/domain/parse";
import { find, plain } from "@/domain/text";

/** The "1.", "2)" and "(3)" of a list. They count up from one, so the "40." of "Telma 40." is never among them. */
export function listLabels(text: string): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  for (const m of text.matchAll(/(?<![^\s,;])[([]?(\d{1,2})[.)\]](?=\s*[^\d\s])/gu)) if (Number(m[1]) === out.length + 1) out.push({ start: m.index, end: m.index + m[0].length });
  return out.length > 1 ? out : [];
}

/** The sentences of a text, with where each one starts. A decimal point or "Tab." doesn't end one, and the number of a list belongs to none. */
export function sentences(text: string, labels = listLabels(text)): { text: string; start: number }[] {
  const starts = [0, ...labels.map((l) => l.end)];
  return starts.flatMap((from, i) =>
    [...text.slice(from, labels[i]?.start).matchAll(/(?:(?<!\p{L})(?:dr|mr|mrs|ms|st|no|vs|smt|tab|cap|syp|syr|inj|t|c)\.|[^.?!।\n]|\.(?=\d))+[.?!।]*/giu)]
      .map((m) => ({ text: m[0].trim(), start: from + m.index + (m[0].length - m[0].trimStart().length) }))
      .filter((s) => /[\p{L}\p{N}]/u.test(s.text)),
  );
}

// ---------- Questions, answers and "breathe in" ----------

const YES_NO = "haan|haa|han|ha|ji|jee|yes|yeah|yep|no|nahi|nahin|na|nope|हाँ|हां|जी|नहीं|aama|aam|aamaa|illa|illai|ஆமா|ஆமாம்|இல்ல|இல்லை";
const PRESSED = "yahan|yaha|idhar|wahan|udhar|here|there|inga|ingae|inge|anga|यहाँ|यहां|इधर|वहाँ|இங்க|இங்கே|dabane|dabaane|dabaya|press|pressing|दबाने|thottaa|thotta|amukkina|தொட்டா|அமுக்கினா";
const HURTS = "dard|dukhta|dukhti|dukh|pain|hurt|hurts|painful|vali|valikkudha|valikkudhaa|valikutha|दर्द|दुखता|दुखती|வலி|வலிக்குதா";
/** What a doctor says to get someone into position. A quote made only of these words says nothing about the patient. */
const EXAM =
  "a|the|for|me|your|you|please|now|and|again|once|more|then|zara|ab|phir|se|1|baar|aur|lamba|lambi|gehri|gehra|deep|long|big|slow|breath|breaths|breathe|breathing|saans|sans|saanse|साँस|सांस|andar|bahar|in|out|lo|lijiye|lijiyega|le|लो|लीजिए|chhodo|chhodiye|chodo|छोड़ो|छोड़िए|roko|rokiye|hold|it|muh|munh|mouth|open|kholo|kholiye|khol|poora|bada|wide|aa|say|zubaan|jeebh|tongue|nikalo|nikaliye|dikhao|dikhaiye|dikha|dikhana|दिखाओ|दिखाइए|show|look|up|down|straight|ahead|upar|neeche|dekho|dekhiye|follow|my|finger|let|letiye|leto|लेट|jao|jaiye|जाइए|lie|on|turn|around|ulta|seedha|sit|baitho|baithiye|uthao|uthaiye|raise|lift|push|pull|press|shirt|moochu|izhunga|vidunga|vaaya|thorange|padunga|kaattunga|மூச்சு|இழுங்க|விடுங்க|படுங்க|காட்டுங்க|haath|lagata|lagati|hoon|dekhta|dekhti|dekhte|hain|let's|see|check|karte|karta";
const POSED = "lamba|lambi|gehri|gehra|deep|big|andar|in|out|kholo|kholiye|open|look|dekho|dekhiye|dikhao|dikhaiye|show|letiye|let|lie|raise|uthao|turn|follow|hold|roko|chhodo|chhodiye|chodo|छोड़ो|छोड़िए|breathe|izhunga|vidunga|padunga|kaattunga|दिखाइए|दिखाओ|लीजिए|लेट|இழுங்க|படுங்க|காட்டுங்க";

/** Words that go with a yes or a no and say nothing of their own. */
const FILL = "wahin|wahi|a|little|bit|lot|bahut|thoda|thodi|thoda sa|sa|si|hai|hota|hoti|ho|raha|rahi|doctor|sir|madam|theek|ok|okay|achha|accha|good|alright|sari|romba|konjam|है|होता|थोड़ा|बहुत|ठीक|अच्छा|वहीं|சரி|டாக்டர்";

const only = (words: string, allowed: string) => words.trim().split(" ").every((w) => w === "?" || !!find(` ${w} `, allowed));
const isPosing = (s: string) => only(plain(s), EXAM) && !!find(plain(s), POSED);
const isAnswer = (s: string) => only(plain(s), `${YES_NO}|${FILL}|${PRESSED}|${HURTS}`);

/** True when somebody makes a statement here, beyond a question, the yes or no after it, or "breathe in". */
export function states(said: string[]): boolean {
  const all = said.flatMap((q) => sentences(q).map((s) => s.text));
  let asked = false;
  for (const [i, s] of all.entries()) {
    // Speech often comes without its question mark, so "yahan dard hai" counts as asked when a yes follows.
    const question = /[?？]\s*$/.test(s) || (!!find(plain(s), PRESSED) && !!find(plain(s), HURTS) && all.length > i + 1 && isAnswer(all[i + 1]));
    if (question) asked = true;
    else if (isPosing(s) || only(plain(s), `${YES_NO}|${FILL}`)) continue;
    else if (asked && (isAnswer(s) || find(` ${plain(s).trim().split(" ").slice(0, 2).join(" ")} `, YES_NO))) asked = false;
    else return true;
  }
  return false;
}
/** Only "take a big breath" or "look up", with no word from the patient. */
export const onlyPosing = (said: string[]) => said.flatMap((q) => sentences(q)).every((s) => isPosing(s.text));

// ---------- Clinical words that must have been said ----------

/** A word in the model's English, and what somebody has to have said for it to stand. */
const NEEDS: [RegExp, string][] = [
  [/tender|palpat/i, "tender|tenderness|palpation|टेंडर|टेंडरनेस"],
  [/guarding|rigid/i, "guarding|rigid|rigidity|sakht|kada"],
  [/crep|crackl|\brales/i, "crep|creps|crept|crepts|crepitation|crepitations|crackle|crackles|crackling|rales"],
  [/wheez|rhonch/i, "wheeze|wheezes|wheezing|rhonchi|seeti|whistling|व्हीज|सीटी|வீசிங்"],
  [/o?edema/i, "edema|oedema|sujan|soojan|suja|sooj|sooja|sooji|sooje|swelling|swollen|swell|phool|सूजन|सूज|veekkam|வீக்கம்"],
  [/pallor/i, "pallor|pale|peela|peeli|safed|पीला"],
  [/icter|jaundice/i, "icterus|icteric|jaundice|peeliya|piliya|पीलिया|manjal kaamaalai|மஞ்சள் காமாலை"],
  [/erythem|hyper[ae]*m/i, "erythema|red|redness|laal|lal|लाल|sivappu|சிவப்பு"],
  [/inflam/i, "inflamed|inflammation|sujan|soojan|sooj|sooja|sooji|sooje|swollen|swelling|सूजन|सूज"],
  [/dehydrat/i, "dehydrated|dehydration|dry|paani ki kami|sookha|sookhi|sookh|पानी की कमी"],
  [/cyano/i, "cyanosis|blue|neela|neeli|नीला"],
  [/distend|distens/i, "distended|distension|bloated|bloating|phoola|phool|phoolta|फूल|फूला"],
  [/hypotens/i, "hypotension|low|kam|gir"],
  [/febrile|pyrexi/i, "afebrile|febrile|fever|bukhar|bukhaar|बुखार|temperature"],
  // Names of illnesses.
  [/poison/i, "poison|poisoning|zeher|zehar"],
  [/gastroent|gastrit|enterit/i, "gastro|gastritis|gastroenteritis|enteritis|gastric|gastrik|stomach infection|stomach flu|pet ka infection|pet mein infection|पेट में इन्फेक्शन|गैस्ट्राइटिस"],
  [/reflux|\bgerd/i, "reflux|gerd|acidity|acid|heartburn|khatti|khatta|खट्टी|एसिडिटी|gas"],
  [/infect/i, "infection|infections|infected|infective|uti|lrti|urti|rti|इन्फेक्शन|इंफेक्शन|संक्रमण|தொற்று|இன்ஃபெக்ஷன்"],
  [/\bviral|\bvirus/i, "viral|virus|वायरल|வைரல்"],
  [/bacteri/i, "bacterial|bacteria|बैक्टीरिया|बैक्टीरियल"],
  [/\bflu\b|influenza/i, "flu|influenza|फ्लू"],
  [/dengue/i, "dengue|डेंगू|டெங்கு"],
  [/malaria/i, "malaria|मलेरिया|மலேரியா"],
  [/typhoid|enteric fever/i, "typhoid|enteric|टाइफाइड|டைபாய்டு"],
  [/tubercul|\btb\b/i, "tb|t b|tuberculosis|tuberculous|टीबी|டிபி"],
  [/pneumon/i, "pneumonia|निमोनिया|நிமோனியா"],
  [/bronchit/i, "bronchitis|ब्रोंकाइटिस"],
  [/asthma/i, "asthma|asthmatic|dama|अस्थमा|दमा|ஆஸ்துமா"],
  [/migrain/i, "migraine|माइग्रेन|மைக்ரேன்"],
  [/sinusit/i, "sinus|sinusitis|साइनस|சைனஸ்"],
  [/tonsil/i, "tonsil|tonsils|tonsillitis|टॉन्सिल|டான்சில்"],
  [/pharyngit/i, "pharyngitis|pharynx"],
  [/an(a)?emia/i, "anemia|anaemia|anemic|khoon ki kami|khoon kam|blood kam|hb kam|low hb|low haemoglobin|low hemoglobin|एनीमिया|खून की कमी|ratha sogai|ratham kammi|ரத்த சோகை|ரத்தம் கம்மி"],
  [/anxi/i, "anxiety|anxious|ghabrahat|ghabrata|ghabrati|chinta|tension|worried|worry|stress|घबराहट|चिंता|टेंशन|bayam|பயம்"],
  [/depress/i, "depression|depressed|udaas|udaasi|sad|डिप्रेशन|उदास"],
  [/spondyl/i, "spondylosis|spondylitis|spondylo|स्पॉन्डिलाइटिस"],
  [/arthrit/i, "arthritis|gathiya|gathia|ra|oa|गठिया"],
  [/\bstrain|sprain/i, "strain|strained|sprain|sprained|moch|मोच|sulukku|சுளுக்கு|twisted"],
  [/spasm/i, "spasm|spasms|khichav|ainthan|ऐंठन|pidippu"],
  [/fractur/i, "fracture|fractured|toot|tooti|toota|broken|फ्रैक्चर|टूट"],
  [/hepatit/i, "hepatitis|हेपेटाइटिस"],
  [/\bulcer/i, "ulcer|ulcers|chhala|chhale|chhaala|chhaale|ghaav|zakhm|अल्सर|छाला|punn|புண்|அல்சர்"],
  [/ringworm|tinea|fungal/i, "ringworm|tinea|fungal|fungus|daad|दाद|फंगल|padar thamarai|படர்தாமரை"],
  [/eczema|psoria|scabies|dermatit/i, "eczema|psoriasis|scabies|dermatitis|khaaj|एक्जिमा|सोरायसिस"],
  [/urticar/i, "urticaria|hives|pitti|पित्ती|शीतपित्त"],
  [/conjunctiv/i, "conjunctivitis|conjunctiva|aankh aana|aankh aayi|आँख आना|madras eye"],
  [/pil(es)\b|h(a)?emorrhoid/i, "piles|haemorrhoids|hemorrhoids|bawaseer|बवासीर|moolam|மூலம்"],
  [/heart attack|infarct/i, "heart attack|attack|mi|infarction|हार्ट अटैक|மாரடைப்பு"],
  ...["tachycard", "bradycard", "arrhythm", "murmur", "megaly", "lymphaden", "clubbing", "nystagm", "neuropath", "radiculopath", "sciatic", "torticoll", "ataxi", "paresis", "ascit", "hypoxi", "myalg", "rhinit"].map(
    (stem): [RegExp, string] => [new RegExp(stem, "i"), `[^ ]*${stem}[^ ]*`],
  ),
];

/** A clinical word in the text that nobody said, such as "tender" or "poison". Null when every one was said. */
export function unsaid(text: string, said: string[]): string | null {
  const words = plain(said.join(" . "));
  for (const [clinical, spoken] of NEEDS) {
    const hit = clinical.exec(text);
    if (hit && !find(words, spoken)) return hit[0];
  }
  return null;
}

/** Nothing but the name of an illness, such as "Ringworm" or "Likely migraine". */
export const isIllness = (text: string) => /^(?:likely |possible |probable |suspected )?(?:viral |bacterial )?(?:ringworm|tinea|fungal infection|migraine|conjunctivitis|dengue|malaria|typhoid|pneumonia|bronchitis|sinusitis|tonsillitis|asthma|eczema|psoriasis|scabies|urticaria|hives|piles|gastritis|gastroenteritis|arthritis|jaundice|an(?:a)?emia)$/i.test(text.trim());

// ---------- Tests ----------

const TESTS = [
  // "Dengue" and "malaria" are illnesses first, so a name alone is no test.
  ...CONCEPTS.filter((c) => c.kind === "test" && c.id !== "infection").map((c) => c.words),
  "pefr|peak flow|iop|eye pressure|test|tests|tested|testing|jaanch|janch|jaanche|check|checked|checkup|report|reports|scan|scans|profile|panel|level|levels|sample|culture|smear|screen|screening|screened|investigation|investigations|film|films|antigen|antibody|count|counts|function|functions|reading|readings|chart|sputum|biopsy|spirometry|pft|audiometry|angiography|angio|mammography|colonoscopy|widal|ns1|crp|esr|ra factor|anti ccp|b12|d3|vitamin d|ferritin|iron studies|platelet|platelets|inr|hiv|hbsag|sugar|glucose|albumin|bilirubin",
  "karwa|karwao|karwana|karwaiye|karwa lo|karwa lena|karao|karaiye|karana|kara|karake|karvao|karva|naapo|naapna|repeat|edunga|edukkanum|edukalam|paakanum",
  "टीएसएच|सीबीसी|ईसीजी|एचबीए1सी|हीमोग्लोबिन|एक्स रे|एक्सरे|अल्ट्रासाउंड|लिपिड|क्रिएटिनिन|விடிஎச்|டிஎஸ்எச்|சிபிசி|ஈசிஜி|எக்ஸ்ரே|டெஸ்ட்|" +
    "टेस्ट|जांच|जाँच|रिपोर्ट|स्कैन|चेक|करवा|करवाइए|करवाओ|करा|कराइए|कराओ|कराके|करवाके|रिपीट|दोहरा|டெஸ்ட்|பரிசோதனை|ரிப்போர்ட்|ஸ்கேன்|எடுங்க|செக்",
].join("|");
const DOUBT = "rule out|r o|exclude|suspect|suspecting|could be|may be|maybe|might be|ho sakta|ho sakti|shayad|lagta hai|lag raha|हो सकता|शायद|irukkalam|irukkalaam|இருக்கலாம்";

export const namesTest = (said: string) => !!find(plain(said), TESTS);
const KNOWN_BY_TEST = "dengue|malaria|widal|typhoid|covid|hiv|hbsag|vdrl|tb|sputum|troponin|pregnancy|upt|culture|smear|mantoux|ns1";
/** "His Widal is negative", "platelets normal": a result somebody tells. */
export const resultIn = (said: string): { start: number; end: number } | null => {
  for (const m of said.matchAll(/([\p{L}\p{M}\d.-]+(?:\s+(?:test|report|count|scan|smear|culture|function|x-?ray))?)\s+(?:(?:is|was|are|were|came|has come|aaya|aayi|hai|bhi|also|back)\s+){0,3}(negative|positive|normal|clear|reactive|non-?reactive|raised|नेगेटिव|पॉजिटिव|नॉर्मल)(?![\p{L}\p{M}])/giu)) {
    if (find(plain(m[1]), TESTS) || find(plain(m[1]), KNOWN_BY_TEST)) return { start: m.index, end: m.index + m[0].length };
  }
  return null;
};
/** "Category 3", "grade 2", "second degree". */
export const gradeIn = (said: string): { start: number; end: number } | null => {
  const m = /(?<!\p{L})(?:(?:category|grade|stage|class)[ -]?(?:\d[ab]?|i{1,3}|iv|v|one|two|three|four)|(?:first|second|third|1st|2nd|3rd)[ -]degree)(?![\p{L}\p{N}])/iu.exec(said);
  return m && { start: m.index, end: m.index + m[0].length };
};
/** "I took Eno yesterday": a medicine the patient already tried. */
export const triedIt = (said: string) => !/[?？]\s*$/.test(said) && /(?<!\p{L})(?:i (?:took|had|tried|used|have taken)|(?:we|he|she) (?:took|gave|had|tried)|gave (?:him|her)|li thi|liya tha|le li|le liya|kha li|khaya tha|khayi thi|di thi|diya tha|lagaya tha|potten|saptten|kuduthen|kuduthom)(?!\p{L})|ली थी|लिया था|खाई थी|दी थी|போட்டேன்|சாப்பிட்டேன்|குடுத்தேன்/iu.test(said);

/** "Rule out dengue" is a doubt about an illness. The text it should have as a diagnosis, or null when it is no such thing. */
export function doubtOf(text: string, said: string): string | null {
  const s = plain(said);
  if (!find(s, DOUBT)) return null;
  const name = text.replace(/\b(tests?|testing|serology|check|work-?up|evaluation|screen(?:ing)?|for|to|rule out|exclude)\b/gi, " ").replace(/\s+/g, " ").trim();
  return name && `${find(s, "rule out|r o|exclude") ? "Rule out" : "Possible"} ${name[0].toLowerCase()}${name.slice(1)}`;
}

// ---------- Time, in the speaker's own way ----------

const SINCE: [string, string, RegExp][] = [
  ["kal raat|last night|कल रात|nethu raathiri|nethu iravu|நேத்து ராத்திரி|நேத்து நைட்", "since last night", /1 day/],
  ["kal shaam|yesterday evening|कल शाम|nethu saayangalam", "since yesterday evening", /1 day/],
  ["parso|parson|day before yesterday|परसों|mundhanethu|mundhaanethu|முந்தாநேத்து|முந்தாநாள்", "since the day before yesterday", /2 days/],
  ["kal|yesterday|कल|nethu|nethula|nethulerndhu|nettru|netru|நேத்து|நேத்துல|நேற்று", "since yesterday", /1 day/],
  ["aaj subah|subah se|this morning|since morning|सुबह से|kaalaila irundhu|kaalailerndhu|காலைல இருந்து", "since this morning", /1 day|today/],
];
/** "Loose motions, 1 day" back to "Loose motions since yesterday", when that is how it was said. */
export function sayTime(english: string, said: string[]): string {
  // "Since 3 days" is how it is said here, and "3 days" is how it is written.
  const text = english.replace(/,?\s+since (\d+(?:-\d+)? (?:day|week|month|year)s?)\b(?! ago)/i, ", $1");
  const words = plain(said.join(" "));
  if (find(words, "(?:1|2) (?:din|day|days|d|दिन|naal|naala|நாள்|நாளா)")) return text;
  for (const [spoken, since, written] of SINCE) {
    if (!find(words, spoken)) continue;
    return text.replace(new RegExp(`,?\\s*(?:\\b(?:for|x|since|over|past)\\s+)*(?:${written.source})\\b(?!\\s*(?:ago|after|before))`, "i"), ` ${since}`).trim();
  }
  return text;
}

/** Days in "3 days" or "2 weeks", from the model's English. */
export function lengthOf(text: string): number | null {
  const m = /\b(\d+(?:\.\d+)?) (day|week|month|year)s?\b/i.exec(text);
  return m && Math.round(Number(m[1]) * { day: 1, week: 7, month: 30, year: 365 }[m[2].toLowerCase() as "day"]);
}
/** The one length of time in a sentence, whichever way it is said. */
export function lengthSaid(sentence: string): number | null {
  const words = plain(sentence);
  if (/\d+(?:\.\d+)? \S+ .*\d+(?:\.\d+)? (?:din|day|days|hafte|hafta|week|weeks|mahine|month|months)/.test(words)) return null;
  return parseReview(sentence, "2026-01-01").value?.days ?? null;
}

// ---------- "Come back if" ----------

const IF = "agar|if|unless|in case|theek na|thik na|aaram na|kam na|band na|na utre|na mile|nahi utra|nahi hua to|nahi hua toh|na ho to|na ho toh|na hon to|na hon toh|bana rahe|bani rahe|rahe to|rahe toh|अगर|ठीक ना|ठीक न|कम न|कम ना|आराम न|न हो तो|ना हो तो|न हों तो|illana|illaina|korayalana|kuraiyalana|irundha|irundhaa|irundhal|இல்லனா|இல்லைனா|குறையலனா|இருந்தா|இருந்தால்";
export const hasCondition = (said: string) => !!find(plain(said), IF) && !find(plain(said), "chahe|whether|चाहे|even if");

// ---------- Somebody else's order ----------

const COUNT = "\\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|ek|do|teen|chaar|char|paanch|chhe|saat|aath|nau|das";
const BED = new RegExp(`(?<!\\p{L})(?:bed|room|cabin|cot)\\s+(?:(?:number|no\\.?|num)\\s*)?(?:${COUNT})(?!\\p{L})|(?<!\\p{L})(?:icu|ward)\\s+(?:wale|waale|wali|mein jo|patient)(?!\\p{L})|बेड\\s+(?:नंबर|नम्बर)?`, "iu");
const PHONE = "hello|haan bolo|haan boliye|haan sister|yes sister|sister|yes tell me|haan batao|हेलो|हैलो|हाँ बोलो|சொல்லுங்க சிஸ்டர்|ஹலோ";
/** The sentences of a phone call about somebody in a bed upstairs, from the bed number to the end of what is said in one go. */
export function calledAway(said: { text: string; segment: string }[]): boolean[] {
  let away: string | null = null;
  return said.map((s, i) => {
    if (away !== s.segment) away = null;
    const call = i > 0 && (/(?<!\p{L})(?:for|in)\s+(?:bed|room|cabin|cot)(?!\p{L})/iu.test(s.text) || said.slice(Math.max(0, i - 3), i + 1).some((x) => !!find(plain(x.text), PHONE)));
    if (call && BED.test(s.text)) away = s.segment;
    return away !== null;
  });
}

/** A burning stomach after a painkiller is a side effect. As an "allergy" it would stop every other medicine of that kind. */
const UPSET = "burning|burn|acidity|gas|gastric|gastritis|heartburn|jalan|जलन|एसिडिटी|गैस|erichal|எரிச்சல்|acid reflux|loose motions?|loose motion|diarrhoea|diarrhea|dast|दस्त|sleepy|drowsy|drowsiness|neend|नींद";
const REAL = "rash|itch\\S*|hives|swell\\S*|swollen|breath\\S*|saans|sans|sooj\\S*|khujli|daane|chakatte|anaphyla\\S*|allerg\\S*|faint\\S*|behosh|collapse\\S*|lips|face|throat|skin|peel\\S*|blister\\S*|एलर्जी|खुजली|सूजन|दाने|चकत्ते|साँस|सांस|அலர்ஜி|அரிப்பு|வீக்கம்|arippu|veekkam|eyes?|fever";
export const isSideEffect = (said: string) => !!find(plain(said), UPSET) && !find(plain(said), REAL);

// ---------- The next patient ----------

const BYE = "thank you|thanks|thank u|dhanyavaad|dhanyawad|dhanyavad|shukriya|bye|goodbye|take care|nandri|धन्यवाद|शुक्रिया|நன்றி";
const GREETING = "namaste|namaskar|namaskaar|vanakkam|good morning|good afternoon|good evening|hello doctor|hi doctor|salaam|नमस्ते|नमस्कार|வணக்கம்";
export const saysBye = (said: string) => !!find(plain(said), BYE);
/** "Namaste" can also be goodbye. */
export const greets = (said: string) => !!find(plain(said), GREETING);
/** Someone is called in, seated or asked what is wrong. */
const INTAKE =
  "next patient|next please|agla patient|agle patient|agli patient|agle ko|agle mareez|token number|token no|अगला मरीज|अगले को|अगले मरीज|adutha patient|aduthavanga|aduthavangala|அடுத்தவங்க|அடுத்த பேஷண்ட்|" +
  "have a seat|take a seat|sit down|please sit|baithiye|baitho|बैठिए|बैठो|ukkaarunga|ukkarunga|உட்காருங்க|" +
  "kya naam|naam kya|aapka naam|apna naam|naam bataiye|naam batao|your name|क्या नाम|नाम क्या|आपका नाम|unga per|unga peyar|per enna|உங்க பேர்|பேர் என்ன|" +
  "kya takleef|kya taklif|kya problem|kya pareshani|kya dikkat|kya hua|kya ho gaya|what brings you|what seems to be|what happened|what is the problem|what's the problem|what's the matter|how can i help|क्या तकलीफ|क्या हुआ|क्या परेशानी|क्या दिक्कत|enna pannudhu|enna pannuthu|enna aachu|enna problem|enna prachanai|enna pirachanai|என்ன பண்ணுது|என்ன ஆச்சு|என்ன பிரச்சனை";
/** "Any other trouble?" is for the patient who is still sitting there. */
const STILL = "aur|or|else|other|another|anything|more|aur kuch|और|vera|veru|வேற|bahar|outside|बाहर|again|phir se|dobara";
const ARRIVES = "main .{1,20} hoon|mera naam|meri beti|mere bete|mera beta|meri bachi|mere bachche|my name is|my son|my daughter|my wife|my husband|my mother|my father|en peru|en ponnu|en paiyan|मेरा नाम|मेरी बेटी|मेरे बेटे|என் பேர்|என் பொண்ணு|என் பையன்";
const SYMPTOMS = CONCEPTS.filter((c) => c.kind === "symptom").map((c) => c.words).join("|");

/**
 * Where the next patient sits down: the first sentence that opens a visit after this one was closed.
 * It is closed by a return date, or by a goodbye once the doctor has decided something.
 */
export function nextVisit(said: string[], closes: (i: number) => boolean, decidedBy: (i: number) => boolean): number | null {
  const words = said.map(plain);
  let closed = false;
  for (const [i, w] of words.entries()) {
    if (closed) {
      const calls = (n: number) => !!words[n] && !closes(n) && ((!!find(words[n], INTAKE) && !find(words[n], STILL)) || /^ (?:aaiye|aayiye|aao|come|आइए) (?:$|(?:aap|ji|andar|bataiye|in|sir|madam|please|आप|जी|अंदर) )/.test(words[n]) || words[n].trim() === "next");
      if (calls(i)) return i;
      // "Namaste" is hello or goodbye. It is hello when someone then says who they are or what is wrong.
      if (find(w, GREETING) && [i, i + 1, i + 2, i + 3].some((n) => calls(n) || (!!words[n] && !!find(words[n], `${ARRIVES}|${SYMPTOMS}`)))) return i;
    }
    if (closes(i) || (find(w, BYE) && decidedBy(i))) closed = true;
  }
  return null;
}
