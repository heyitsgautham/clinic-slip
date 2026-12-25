// Words, scripts, sounds and numbers. Everything keeps offsets into the original string.

/** Lower case, one spelling for Hindi signs that vary between keyboards. Never use its length as an offset. */
export function fold(word: string): string {
  let done = folded.get(word);
  if (done === undefined) {
    // The same few thousand words come back on every build. The limit only guards against a very long visit.
    if (folded.size > 20_000) folded.clear();
    folded.set(word, (done = foldAnew(word)));
  }
  return done;
}
const folded = new Map<string, string>();
function foldAnew(word: string): string {
  return word
    .normalize("NFKD")
    .replace(/[\u093C\u0300-\u036F\u200B-\u200D]/g, "")
    .replace(/\u0901/g, "\u0902")
    .normalize("NFC")
    .toLowerCase()
    // "சாப்பாட்டுக்குப் பிறகு": Tamil doubles the next word's first sound onto the end of this one.
    .replace(/(க்கு|ற்கு|ட்டு|ட்ட)(?:க்|ச்|த்|ப்)$/, "$1");
}

const list = (s: string) => s.trim().split(/\s+/);

// ---------- Numbers ----------

const NUMBER_WORDS: Record<string, string> = {
  "0": "zero oh shunya sifar शून्य சைபர்",
  "1": "one ek एक oru onnu onru ondru ஒரு ஒன்று ஒண்ணு",
  "2": "two do दो rendu irandu randu இரண்டு ரெண்டு",
  "3": "three teen tin तीन moonu munu moondru muunu மூன்று மூணு",
  "4": "four char chaar चार naalu nalu naangu நான்கு நாலு",
  "5": "five paanch panch paach पांच पाच anju ainthu aindhu anji ஐந்து அஞ்சு",
  "6": "six chhe chhah che chhai chah छह छः छे छै छ aaru ஆறு",
  "7": "seven saat sat सात ezhu yezhu elu ஏழு",
  "8": "eight aath aat ath आठ ettu எட்டு",
  "9": "nine nau नौ ombadhu onbathu ombathu ஒன்பது ஒம்பது",
  "10": "ten das dus दस pathu paththu patthu பத்து",
  "11": "eleven gyarah gyaarah ग्यारह padhinonnu pathinonnu padhinondru padhinoru பதினொன்று பதினொண்ணு பதினோரு",
  "12": "twelve barah baarah बारह pannendu panirendu pannirandu panirandu பன்னிரண்டு பன்னெண்டு",
  "13": "thirteen terah तेरह padhimoonu pathimoonu padhinmoonu padhimoondru பதிமூன்று பதிமூணு",
  "14": "fourteen chaudah चौदह pathinaalu padhinaalu padhinaangu பதினான்கு பதினாலு",
  "15": "fifteen pandrah pandra पंद्रह पन्द्रह pathinanju padhinanju padhinaindhu pathinaindhu பதினைந்து பதினஞ்சு பதினைஞ்சு",
  "16": "sixteen solah सोलह padhinaaru pathinaaru பதினாறு",
  "17": "seventeen satrah सत्रह padhinezhu pathinezhu பதினேழு",
  "18": "eighteen atharah athaarah अठारह padhinettu pathinettu பதினெட்டு",
  "19": "nineteen unnis उन्नीस pathombodhu pathonbadhu pathombadhu பத்தொன்பது பத்தொம்பது",
  "20": "twenty bees bis बीस irubadhu irubathu இருபது இருவது iruvadhu",
  "21": "ikkis इक्कीस ikees ikkees",
  "22": "bais बाईस baees",
  "23": "teis तेईस teyis taees",
  "24": "chaubis चौबीस chaubees",
  "25": "pachees pachchees pacchis pachis पच्चीस irubathanju pachchis",
  "28": "atthais अट्ठाईस atthaees athais अठ्ठाईस अठाईस",
  "30": "thirty tees तीस muppadhu muppathu முப்பது",
  "35": "paintees पैंतीस paintis पेंतीस",
  "40": "forty fourty chalis chaalis चालीस naarpadhu narpathu நாற்பது நாப்பது naappadhu naapadhu",
  "45": "paintalis पैंतालीस paintaalis पेंतालीस",
  "50": "fifty pachas pachaas पचास ambadhu aimbadhu aimbathu ஐம்பது அம்பது ambathu",
  "60": "sixty साठ arubadhu அறுபது அறுவது arubathu aruvadhu",
  "70": "seventy sattar सत्तर எழுபது எழுவது ezhubadhu ezhubathu ezhuvadhu elubadhu",
  "75": "pachhattar pachattar पचहत्तर pichattar पिचहत्तर",
  "80": "eighty assi अस्सी enbadhu எண்பது எம்பது embadhu enbathu",
  "90": "ninety nabbe नब्बे தொண்ணூறு தொன்னூறு thonnooru thonnuru",
  "26": "छब्बीस chhabbis chhabbees chabbis",
  "27": "सत्ताईस sattais sattaees satais",
  "29": "उनतीस untis untees unatis unnatis उन्तीस उनत्तीस",
  "31": "इकतीस iktis ikattis iktees इकत्तीस",
  "32": "बत्तीस battis battees",
  "33": "तैंतीस taintis taintees tentis तेंतीस",
  "34": "चौंतीस chauntis chauntees chautis चौतीस",
  "36": "छत्तीस chhattis chhattees chattis",
  "37": "सैंतीस saintis saintees सेंतीस",
  "38": "अड़तीस adtis adtees artis अडतीस",
  "39": "उनतालीस untalis untaalis unchalis उनचालीस उन्तालीस",
  "41": "इकतालीस iktalis iktaalis",
  "42": "बयालीस bayalis bayaalis बियालीस",
  "43": "तैंतालीस taintalis taintaalis tetalis तेतालीस तैतालीस",
  "44": "चौवालीस चवालीस chavalis chauvalis chawalis",
  "46": "छियालीस chhiyalis chiyalis छयालीस",
  "47": "सैंतालीस saintalis saintaalis",
  "48": "अड़तालीस adtalis adtaalis artalis",
  "49": "उनचास unchas unchaas उनंचास",
  "51": "इक्यावन ikyavan ikkyavan ikyawan इक्कावन",
  "52": "बावन bavan bawan baavan",
  "53": "तिरपन tirpan tirepan trepan तिरेपन",
  "54": "चौवन chauvan chauwan chavvan",
  "55": "पचपन pachpan",
  "56": "छप्पन chhappan chappan",
  "57": "सत्तावन sattavan sattawan",
  "58": "अट्ठावन अठावन atthavan athavan atthawan",
  "59": "उनसठ unsath unsatth",
  "61": "इकसठ iksath iksatth",
  "62": "बासठ basath baasath",
  "63": "तिरसठ tirsath tiresath तिरेसठ",
  "64": "चौंसठ chausath chaunsath चौसठ",
  "65": "पैंसठ painsath",
  "66": "छियासठ chhiyasath chiyasath छाछठ",
  "67": "सड़सठ sadsath sarsath",
  "68": "अड़सठ adsath arsath",
  "69": "उनहत्तर unhattar unhatar",
  "71": "इकहत्तर ikhattar ikahattar",
  "72": "बहत्तर bahattar",
  "73": "तिहत्तर tihattar",
  "74": "चौहत्तर chauhattar",
  "76": "छिहत्तर chhihattar chihattar छियत्तर",
  "77": "सतहत्तर satattar sathattar सतत्तर",
  "78": "अठहत्तर athattar athhattar",
  "79": "उन्यासी unasi unyasi उनासी",
  "81": "इक्यासी ikyasi ikyaasi",
  "82": "बयासी bayasi",
  "83": "तिरासी tirasi",
  "84": "चौरासी chaurasi",
  "85": "पचासी pachasi pachaasi",
  "86": "छियासी chhiyasi chiyasi",
  "87": "सत्तासी sattasi satasi सतासी",
  "88": "अट्ठासी atthasi athasi अठासी",
  "89": "नवासी navasi नौवासी",
  "91": "इक्यानवे ikyanve ikyanave इक्यानबे",
  "92": "बानवे banve banave बानबे",
  "93": "तिरानवे tiranve tiranave तिरानबे",
  "94": "चौरानवे chauranve chauranave चौरानबे",
  "95": "पचानवे pachanve pachanave पंचानवे पचानबे",
  "96": "छियानवे chhiyanve chiyanve छियानबे",
  "97": "सत्तानवे sattanve sattanave सत्तानबे",
  "98": "अट्ठानवे atthanve athanve अट्ठानबे अठानवे",
  "99": "निन्यानवे ninyanve ninyanave निन्यानबे",
  "0.5": "half aadha aadhi aadhe adha adhi आधा आधी आधे arai ara அரை paadhi paathi பாதி",
  "1.5": "dedh derh डेढ onnarai ondrarai ஒன்றரை",
  "2.5": "dhai dhaai adhai ढाई अढाई rendarai இரண்டரை",
  "0.75": "pauna पौना paun पौन mukkaal முக்கால்",
  "0.25": "quarter chauthai चौथाई",
};
const WORD_VALUE = new Map<string, number>();
for (const [n, words] of Object.entries(NUMBER_WORDS)) for (const w of list(words)) WORD_VALUE.set(fold(w), Number(n));

