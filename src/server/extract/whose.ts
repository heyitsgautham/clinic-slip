// Whose medicine is it? "Bete ko Crocin, aur mummy aap khud ke liye Shelcal" is two orders for two people on one page.
// The model is asked to say so and sometimes doesn't, so code reads the words that name who a medicine is for.

type Range = { start: number; end: number };
export type Kin = "son" | "daughter" | "child" | "mother" | "father" | "husband" | "wife" | "partner" | "grandmother" | "grandfather" | "brother" | "sister" | "mother-in-law" | "father-in-law" | "daughter-in-law" | "son-in-law" | "sister-in-law" | "brother-in-law" | "uncle" | "aunt" | "cousin" | "outsider";

/** Latin words, then whole words in Hindi, then Tamil stems as they stand before "க்கு". */
const KIN: Record<Kin, [string, string, string]> = {
  son: ["beta|bete|son|boy|ladke|paiyan|payyan", "बेटा|बेटे", "பையனு|மகனு"],
  daughter: ["beti|daughter|girl|ladki|ponnu", "बेटी", "பொண்ணு|மகளு"],
  child: ["bachcha|bachche|bachchi|bacche|bache|baccha|baby|child|kid|munna|munni|kuzhandhai|kulandhai|kozhandhai|kuzhanthai|pota|pote|poti|grandson|granddaughter", "बच्चा|बच्चे|बच्ची|बेबी|पोते|पोती|नाती", "குழந்தை|பேபி|பேரனு|பேத்தி"],
  mother: ["mummy|mumma|mamma|mummyji|mom|mum|mother|maa|mataji|maaji|amma", "मम्मी|माँ|मां|माताजी", "அம்மாவு"],
  father: ["papa|papaji|dad|daddy|father|pitaji|babuji|appa", "पापा|पिताजी", "அப்பாவு"],
  husband: ["husband|pati|patidev|kanavar|purushan|gharwale", "पति|हस्बैंड", "கணவரு|புருஷனு|ஹஸ்பண்டு|வீட்டுக்காரரு"],
  wife: ["wife|biwi|patni|gharwali|manaivi|pondatti", "पत्नी|बीवी|वाइफ", "மனைவி|பொண்டாட்டி|வைஃபு"],
  partner: ["partner", "पार्टनर", "பார்ட்னரு"],
  grandmother: ["dadi|daadi|nani|naani|dadiji|grandmother|grandma|granny|paatti", "दादी|नानी", "பாட்டி"],
  grandfather: ["dada|daada|nana|naana|dadaji|nanaji|grandfather|grandpa|thatha", "दादा|नाना|दादाजी", "தாத்தாவு"],
  brother: ["bhai|brother|anna|thambi", "भाई", "அண்ணனு|தம்பி"],
  // "Sister" alone is the nurse.
  sister: ["behen|behan|bahen|didi|akka|thangachi|your sister|my sister|her sister|his sister", "बहन|दीदी", "அக்காவு|தங்கச்சி"],
  "mother-in-law": ["saas|saasu maa|mother-in-law|mother in law|maamiyaar", "सास", "மாமியாரு"],
  "father-in-law": ["sasur|sasurji|father-in-law|father in law|maamanaar", "ससुर", "மாமனாரு"],
  "daughter-in-law": ["bahu|daughter-in-law|daughter in law|marumagal", "बहू|बहु", "மருமகளு"],
  "son-in-law": ["damaad|jamai|son-in-law|son in law|marumagan", "दामाद", "மருமகனு"],
  "sister-in-law": ["bhabhi|bhabhiji|nanad|sister-in-law|sister in law", "भाभी|ननद", "அண்ணி"],
  "brother-in-law": ["jija|jijaji|devar|brother-in-law|brother in law", "जीजा|जीजाजी|देवर", "மச்சானு"],
  uncle: ["chacha|chachaji|uncle|tauji", "चाचा|चाचाजी|अंकल|ताऊजी|मामा", "மாமாவு|சித்தப்பாவு|பெரியப்பாவு"],
  aunt: ["chachi|chachiji|aunty|aunt|auntie|mausi|bua", "चाची|आंटी|मौसी|बुआ|मामी", "சித்தி|அத்தை|பெரியம்மாவு"],
  cousin: ["cousin|nephew|niece|bhatija|bhatiji|bhanja|bhanji", "भतीजा|भतीजी|भतीजे|भांजा|भांजी|भांजे", ""],
  outsider: ["roommate|colleague|saheli|neighbour|neighbor|padosi|padosan|maid|naukar|naukrani|driver|friend|dost", "पड़ोसी|दोस्त|सहेली", ""],
};
const ALL = Object.keys(KIN) as Kin[];
const names = (i: 0 | 1 | 2) => ALL.flatMap((k) => KIN[k][i].split("|")).filter(Boolean).sort((a, b) => b.length - a.length).join("|");
const [LATIN, HINDI, TAMIL] = [names(0), names(1), names(2)];
const W = "(?<![\\p{L}\\p{M}])";
const E = "(?![\\p{L}\\p{M}])";
const kinOf = (word: string): Kin | undefined => {
  const w = word.toLowerCase();
  return ALL.find((k) => KIN[k].some((words) => words && words.split("|").includes(w)));
};

export const [KIN_LATIN, KIN_WORDS, kinWord] = [LATIN, `${LATIN}|${HINDI}`, kinOf];

export type For = Range & {
  /** Who is told: the one listening, somebody named, or two at once. "them" is he, she, inko: the one the visit is about. */
  kind: "listener" | "kin" | "both" | "them";
  kin?: Kin;
  /** "Husband ko bhi", "you too". */
  also: boolean;
  /** "For the child" stands after its medicine, and "bachche ko" before it. */
  after: boolean;
};

export const TAKE = new RegExp(`${W}(?:lo|loge|lena|leni|lene|lein|lenge|le|lijiye|lijiyega|leti|lete|khao|khaiye|khana|khani|kha|piyo|pijiye|peena|take|takes|taking|have|start|saapidunga|saapdunga|saaptunga|podunga|pottukonga|edunga|eduthukonga|लो|लेना|लेनी|लीजिए|ले|खाना|खाइए|சாப்பிடுங்க|எடுங்க|எடுத்துக்கோங்க|போடுங்க|போட்டுக்கோங்க)${E}`, "iu");
export const GIVE = new RegExp(`${W}(?:de|dena|deni|dein|dijiye|dijiyega|dete|deti|pila\\p{L}*|khila\\p{L}*|laga\\p{L}*|give|giving|apply|put|kudunga|kodunga|kudukkanum|kuduthidunga|देना|देनी|दीजिए|दे|पिला\\p{L}*|खिला\\p{L}*|लगा\\p{L}*|குடுங்க|கொடுங்க|குடுத்திடுங்க|கொடுத்திடுங்க)${E}|${W}(?:do|दो)\\s*[.!।]*$`, "iu");
/** "Papa ko bolna", "not for children" and "good for the baby" name somebody and order them nothing. */
export const TOLD = new RegExp(`^\\s*(?:ji\\s+)?(?:ko\\s+)?(?:bhi\\s+)?(?:bol|bata|keh|kah|puch|pooch|dikha|lekar|leke|bula|solla|sollu|kelu|kaattu|mat${E}|nahi|na${E}|ke haath|से${E}|बोल|बता|मत${E}|safe|good|achh?[aie]|zaroori|theek)`, "iu");
const REFUSED = new RegExp(`${W}(?:not|never|don['’]?t|do not|isn['’]?t|as|like|good|safe|bad|ask|tell|call|bring)\\s+(?:it\\s+)?$`, "iu");