/**
 * English words the listeners write in Hindi or Tamil script, read as the English word.
 * "सेवन" is left out because it also means "intake", and "एट" because it also means "at".
 */
const ENGLISH_IN_HINDI: Record<string, string> = {
  one: "वन", two: "टू", three: "थ्री", four: "फोर", five: "फाइव फाईव", six: "सिक्स", seven: "सेवेन", nine: "नाइन नाईन", ten: "टेन", eleven: "इलेवन", twelve: "ट्वेल्व", fifteen: "फिफ्टीन", twenty: "ट्वेंटी ट्वेन्टी", thirty: "थर्टी", forty: "फोर्टी फॉर्टी", fifty: "फिफ्टी", sixty: "सिक्सटी", seventy: "सेवंटी सेवेंटी", eighty: "एटी एट्टी", ninety: "नाइंटी नाइन्टी", hundred: "हंड्रेड हन्ड्रेड", thousand: "थाउजेंड थाउजैंड", point: "पॉइंट पॉइन्ट प्वाइंट पॉइण्ट", half: "हाफ",
  times: "टाइम्स टाइम", once: "वन्स", twice: "ट्वाइस", thrice: "थ्राइस", daily: "डेली டெய்லி", day: "डे", days: "डेज डेस", week: "वीक", weeks: "वीक्स", weekly: "वीकली", month: "मंथ", months: "मंथ्स", monthly: "मंथली", every: "एवरी", hours: "आवर्स आर्स", alternate: "अल्टरनेट ऑल्टरनेट",
  morning: "मॉर्निंग மார்னிங்", evening: "इवनिंग ஈவ்னிங்", night: "नाईट नाइट நைட் நைட்டு", tablet: "டேப்லெட் டேப்லட்", afternoon: "आफ्टरनून", bedtime: "बेडटाइम", after: "आफ्टर", before: "बिफोर", with: "विद विथ", food: "फूड", meal: "मील", meals: "मील्स", empty: "एम्प्टी", stomach: "स्टमक", breakfast: "ब्रेकफास्ट", lunch: "लंच", dinner: "डिनर",
  start: "स्टार्ट", stop: "स्टॉप", continue: "कंटिन्यू", no: "नो", not: "नॉट", left: "लेफ्ट", right: "राइट", both: "बोथ", if: "इफ", needed: "नीडेड", only: "ओनली", od: "ओडी", bd: "बीडी", tds: "टीडीएस", hs: "एचएस", sos: "एसओएस", mg: "मिलग्राम मिलग्राम्स", mcg: "एमसीजी", ml: "एमएल", syrup: "सीरप", allergy: "एलर्जी",
};
const IN_ENGLISH = new Map(Object.entries(ENGLISH_IN_HINDI).flatMap(([en, words]) => list(words).map((w) => [fold(w), en] as const)));