const BOTH = new RegExp(
  `${W}(?:both of you|you both|(?:aap|tum)\\s+dono(?:n)?(?!\\s+(?:dawa|goli|tablet|medicine|cheez|time|waqt|taraf|aankh|kaan|haath|pair|ghutn|din))|dono\\s+(?:log|jan|jane|ko)|(?:aap|you)\\s+(?:aur|and)\\s+(?:aapk[aei]|your|the)\\s+(?:${LATIN})|husband (?:and|aur) wife|pati patni|miyan biwi|(?:neenga\\s+)?rendu\\s+(?:perum|perukkum|per)|(?:the )?(?:whole|entire) family|everyone (?:at home|in the (?:house|family))|(?:ghar|family) (?:mein|ke) sab(?:hi)?(?:\\s+(?:ko|log))?|poore ghar(?:\\s+(?:ko|wale))?|आप दोनों|दोनों (?:लोग|जन|को)|घर में सब|(?:நீங்க\\s+)?(?:ரெண்டு|இரண்டு)\\s+(?:பேரும்|பேருக்கும்))${E}`,
  "giu",
);
const LISTENER: [RegExp, boolean][] = [
  // "Mummy aap khud ke liye", "for yourself".
  [new RegExp(`(?:${W}(${LATIN})[\\s,]+(?=aap|khud|apn))?${W}(?:(?:aap|tum|you)\\s+)?(?:khud|apne|apni)\\s+(?:ke\\s+)?liye(?:\\s+bhi)?${E}|${W}(?:आप\\s+)?(?:खुद|अपने)\\s+(?:के\\s+)?लिए${E}|${W}for\\s+(?:you\\s+)?yourself${E}`, "giu"), false],
  [new RegExp(`(?:^|[,;:.]\\s*|${W}(?:and|also|then)\\s+(?:one\\s+)?)for you${E}(?=\\s*(?:[,:]|too|also|as well|\\d|\\p{Lu}))(?!\\s*,?\\s*to\\b)`, "giu"), false],
  // "Aapke liye Azithral", said to the husband who asked for one himself.
  [new RegExp(`${W}(?:aapke\\s+liye|आपके\\s+लिए)${E}`, "giu"), false],
  [new RegExp(`${W}(?:ungalukkum|unakkum|ungalukkaga|உங்களுக்கும்|உங்களுக்காக)${E}`, "giu"), false],
  [new RegExp(`${W}(?:ungalukku|unakku|உங்களுக்கு)${E}(?!.{0,40}(?:ezhudh|solr|solli|theri|puri|tharen|varum|எழுத|சொல்|தெரி|புரி))`, "giu"), false],
  // These need a verb of taking, because "aap bhi de dena" is about giving.
  [new RegExp(`${W}(?:aap|tum|आप|तुम)\\s+(?:bhi|भी|khud|खुद)${E}|${W}you\\s+(?:also|too|yourself)${E}|${W}(?:neengalum|neeyum|நீங்களும்|நீயும்)${E}`, "giu"), true],
  // "Mummy, aap Shelcal lo" speaks to her, and "mummy, aap ise raat ko dena" speaks to her about the child.
  [new RegExp(`${W}(?:(${LATIN})|(${HINDI})|(அம்மா|அப்பா|பாட்டி|தாத்தா))(?:\\s+(?:ji|जी))?[\\s,]+(?:aap|tum|you|neenga|आप|तुम|நீங்க)${E}`, "giu"), true],
];
const NAMED: [RegExp, boolean][] = [
  [new RegExp(`${W}(?:(${LATIN})(?:\\s*ji)?\\s+(?:ko|ke\\s+liye)|(${HINDI})(?:\\s*जी)?\\s+(?:को|के\\s+लिए))(?:\\s+(?:bhi|भी))?${E}`, "giu"), false],
  [new RegExp(`${W}(?:for|give(?:\\s+it)?(?:\\s+to)?|to)\\s+(?:(?:the|your|his|her|my|child['’]s|baby['’]s)\\s+)?(${LATIN})${E}(?!['’]s|-)`, "giu"), true],
  [new RegExp(`${W}(?:your|the|his|her)\\s+(${LATIN})\\s+(?:should|can|must|also|too|needs? to|has to|to)(?=.{0,25}\\b(?:take|have|use|start)\\b)`, "giu"), false],
  [new RegExp(`${W}(?:(${LATIN})(?:\\s*ji)?\\s+bhi|(${HINDI})\\s+भी)(?=.{0,60}${W}(?:le|lein|lenge|lega|legi|kha|khaye|लें|लेंगे|ले)${E})`, "giu"), false],
  // "Appavukkum", "husbandkku", "கணவருக்கும்".
  [new RegExp(`${W}(?:(${LATIN})[\\s-]*(?:v|n|r)?[ui]?kk?u(?:m|ga)?|(${TAMIL})க்கு(?:ம்|காக)?)${E}`, "giu"), false],
];
const THEM = new RegExp(`${W}(?:inko|unko|isko|usko|inhe|unhe|inke liye|unke liye|iske liye|uske liye|for (?:him|her|them)|give (?:him|her)|avanukku|avalukku|avarukku|avangalukku|इनको|उनको|इसको|उसको|इन्हें|उन्हें|इनके लिए|அவனுக்கு|அவளுக்கு|அவருக்கு|அவங்களுக்கு)${E}`, "giu");
const ALSO = new RegExp(`${W}(?:bhi|भी|too|also|as well)${E}|(?:kk?um|க்கும்|neengalum|நீங்களும்)$`, "iu");

const CALLED = new RegExp(`(?:^|[,;:।.]\\s*|${W}(?:bataiye|haan|namaste|hello|aaiye|बताइए|हां|हाँ|नमस्ते|आइए)\\s+)(${LATIN}|${HINDI})\\s+(?:ji|sahab|saab|sahib|जी|साहब)(?=\\s*(?:[,;.।?!]|$|(?:aap|आप)${E}))`, "giu");
/** Relations somebody is called by: "bhabhi ji, ..." and "भाई साहब, आप ...". */
export const calledBy = (text: string): Kin[] => [...text.matchAll(CALLED)].map((m) => kinOf(m[1])!).filter(Boolean);

/** Everybody a stretch of words orders something for, in the order said. */
export function recipients(text: string): For[] {
  const out: For[] = [];
  const add = (f: Omit<For, "also">, more = "") => {
    if (TOLD.test(text.slice(f.end)) || REFUSED.test(text.slice(0, f.start))) return;
    if (out.some((o) => o.start < f.end && f.start < o.end)) return;
    out.push({ ...f, also: ALSO.test(text.slice(f.start, f.end)) || ALSO.test(more) });
  };
  for (const m of text.matchAll(BOTH)) add({ kind: "both", start: m.index, end: m.index + m[0].length, after: true });
  for (const [re, needsVerb] of LISTENER)
    for (const m of text.matchAll(re)) {
      const lead = /^[,;:.\s]*(?:(?:and|also|then)\s+(?:one\s+)?)?/iu.exec(m[0])![0].length;
      const rest = clause(text.slice(m.index + m[0].length));
      if (needsVerb && (!TAKE.test(rest) || GIVE.test(rest))) continue;
      const kin = [...m].slice(1).find(Boolean);
      add({ kind: "listener", ...(kin && { kin: kinOf(tamilStem(kin)) }), start: m.index + lead, end: m.index + m[0].length, after: /^for/i.test(m[0].slice(lead)) });
    }
  for (const [re, after] of NAMED)
    for (const m of text.matchAll(re)) {
      const kin = kinOf([...m].slice(1).find(Boolean)!);
      if (kin) add({ kind: "kin", kin, start: m.index, end: m.index + m[0].length, after }, /^\s*(?:.{0,40}?\s)?(?:too|also|as well)(?=\s*(?:[.,;]|$))/i.exec(clause(text.slice(m.index + m[0].length)))?.[0]);
    }
  for (const m of text.matchAll(THEM)) add({ kind: "them", start: m.index, end: m.index + m[0].length, after: /^for/i.test(m[0]) });
  return out.sort((a, b) => a.start - b.start);
}
const tamilStem = (w: string) => ({ அம்மா: "amma", அப்பா: "appa", பாட்டி: "paatti", தாத்தா: "thatha" })[w] ?? w;
/** Up to where another person or order begins. */
const clause = (text: string) => text.split(/[.;!?।]|(?<![\p{L}\p{M}])(?:aur|and|but|lekin|phir|then|और|लेकिन|appuram|அப்புறம்)(?![\p{L}\p{M}])/iu)[0];

const JOIN = /(?<![\p{L}\p{M}])(?:aur|and|but|lekin|phir|then|plus|और|लेकिन|appuram|அப்புறம்)(?![\p{L}\p{M}])/iu;
const SPLIT = /[,;:|]/;
/** Between two medicines, whether the words belong to the one before: "Crocin for the child, Shelcal for yourself". */
export function goesWithLeft(left: string, who: For, right: string): boolean {
  const [a, b] = [JOIN.test(left) || SPLIT.test(left), JOIN.test(right) || SPLIT.test(right)];
  if (a !== b) return b;
  return a ? JOIN.test(right) : who.after;
}

/** Who the visit is about, as far as the words say. */
export type Patient = { kin: Set<Kin>; /** Brought or spoken for by somebody else. */ third: boolean; /** Speaks for themselves. */ self: boolean; child: boolean };

const OWN = new RegExp(`${W}(?:mera|meri|mere|hamara|hamari|hamare|my|our|en|enga|enoda|मेरा|मेरी|मेरे|என்|எங்க)\\s+(?:(?:\\d+|\\p{L}+)[\\s-]+){0,3}?(${LATIN}|${HINDI}|அம்மா|அப்பா|பையன்|பொண்ணு|குழந்தை|கணவர்|மனைவி|பாட்டி|தாத்தா)${E}`, "giu");
const ABOUT = new RegExp(`${W}(${LATIN}|${HINDI})(?:\\s*(?:ji|जी))?\\s+(?:ko|ka|ki|ke|has|is|was|hai|को|का|की|के|है|\\d)${E}`, "giu");
const CHILD = new RegExp(`${W}(${KIN.son[0]}|${KIN.daughter[0]}|${KIN.child[0]}|${KIN.son[1]}|${KIN.daughter[1]}|${KIN.child[1]})${E}`, "giu");
/** "Ammavukku" and "amma ku". */
const DATIVE = new RegExp(`${W}(${LATIN})[\\s-]*(?:v|n|r)?[ui]?kk?u${E}`, "giu");
const TAMIL_KIN = new RegExp(`${W}(${TAMIL})(?:க்கு)`, "gu");
const PRONOUN = new RegExp(`${W}(?:he|she|he's|she's|his|her|him|inko|unko|isko|usko|inhe|unhe|inki|inka|unki|unka|avan|aval|avar|avanga|avanukku|avalukku|avarukku)${E}`, "iu");
/** The people named in words about the patient. A speaker's label and "mummy, ..." name who is talking or listening. */
export function about(words: string): { kin: Kin[]; third: boolean } {
  const said = words.replace(/(^|[.\n]\s*)\p{L}[\p{L} .-]{0,20}:/gu, "$1");
  const found = [OWN, ABOUT, DATIVE, CHILD, TAMIL_KIN].flatMap((re) => [...said.matchAll(re)].map((m) => ({ அம்மா: "mother", அப்பா: "father", பையன்: "son", பொண்ணு: "daughter", குழந்தை: "child", கணவர்: "husband", மனைவி: "wife", பாட்டி: "grandmother", தாத்தா: "grandfather" })[m[1]] as Kin | undefined ?? kinOf(m[1]))).filter((k) => k !== undefined);
  return { kin: [...new Set(found)], third: found.length > 0 || PRONOUN.test(said) };
}