const HUNDRED = new Set(list("hundred sau सौ nooru நூறு noothi").map(fold));
const THOUSAND = new Set(list("thousand hazaar hazar हजार aayiram ஆயிரம் k").map(fold));
const LAKH = new Set(list("lakh lac lakhs लाख").map(fold));
const TAMIL_HUNDREDS: Record<string, number> = { ainooru: 500, ainoothi: 500, arunooru: 600, arunoothi: 600, irunooru: 200, irunoothi: 200, "ஐநூறு": 500, "அறுநூறு": 600, "இருநூறு": 200 };
/** "நூத்தி", "எண்பத்தி", "ஆயிரத்து": the form a Tamil number takes when another follows. "எண்பத்தி நாலு" is 84, and never 4. */
const TAMIL_JOINED = new Map<string, number>();
for (const [value, tamil, roman] of [
  [20, "இருபத் இருவத்", "iruba iruva"], [30, "முப்பத்", "muppa mupa"], [40, "நாற்பத் நாப்பத்", "naarpa naapa naappa narpa"], [50, "ஐம்பத் அம்பத்", "aimba amba aimpa ampa"], [60, "அறுபத் அறுவத்", "aruba aruva"], [70, "எழுபத் எழுவத்", "ezhuba eluba ezhuva eluva"], [80, "எண்பத்", "enba emba enpa"], [90, "தொண்ணூத் தொண்ணூற்", "thonnoo thonnu"],
  [100, "நூத் நூற்", "noo nu"], [200, "இருநூத் இருநூற்", "irunoo irunu"], [300, "முன்னூத் முன்னூற் முந்நூற் முந்நூத்", "munnoo munnu"], [400, "நானூத் நானூற்", "naanoo nanoo"], [500, "ஐநூத் ஐநூற் ஐந்நூற் ஐந்நூத்", "ainoo ainu"], [600, "அறுநூத் அறுநூற்", "arunoo arunu"], [700, "எழுநூத் எழுநூற்", "ezhunoo elunoo"], [800, "எண்ணூத் எண்ணூற்", "ennoo ennu"], [900, "தொள்ளாயிரத்", "thollaayira thollayira"],
  [1000, "ஆயிரத்", "aayira ayira"], [2000, "இரண்டாயிரத் ரெண்டாயிரத்", "rendaayira irandaayira"], [5000, "ஐயாயிரத் அஞ்சாயிரத்", "anjaayira aiyaayira"],
] as const) {
  // "நூற்" takes "றி" after it, and "நூத்" takes "தி".
  for (const w of list(tamil)) for (const end of w.endsWith("ற்") ? ["றி", "றின்", "று"] : ["தி", "து"]) TAMIL_JOINED.set(fold(w + end), value);
  for (const w of list(roman)) for (const end of ["thi", "ththi", "tthi", "ti", "tti", "thu", "ththu", "tthu", "ttu", "tri"]) if (!(w === "nu" && (end.length < 3 || end === "tri"))) TAMIL_JOINED.set(fold(w + end), value);
}
/** "இருபத்தைந்து", "எழுபத்தஞ்சு", "irubathanju": twenty to ninety-nine as one word, the way it is written and the way it is said. */
const TAMIL_UNITS: [number, string, string][] = [
  [1, "ொன்று ொண்ணு ோரு", "onnu ondru onru"], [2, "ிரண்டு ிரெண்டு ுரண்டு", "irendu irandu rendu"], [3, "ுமூன்று ிமூன்று ிமூணு ுமூணு", "imoonu umoondru imoondru"], [4, "ுநான்கு ிநான்கு ிநாலு ுநாலு", "inaalu unaangu inaangu inalu"],
  [5, "ைந்து ஞ்சு ைஞ்சு ியஞ்சு ியைந்து", "anju ainthu aindhu"], [6, "ாறு ியாறு", "aaru"], [7, "ேழு ியேழு", "ezhu"], [8, "ெட்டு ியெட்டு", "ettu"], [9, "ொன்பது ொம்பது ியொன்பது ியொம்பது", "ombadhu onbathu ombathu onbadhu"],
];
for (const [value, tamil, roman] of [
  [20, "இருபத்த இருவத்த", "iruba iruva"], [30, "முப்பத்த", "muppa mupa"], [40, "நாற்பத்த நாப்பத்த", "naarpa naapa naappa narpa"], [50, "ஐம்பத்த அம்பத்த", "aimba amba aimpa ampa"], [60, "அறுபத்த அறுவத்த", "aruba aruva"], [70, "எழுபத்த எழுவத்த", "ezhuba ezhuva eluba"], [80, "எண்பத்த எம்பத்த", "enba emba"], [90, "தொண்ணூற்ற தொண்ணூத்த தொன்னூத்த", "thonnoo thonnu"],
] as const)
  for (const [unit, ends, said] of TAMIL_UNITS) {
    for (const w of list(tamil)) for (const end of list(ends)) WORD_VALUE.set(fold(w + end), value + unit);
    for (const w of list(roman)) for (const mid of ["th", "tth", "thth", "dh"]) for (const end of list(said)) WORD_VALUE.set(fold(w + mid + end), value + unit);
  }
Object.assign(TAMIL_HUNDREDS, Object.fromEntries(([[300, "munnooru முன்னூறு முந்நூறு"], [400, "naanooru நானூறு"], [500, "ஐந்நூறு"], [700, "ezhunooru elunooru எழுநூறு"], [800, "ennooru எண்ணூறு"], [900, "thollaayiram thollayiram தொள்ளாயிரம்"]] as const).flatMap(([n, words]) => list(words).map((w) => [fold(w), n]))));

const FOURTHS = new Set(list("fourth fourths quarter quarters chauthai चौथाई").map(fold));
const FOURTH_OF_TIME = new Set(list("hourly hrly hour hours day days week weeks").map(fold));
const PLUS_HALF = new Set(list("saadhe sadhe saade sade साढे").map(fold));
const MINUS_QUARTER = new Set(list("paune पौने").map(fold));
const PLUS_QUARTER = new Set(list("sawa sava सवा").map(fold));

const AND = new Set(list("and aur और").map(fold));
const SLOT_WORD = new Set(list("morning noon afternoon evening night bedtime subah dopahar shaam raat सुबह दोपहर शाम रात kaalai madhiyam maalai iravu காலை மதியம் மாலை இரவு").map(fold));

/** "kar do", "likh do": here "do" is give, not two. "do not" is English. */
const GIVE_BEFORE = new Set(list("kar karr likh de rehne rahne hata chhod chod bata dikha laga band de rakh rok badha ghata mat chalne jaane rukne कर लिख दे रहने हटा छोड बता दिखा लगा रख रोक बढा घटा बंद मत चलने जाने to can will should could").map(fold));
const DO_AFTER = new Set(list("not it this that you we i the nt n't your").map(fold));

export type Token = {
  /** Folded word, or a plain number such as "2.5". */
  c: string;
  start: number;
  end: number;
  n?: number;
  /** The number was spoken as words. */
  spoken?: boolean;
};

type Raw = { w: string; f: string; start: number; end: number };

const DIGITS: [RegExp, number][] = [
  [/[\u0966-\u096F]/g, 0x0966],
  [/[\u0BE6-\u0BEF]/g, 0x0be6],
];
function latinDigits(text: string): string {
  let t = text;
  for (const [re, base] of DIGITS) t = t.replace(re, (d) => String(d.charCodeAt(0) - base));
  return t;
}

/**
 * Gemini sometimes drops the clock into its text, as in "सुबह 00:04 एक", "00:03:00" or "200:15" for "2" and a stamp.
 * Each one starts at zero minutes, because the app sends seconds of sound. A spoken "8:30" is not touched.
 */
const STAMP = /(?:(?<![\d:])0?0|(?<=\d)00):\d{2}(?::\d{2})?(?:\.\d{1,3})?(?:_\d+)?(?!\d):?/g;
/** Blanks the stamps and keeps every other character where it was. */
export const blankStamps = (text: string) => text.replace(STAMP, (m) => " ".repeat(m.length));
/** Takes the stamps out for good, before the words are stored. */
export const removeStamps = (text: string) => (text.search(STAMP) < 0 ? text : blankStamps(text).replace(/[ \t]{2,}/g, " ").replace(/ +([,.?!।])/g, "$1").trim());

/** One listener writes "TabletTelma" for "Tablet Telma". The capital shows where the name begins. */
const GLUED = /^([Tt]ablets?|TABLETS?|[Tt]ab|TAB|[Cc]apsules?|CAPSULES?|[Cc]ap|CAP|[Ss]yrup|SYRUP|[Ss]yp|SYP|[Ii]njection|INJECTION|[Ii]nj|INJ)(?=\p{Lu}\p{Ll})/u;