const YOUNG: Kin[] = ["son", "daughter", "child"];
/** A doctor calls any older woman "mataji" or "amma", whatever she is to the one who brought her. */
const ELDERS: Kin[][] = [["mother", "grandmother", "mother-in-law", "aunt"], ["father", "grandfather", "father-in-law", "uncle"], ["husband", "wife", "partner"], ["wife", "sister-in-law"], ["husband", "brother"]];
export const sameKin = (a: Kin, b: Kin) => a === b || (YOUNG.includes(a) && b === "child") || (YOUNG.includes(b) && a === "child") || ELDERS.some((g) => g.includes(a) && g.includes(b) && !(a === "husband" && b === "wife") && !(a === "wife" && b === "husband"));

export type Whose = "patient" | "other" | "unclear" | "both";
/** Whose each medicine is. `null` in means nobody was named, and that is the patient. `hasOwn` says another order already names the patient. */
export function whose(orders: (For | null)[], patient: Patient, hasOwn = false): Whose[] {
  const isPatient = (k: Kin) => [...patient.kin].some((p) => sameKin(p, k));
  const known = patient.kin.size > 0;
  const firstKin = orders.find((o) => o?.kind === "kin" && !o.also)?.kin;
  const others = (o: For | null) => orders.filter((x) => x !== o);
  const out = orders.map((o): Whose => {
    if (!o || o.kind === "them") return "patient";
    if (o.kind === "both") return "both";
    if (o.kind === "listener") {
      // "Beta, aap ye lena" is said to a daughter too.
      if (o.kin && (isPatient(o.kin) || (YOUNG.includes(o.kin) && (patient.child || YOUNG.some((k) => patient.kin.has(k)))))) return "patient";
      if (known || patient.third || patient.child) return "other";
      return !patient.self && others(o).some((x) => x?.kind === "them" || (x?.kind === "kin" && !x.also)) ? "other" : "patient";
    }
    const kin = o.kin!;
    if (kin === "outsider") return "other";
    if (known) return isPatient(kin) ? "patient" : "other";
    if (patient.child) return YOUNG.includes(kin) && !o.also ? "patient" : "other";
    if (patient.self || o.also) return "other";
    // Nobody has said who the patient is. A child named in an order is taken to be the one, and so is the first person named.
    if (YOUNG.includes(kin)) return "patient";
    if (firstKin && YOUNG.includes(firstKin)) return "other";
    if (others(o).some((x) => !x || x.kind === "listener")) return "unclear";
    return firstKin && sameKin(firstKin, kin) ? "patient" : "other";
  });
  // "Beti ko ..., bete ko ...": both were brought, and the page is for the first.
  const first = orders.find((o, i) => o?.kind === "kin" && out[i] === "patient")?.kin;
  for (const [i, o] of orders.entries()) if (first && o?.kind === "kin" && out[i] === "patient" && !sameKin(first, o.kin!)) out[i] = "unclear";
  // When nothing is left for the patient, the guess about who that is may be wrong, so the doctor is asked.
  return hasOwn || out.includes("patient") || out.includes("both") ? out : out.map((w, i) => (w === "other" && orders[i]?.kind === "kin" && !orders[i]!.also && orders[i]!.kin !== "outsider" ? "unclear" : w));
}
/** "Husband ko bhi de dena", with no medicine in it, hands on the order before it. */
export const handsOn = (text: string) => TAKE.test(text) || GIVE.test(text);