function rawTokens(text: string): Raw[] {
  const out: Raw[] = [];
  const t = blankStamps(latinDigits(text));
  // A clock time such as 8:30 is one token and never a number.
  const re = /\d{1,2}(?::\d{2}){1,2}(?!\d)|\d+(?:,\d{2,3})*(?:\.\d+)?|\.\d+|[½¼¾]|[\p{L}\p{M}]+(?:['’][\p{L}]+)?|[^\s\p{L}\p{M}\d]/gu;
  const add = (w: string, start: number) => out.push({ w, f: IN_ENGLISH.get(fold(w)) ?? fold(w), start, end: start + w.length });
  for (let m = re.exec(t); m; m = re.exec(t)) {
    const glued = GLUED.exec(m[0]);
    if (glued) add(glued[1], m.index);
    add(m[0].slice(glued?.[1].length ?? 0), m.index + (glued?.[1].length ?? 0));
  }
  // "B.D." and "t. d. s" are one word.
  const joined: Raw[] = [];
  for (let i = 0; i < out.length; i++) {
    let j = i;
    let letters = "";
    while (out[j] && /^[a-z]$/.test(out[j].f) && out[j + 1]?.w === ".") {
      letters += out[j].f;
      j += 2;
    }
    if (letters && out[j] && /^[a-z]$/.test(out[j].f) && letters.length < 3) letters += out[j++].f;
    if (letters.length >= 2) {
      joined.push({ w: letters, f: letters, start: out[i].start, end: out[j - 1].end });
      i = j - 1;
    } else joined.push(out[i]);
  }
  return joined;
}

const small = (r: Raw | undefined): number | null => {
  if (!r) return null;
  if (r.w.includes(":")) return null;
  if (/^\d|^\.\d/.test(r.w)) return Number(r.w.replace(/,/g, ""));
  return WORD_VALUE.get(r.f) ?? null;
};
const isWordNumber = (r: Raw | undefined) => !!r && WORD_VALUE.has(r.f);

/** "Telma eighty, one month" is 80 and then one month. "Twenty one days" is 21. */
const ONE_OF = new Set(list("day week month year tablet capsule spoon teaspoon puff drop unit sachet time hour").map(fold));
const startsNext = (t: Raw[], i: number) => t[i]?.f === "one" && !!t[i + 1] && ONE_OF.has(t[i + 1].f);

const SIXTY_WHAT = new Set(list("saal sal baras varsh kilo kg mg mcg unit units").map(fold));
const AFTER_COUNT = new Set(list("day days din dino दिन दिनों naal naatkal நாள் நாட்கள் week weeks hafte hafta हफ्ते हफ्ता vaaram month months mahine mahina महीने महीना maasam times time baar bar बार velai vela வேளை").map(fold));
const POINT = new Set(list("point dot dashamlav dasamlav दशमलव pulli புள்ளி").map(fold));

/** Reads one number at i, with any spoken decimal, as in "two hundred twenty eight point five". */
function readNumber(t: Raw[], i: number): { value: number; next: number } | null {
  const n = readWhole(t, i);
  if (!n || !Number.isInteger(n.value) || !t[n.next] || !POINT.has(t[n.next].f) || !isDigit(t[n.next + 1])) return n;
  return point(t, n.next, n.value);
}

/** A half, a quarter or three quarters at i. In words only after "and", so "ek aadhi" stays two numbers. */
function partAt(t: Raw[], i: number, words: boolean): { value: number; next: number } | null {
  const r = t[i];
  if (!r) return null;
  const glyph = ({ "½": 0.5, "¼": 0.25, "¾": 0.75 } as Record<string, number>)[r.w];
  if (glyph) return { value: glyph, next: i + 1 };
  if ((r.w === "1" || r.w === "3") && t[i + 1]?.w === "/" && (t[i + 2]?.w === "2" || t[i + 2]?.w === "4") && Number(r.w) < Number(t[i + 2].w)) return { value: Number(r.w) / Number(t[i + 2].w), next: i + 3 };
  if (!words) return null;
  const v = small(r);
  if ((v === 1 || v === 3) && t[i + 1] && FOURTHS.has(t[i + 1].f)) return { value: v / 4, next: i + 2 };
  return v === 0.5 || v === 0.25 || v === 0.75 ? { value: v, next: i + 1 } : null;
}

function readWhole(t: Raw[], i: number): { value: number; next: number } | null {
  const r = t[i];
  if (!r) return null;
  if (r.w === "½") return { value: 0.5, next: i + 1 };
  if (r.w === "¼") return { value: 0.25, next: i + 1 };
  if (r.w === "¾") return { value: 0.75, next: i + 1 };
  if (POINT.has(r.f) && isDigit(t[i + 1])) return point(t, i, 0);
  if (PLUS_HALF.has(r.f) || MINUS_QUARTER.has(r.f) || PLUS_QUARTER.has(r.f)) {
    const base = small(t[i + 1]);
    const add = PLUS_HALF.has(r.f) ? 0.5 : PLUS_QUARTER.has(r.f) ? 0.25 : -0.25;
    // "Sawa sau" is 125.
    if (base === null) return PLUS_QUARTER.has(r.f) ? (t[i + 1] && HUNDRED.has(t[i + 1].f) ? { value: 125, next: i + 2 } : { value: 1.25, next: i + 1 }) : null;
    if (t[i + 2] && HUNDRED.has(t[i + 2].f)) return { value: (base + add) * 100, next: i + 3 };
    return { value: base + add, next: i + 2 };
  }
  const joined = TAMIL_JOINED.get(r.f);
  if (joined !== undefined && !WORD_VALUE.has(r.f)) {
    const room = joined >= 1000 ? 1000 : joined >= 100 ? 100 : 10;
    const rest = room === 10 ? { value: small(t[i + 1]) ?? 0, next: i + 2 } : readWhole(t, i + 1);
    if (rest && rest.value >= 1 && rest.value < room && Number.isInteger(rest.value)) return { value: joined + rest.value, next: rest.next };
    return { value: joined, next: i + 1 };
  }
  if (TAMIL_HUNDREDS[r.f]) {
    const rest = small(t[i + 1]);
    return rest !== null && isWordNumber(t[i + 1]) && rest < 100 && rest >= 10 ? { value: TAMIL_HUNDREDS[r.f] + rest, next: i + 2 } : { value: TAMIL_HUNDREDS[r.f], next: i + 1 };
  }
  if (HUNDRED.has(r.f) && r.f !== fold("noothi")) return { value: 100, next: i + 1 };
  if (THOUSAND.has(r.f) && r.f !== "k") return { value: 1000, next: i + 1 };
  if ((r.f === fold("do") || r.f === fold("दो")) && ((t[i - 1] && GIVE_BEFORE.has(t[i - 1].f)) || (t[i + 1] && DO_AFTER.has(t[i + 1].f)))) return null;
  // "Saath" is "with", as in "khane ke saath". Before years or a unit it is sixty.
  if ((r.f === "saath" || r.f === "sath") && t[i + 1] && SIXTY_WHAT.has(t[i + 1].f)) return { value: 60, next: i + 1 };
  const first = small(r);
  if (first === null) return null;
  // "Three fourth tablet", "one fourth", "teen chauthai". Not "one fourth hourly".
  if ((first === 1 || first === 3) && t[i + 1] && FOURTHS.has(t[i + 1].f) && !(t[i + 2] && FOURTH_OF_TIME.has(t[i + 2].f))) return { value: first / 4, next: i + 2 };
  let value = first;
  let next = i + 1;
  const spoken = isWordNumber(r);

  // 1/2 and 2 1/2
  if (!spoken && t[next]?.w === "/" && ["2", "4"].includes(t[next + 1]?.w ?? "") && [1, 3].includes(first) && first < Number(t[next + 1].w) && t[next].start === r.end)
    return { value: first / Number(t[next + 1].w), next: next + 2 };
  // "1 1/2", "1 1/4", "1 ½", "1 and 1/2", "1 & ¾", "one and a quarter": a whole and a part are one amount.
  if (Number.isInteger(first) && first >= 1 && first < 10) {
    const joined = AND.has(t[next]?.f ?? "") || t[next]?.w === "&" || t[next]?.w === "+";
    const at = joined ? next + (t[next + 1]?.f === "a" ? 2 : 1) : next;
    const part = joined || !spoken ? partAt(t, at, joined) : null;
    // "Morning 1 and 1/2 at night" is one in the morning and a half at night.
    const split = joined && part && SLOT_WORD.has(t[i - 1]?.f ?? "") && SLOT_WORD.has(t[part.next]?.f === "at" || t[part.next]?.f === "in" ? "night" : (t[part.next]?.f ?? ""));
    // "Amlong 5 1/2-0-1/2": the 5 is how strong it is, and the half opens the pattern.
    const opens = !joined && first > 3 && part && /^[-–—+]$/.test(t[part.next]?.w ?? "");
    if (part && !split && !opens) return { value: first + part.value, next: part.next };
  }

  if (t[next] && HUNDRED.has(t[next].f)) {
    value *= 100;
    next++;
    if (t[next]?.f === "and") next++;
    const rest = twoDigits(t, next);
    if (rest) return { value: value + rest.value, next: rest.next };
    if (t[next - 1]?.f === "and") next--;
  } else if (spoken && first >= 1 && first <= 9 && Number.isInteger(first)) {
    // "six fifty" and "chhe pachas" mean 650. "six five zero" means 650.
    const rest = twoDigits(t, next);
    // "एक दस दिन" is one, for ten days. A count before a length or a rate stays apart.
    const apart = rest && t[rest.next] && AFTER_COUNT.has(t[rest.next].f);
    if (rest && !apart && rest.value >= 10 && isWordNumber(t[next])) return { value: value * 100 + rest.value, next: rest.next };
    let digits = String(first);
    let j = next;
    while (isWordNumber(t[j]) && (small(t[j]) ?? 10) < 10 && Number.isInteger(small(t[j]))) digits += String(small(t[j++]));
    if (digits.length >= 3 && !/^[012]0[012]$/.test(digits) && !/^[01]{3}$/.test(digits)) return { value: Number(digits), next: j };
  } else if (spoken && first >= 20 && first % 10 === 0) {
    const unit = small(t[next]);
    if (unit !== null && !startsNext(t, next) && isWordNumber(t[next]) && unit >= 1 && unit <= 9 && /^[a-z]+$/.test(r.f) && ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine"].includes(t[next].f)) {
      value += unit;
      next++;
    }
  }
  if (t[next] && THOUSAND.has(t[next].f) && !(t[next].f === "k" && t[next].start !== t[next - 1].end)) return { value: value * 1000, next: next + 1 };
  if (t[next] && LAKH.has(t[next].f)) return { value: value * 100000, next: next + 1 };
  return { value, next };
}

const isDigit = (r: Raw | undefined) => {
  const v = small(r);
  return v !== null && Number.isInteger(v) && v >= 0;
};
function point(t: Raw[], at: number, whole: number) {
  let j = at + 1;
  let frac = "";
  while (isDigit(t[j]) && (frac === "" || (small(t[j]) ?? 10) < 10)) {
    frac += String(small(t[j++]));
    if (/^\d/.test(t[j - 1].w)) break;
  }
  return { value: Number(`${whole}.${frac}`), next: j };
}
function twoDigits(t: Raw[], i: number): { value: number; next: number } | null {
  const a = small(t[i]);
  if (a === null || a >= 100 || !Number.isInteger(a) || a < 1) return null;
  const b = small(t[i + 1]);
  if (isWordNumber(t[i]) && a >= 20 && a % 10 === 0 && b !== null && b >= 1 && b <= 9 && !startsNext(t, i + 1) && isWordNumber(t[i + 1]) && /^[a-z]/.test(t[i + 1].f) && !["do", "teen", "char", "ek"].includes(t[i + 1].f)) return { value: a + b, next: i + 2 };
  return { value: a, next: i + 1 };
}

/** Words with every spoken number turned into digits, still tied to where they were said. */
export function tokens(text: string): Token[] {
  const raw = rawTokens(text);
  const out: Token[] = [];
  for (let i = 0; i < raw.length; ) {
    const n = readNumber(raw, i);
    if (n) {
      out.push({ c: String(Math.round(n.value * 10000) / 10000), n: n.value, start: raw[i].start, end: raw[n.next - 1].end, spoken: !/^[\d.½¼¾]/.test(raw[i].w) });
      i = n.next;
    } else {
      out.push({ c: raw[i].f, start: raw[i].start, end: raw[i].end });
      i++;
    }
  }
  return out;
}

const DROP = new Set([",", ";", ":", "!", '"', "'", "(", ")", "[", "]", "“", "”", "‘", "’", "…", "."]);
/** One line of folded words with single spaces, padded with a space at each end. */
export function plain(text: string): string {
  return ` ${tokens(text)
    .filter((t) => !DROP.has(t.c))
    .map((t) => t.c)
    .join(" ")} `;
}

/** Folds the words of a pattern and leaves its escapes alone. Lower case turns `\\S` into `\\s`, which matches the opposite. */
export const foldPattern = (pattern: string) => pattern.split("|").map((p) => p.split(/(\\[A-Za-z])/).map((x, i) => (i % 2 ? x : fold(x))).join("")).join("|");

const cache = new Map<string, RegExp>();
/** Finds whole words in `plain` text. Word boundaries are spaces, so it works in every script. */
export function find(s: string, alternatives: string): RegExpExecArray | null {
  let re = cache.get(alternatives);
  if (!re) {
    re = new RegExp(`(?<= )(?:${foldPattern(alternatives)})(?= )`, "u");
    cache.set(alternatives, re);
  }
  return re.exec(s);
}

// ---------- Finding a quote in the stored text ----------

const wordChar = /[\p{L}\p{M}\p{N}]/u;
const edges = (text: string, start: number, end: number) => {
  const before = text[start - 1] ?? " ";
  const after = text[end] ?? " ";
  const inNumber = (/\d/.test(text[start] ?? "") && before === "." && /\d/.test(text[start - 2] ?? "")) || (/\d/.test(text[end - 1] ?? "") && after === "." && /\d/.test(text[end + 1] ?? ""));
  const digitThenUnit = /\d/.test(text[end - 1] ?? "") && /[\p{L}]/u.test(after);
  const unitAfterDigit = /[\p{L}]/u.test(text[start] ?? "") && /\d/.test(before);
  const glued = /(?:tablets?|tab|capsules?|cap|syrup|syp|injection|inj)$/i.test(text.slice(Math.max(0, start - 9), start)) && /\p{Lu}/u.test(text[start] ?? "");
  return !inNumber && (glued || !wordChar.test(before) || !wordChar.test(text[start] ?? " ") || unitAfterDigit) && (!wordChar.test(after) || !wordChar.test(text[end - 1] ?? " ") || digitThenUnit);
};

/** Every place the quote's words occur, ignoring case, spacing and punctuation, never ignoring a word or digit. */
export function locate(text: string, quote: string): { start: number; end: number }[] {
  const squeeze = (whole: string) => {
    const s = blankStamps(whole);
    const chars: string[] = [];
    const at: number[] = [];
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      const keep = wordChar.test(c) || "½¼¾%°".includes(c) || (/[.\-/+,]/.test(c) && /\d/.test(s[i - 1] ?? "") && /\d/.test(s[i + 1] ?? ""));
      if (keep) {
        chars.push(c.toLowerCase());
        at.push(i);
      }
    }
    return { s: chars.join(""), at };
  };
  const q = squeeze(quote).s;
  if (!q) return [];
  const t = squeeze(text);
  const out: { start: number; end: number }[] = [];
  for (let i = t.s.indexOf(q); i !== -1; i = t.s.indexOf(q, i + 1)) {
    const start = t.at[i];
    const end = t.at[i + q.length - 1] + 1;
    if (edges(text, start, end)) out.push({ start, end });
  }
  return out;
}

// ---------- Sound ----------

const DEV: Record<string, string> = {
  क: "k", ख: "k", ग: "g", घ: "g", ङ: "n", च: "ch", छ: "ch", ज: "j", झ: "j", ञ: "n", ट: "t", ठ: "t", ड: "d", ढ: "d", ण: "n", त: "t", थ: "t", द: "d", ध: "d", न: "n", प: "p", फ: "f", ब: "b", भ: "b", म: "m", य: "y", र: "r", ल: "l", व: "v", श: "s", ष: "s", स: "s", ह: "h", ळ: "l",
  अ: "a", आ: "a", इ: "i", ई: "i", उ: "u", ऊ: "u", ए: "e", ऐ: "e", ओ: "o", औ: "o", ऑ: "o", ऍ: "e", ऋ: "ri",
  "ा": "a", "ि": "i", "ी": "i", "ु": "u", "ू": "u", "े": "e", "ै": "e", "ो": "o", "ौ": "o", "ॉ": "o", "ॅ": "e", "ृ": "ri", "ं": "n", "ः": "", "्": "",
};
const TAM: Record<string, string> = {
  க: "k", ங: "n", ச: "s", ஞ: "n", ட: "t", ண: "n", த: "t", ந: "n", ப: "p", ம: "m", ய: "y", ர: "r", ல: "l", வ: "v", ழ: "l", ள: "l", ற: "r", ன: "n", ஜ: "j", ஷ: "s", ஸ: "s", ஹ: "h", ஃ: "",
  அ: "a", ஆ: "a", இ: "i", ஈ: "i", உ: "u", ஊ: "u", எ: "e", ஏ: "e", ஐ: "e", ஒ: "o", ஓ: "o", ஔ: "o",
  "ா": "a", "ி": "i", "ீ": "i", "ு": "u", "ூ": "u", "ெ": "e", "ே": "e", "ை": "e", "ொ": "o", "ோ": "o", "ௌ": "o", "்": "",
};
const CONSONANT = /[\u0915-\u0939\u0B95-\u0BB9]/;
const SIGN = /[\u093E-\u094D\u0BBE-\u0BCD]/;

/** Writes Hindi or Tamil script in Roman letters, for matching medicine names only. */
export function roman(s: string): string {
  const t = fold(s);
  if (!/[\u0900-\u097F\u0B80-\u0BFF]/.test(t)) return t;
  let out = "";
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    out += DEV[c] ?? TAM[c] ?? c;
    const next = t[i + 1] ?? "";
    // A bare consonant carries an "a", except at the end of a word.
    if (CONSONANT.test(c) && !SIGN.test(next) && next && /[\p{L}\p{M}]/u.test(next)) out += "a";
  }
  return out;
}

const soundCache = new Map<string, string>();
/** Spells a name the way it sounds, so "Telmaa" and "Telma" agree. */
export function sound(name: string): string {
  const hit = soundCache.get(name);
  if (hit !== undefined) return hit;
  const s = roman(name)
    // The H of "Telma H" is a different medicine, so it must survive.
    .replace(/[\s-]+h$/, "9")
    .replace(/[^a-z0-9]/g, "")
    .replace(/ph/g, "f")
    .replace(/ck/g, "k")
    .replace(/([gktdbs])h/g, "$1")
    .replace(/ch/g, "C")
    .replace(/x/g, "ks")
    .replace(/q/g, "k")
    .replace(/c(?=[eiy])/g, "s")
    .replace(/c/g, "k")
    .replace(/w/g, "v")
    .replace(/ee|ea/g, "i")
    .replace(/oo|ou/g, "u")
    .replace(/ae|ai/g, "e")
    .replace(/y/g, "i")
    .replace(/(?<=.)h/g, "")
    .replace(/([a-zC])\1+/g, "$1")
    .replace(/(?<=[^aeiou])e$/, "");
  if (soundCache.size > 20000) soundCache.clear();
  soundCache.set(name, s);
  return s;
}

const NEAR = new Map<string, number>();
for (const [pair, cost] of Object.entries({ bv: 0.4, bp: 0.4, dt: 0.4, gk: 0.4, sz: 0.3, jz: 0.3, Cs: 0.4, Cj: 0.4, js: 0.5, mn: 0.5, fp: 0.4, fv: 0.4, lr: 0.6 })) {
  NEAR.set(pair, cost);
  NEAR.set(pair[1] + pair[0], cost);
}
const vowel = (c: string) => "aeiou".includes(c);
const weight = (c: string) => (vowel(c) ? 0.45 : 1);

/** 1 when two sound spellings are the same, 0 when nothing agrees. */
export function alike(a: string, b: string): number {
  if (a === b) return 1;
  if (!a || !b) return 0;
  const n = b.length;
  let prev: number[] = [0];
  for (let j = 1; j <= n; j++) prev[j] = prev[j - 1] + weight(b[j - 1]);
  for (let i = 1; i <= a.length; i++) {
    const row = [prev[0] + weight(a[i - 1])];
    for (let j = 1; j <= n; j++) {
      const x = a[i - 1];
      const y = b[j - 1];
      const swap = x === y ? 0 : vowel(x) && vowel(y) ? 0.3 : (NEAR.get(x + y) ?? 1);
      row[j] = Math.min(prev[j - 1] + swap, prev[j] + weight(x), row[j - 1] + weight(y));
    }
    prev = row;
  }
  const size = (s: string) => [...s].reduce((sum, c) => sum + weight(c), 0);
  return Math.max(0, 1 - prev[n] / Math.max(size(a), size(b)));
}

const ascii = /^[ -~]*$/;
export const key = (s: string) => (ascii.test(s) ? s.toLowerCase() : roman(s)).replace(/[^a-z0-9]/g, "");
export const isIndic = (s: string) => /[\u0900-\u097F\u0B80-\u0BFF]/.test(s);

// ---------- Who is speaking ----------

const DOCTOR = /^\s*(?:doctor|dr|doc|physician|डॉक्टर|டாக்டர்)\s*\.?\s*:/i;
const FAMILY = /^\s*(?:patient|pt|wife|husband|mother|father|son|daughter|brother|sister|relative|attender|caregiver|parent|मरीज़|मरीज|पेशेंट|நோயாளி|பேஷண்ட்)\s*\.?\s*:/iu;
/** Who said the words at this place, when the lines are labelled. */
export function speakerAt(text: string, at: number): "doctor" | "family" | null {
  const lines = text.slice(0, at + 1).split("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = i === lines.length - 1 ? text.slice(text.lastIndexOf("\n", at) + 1).split("\n")[0] : lines[i];
    if (DOCTOR.test(line)) return "doctor";
    if (FAMILY.test(line)) return "family";
  }
  return null;
}
