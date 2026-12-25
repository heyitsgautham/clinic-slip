// How a listener's words are marked against what was said. Pure functions, tested in score.test.ts.
// Hindi and English may be written in either script, so everything is compared by sound.

// ---------- Sound ----------

const LETTER: Record<string, string> = {
  क: "k", ख: "k", ग: "g", घ: "g", ङ: "n", च: "c", छ: "c", ज: "z", झ: "z", ञ: "n", ट: "t", ठ: "t", ड: "d", ढ: "d", ण: "n",
  त: "t", थ: "t", द: "d", ध: "d", न: "n", प: "p", फ: "f", ब: "b", भ: "b", म: "m", य: "I", र: "r", ल: "l", ळ: "l", व: "v",
  श: "s", ष: "s", स: "s", ह: "h", "ं": "n", "ँ": "n",
  अ: "A", आ: "A", "ा": "A", इ: "I", ई: "I", "ि": "I", "ी": "I", ए: "I", ऐ: "I", "े": "I", "ै": "I", "ॅ": "I", ऍ: "I",
  उ: "U", ऊ: "U", "ु": "U", "ू": "U", ओ: "U", औ: "U", ऑ: "U", "ो": "U", "ौ": "U", "ॉ": "U", ऋ: "rI", "ृ": "rI",
};

// Tamil writes one letter for k and g, one for t and d, and so on. The capital stands for either.
const TAMIL: Record<string, string> = {
  க: "K", ங: "n", ச: "S", ஞ: "n", ஜ: "z", ட: "T", ண: "n", த: "T", ந: "n", ப: "P", ம: "m", ய: "I", ர: "r", ல: "l", வ: "v", ழ: "l", ள: "l", ற: "r", ன: "n",
  ஷ: "s", ஸ: "s", ஹ: "h", அ: "A", ஆ: "A", "ா": "A", இ: "I", ஈ: "I", "ி": "I", "ீ": "I", எ: "I", ஏ: "I", ஐ: "I", "ெ": "I", "ே": "I", "ை": "I",
  உ: "U", ஊ: "U", "ு": "U", "ூ": "U", ஒ: "U", ஓ: "U", ஔ: "U", "ொ": "U", "ோ": "U", "ௌ": "U",
};
const EITHER: Record<string, string> = { K: "kg", T: "td", P: "pb", S: "scz" };

const SPELLED: Record<string, string> = {
  a: "I", b: "bI", c: "sI", d: "dI", e: "I", f: "If", g: "zI", h: "Ic", i: "AI", j: "zI", k: "kI", l: "Il", m: "Im",
  n: "In", o: "U", p: "pI", q: "kIU", r: "Ar", s: "Is", t: "tI", u: "IU", v: "vI", w: "dblIU", x: "Iks", y: "vAI", z: "zId",
};

/** The sounds of a name or word: consonants in small letters, three broad vowels in capitals. */
export function sound(text: string): string {
  return tokens(text).map(soundOfToken).join("");
}

function soundOfToken(token: string): string {
  if (/[\u0900-\u097f]/.test(token)) {
    // य़-style dots are dropped, except the flapped ड़ and ढ़, which sound like r.
    const plain = token.normalize("NFD").replace(/[डढ]\u093c/g, "र").replace(/\u093c/g, "");
    return squeeze([...plain].map((c) => LETTER[c] ?? "").join(""));
  }
  if (/[\u0b80-\u0bff]/.test(token)) {
    const plain = token.normalize("NFC").replace(/ஃப/g, "f").replace(/ஃஜ/g, "z").replace(/ற்ற/g, "T").replace(/க்ஷ/g, "ks");
    return squeeze([...plain].map((c) => (c === "f" || c === "z" || c === "T" || c === "k" || c === "s" ? c : (TAMIL[c] ?? ""))).join(""));
  }
  const t = token.toLowerCase();
  if ((t.length <= 3 && !/[aeiouy]/.test(t)) || (token.length <= 2 && token === token.toUpperCase()) || t.length === 1) {
    return [...t].map((c) => SPELLED[c] ?? "").join("");
  }
  const s = t
    .replace(/tion/g, "sn").replace(/ph/g, "f").replace(/^x/, "z").replace(/x/g, "ks").replace(/ck/g, "k").replace(/sch/g, "sk")
    .replace(/ch(?=[lr])/g, "k").replace(/ch/g, "C").replace(/sh/g, "s").replace(/([tdgkbz])h/g, "$1")
    .replace(/c(?=[eiy])/g, "s").replace(/c/g, "k").replace(/q/g, "k").replace(/g(?=[eiy])/g, "G").replace(/j/g, "z").replace(/w/g, "v")
    .replace(/[a]/g, "A").replace(/[eiy]/g, "I").replace(/[ou]/g, "U").replace(/C/g, "c");
  return squeeze(s.replace(/[^a-zAIUG]/g, ""));
}

const squeeze = (s: string) => s.replace(/(.)\1+/g, "$1").replace(/[AIU]{2,}/g, (v) => v[v.length - 1]);

const isVowel = (c: string) => c === "A" || c === "I" || c === "U";
const weight = (c: string) => (isVowel(c) ? 0.3 : c === "h" ? 0.4 : 1);
const NEAR: Record<string, number> = { sz: 0.2, Gz: 0, Gg: 0, mn: 0.4, dt: 0.4, bp: 0.4, gk: 0.4, bv: 0.5, fp: 0.4, cs: 0.5, cz: 0.4, fv: 0.4, ck: 0.4, GI: 1 };

function swap(a: string, b: string): number {
  if (a === b) return 0;
  if (isVowel(a) && isVowel(b)) return 0.15;
  if (EITHER[a]?.includes(b) || EITHER[b]?.includes(a)) return 0;
  if (EITHER[a]) return Math.min(...[...EITHER[a]].map((c) => swap(c, b)));
  if (EITHER[b]) return Math.min(...[...EITHER[b]].map((c) => swap(a, c)));
  return NEAR[a < b ? a + b : b + a] ?? Math.max(weight(a), weight(b));
}

/** How far apart two sounds are. A missing or different consonant costs about 1. */
export function distance(a: string, b: string): number {
  let row = [0];
  for (const c of b) row.push(row[row.length - 1] + weight(c));
  for (const x of a) {
    const next = [row[0] + weight(x)];
    for (let j = 1; j <= b.length; j++) {
      next.push(Math.min(row[j] + weight(x), next[j - 1] + weight(b[j - 1]), row[j - 1] + swap(x, b[j - 1])));
    }
    row = next;
  }
  return row[b.length];
}

export function closeness(a: string, b: string): number {
  const full = Math.max([...a].reduce((n, c) => n + weight(c), 0), [...b].reduce((n, c) => n + weight(c), 0));
  return full ? 1 - distance(a, b) / full : 0;
}

/** Same name by sound: no consonant lost or changed into a clearly different one. */
export const sameName = (a: string, b: string) => distance(a, b) < 0.85 && closeness(a, b) >= 0.8;

export function tokens(text: string): string[] {
  return (
    text
      .normalize("NFC")
      .replace(/(\d),(?=\d{3})/g, "$1")
      .replace(/([०-९])/g, (d) => String(d.charCodeAt(0) - 0x966))
      .match(/\d+(?:\.\d+)?|[A-Za-z]+(?:'[a-z]+)?|[\u0900-\u0963\u0970-\u097f\u200d]+|[\u0b80-\u0be5]+|%/g) ?? []
  );
}

export type NameMark = { name: string; result: "right" | "changed" | "missed"; heard: string };

/** Finds the stretch of the heard words that sounds most like the name. */
export function markName(name: string, heardText: string): NameMark {
  const want = sound(name);
  const heard = tokens(heardText).filter((t) => !/^[\d.%]/.test(t));
  const longest = tokens(name).length + 2;
  let best = { close: 0, far: Infinity, text: "" };
  for (let i = 0; i < heard.length; i++) {
    for (let n = 1; n <= longest && i + n <= heard.length; n++) {
      const text = heard.slice(i, i + n).join(" ");
      const got = sound(text);
      const close = closeness(want, got);
      if (close > best.close) best = { close, far: distance(want, got), text };
    }
  }
  const result = best.far < 0.85 && best.close >= 0.8 ? "right" : best.close >= 0.5 ? "changed" : "missed";
  return { name, result, heard: result === "missed" ? "" : best.text };
}

// ---------- Numbers ----------

const NUMBER: Record<string, number> = {};
const say = (n: number, words: string) => words.split(" ").forEach((w) => (NUMBER[w.normalize("NFC")] = n));
say(0, "zero ज़ीरो जीरो शून्य shunya");
say(1, "one वन एक ek");
say(2, "two टू दो");
say(3, "three थ्री तीन teen");
say(4, "four फोर फ़ोर चार char chaar");
say(5, "five फाइव फ़ाइव पांच पाँच paanch panch");
say(6, "six सिक्स छह छः छे chhe chhah");
say(7, "seven सेवन सात saat");
say(8, "eight एट आठ aath");
say(9, "nine नाइन नौ nau");
say(10, "ten टेन दस das");
say(11, "eleven इलेवन ग्यारह gyarah");
say(12, "twelve ट्वेल्व बारह barah");
say(13, "thirteen थर्टीन तेरह");
say(14, "fourteen फोर्टीन चौदह chaudah");
say(15, "fifteen फिफ्टीन पंद्रह पन्द्रह pandrah");
say(16, "sixteen सिक्सटीन सोलह");
say(17, "seventeen सेवनटीन सत्रह");
say(18, "eighteen एटीन अठारह");
say(19, "nineteen नाइनटीन उन्नीस");
say(20, "twenty ट्वेंटी बीस bees");
say(25, "पच्चीस pachees");
say(30, "thirty थर्टी तीस tees");
say(40, "forty फोर्टी फ़ोर्टी चालीस chalis");
say(50, "fifty फिफ्टी पचास pachas");
say(60, "sixty सिक्सटी साठ saath");
say(70, "seventy सेवेंटी सत्तर");
say(75, "पचहत्तर");
say(80, "eighty एटी अस्सी assi");
say(90, "ninety नाइंटी नब्बे");
say(1, "ஒண்ணு ஒன்னு ஒன்று ஒரு");
say(2, "ரெண்டு இரண்டு");
say(3, "மூணு மூன்று");
say(4, "நாலு நான்கு");
say(5, "அஞ்சு ஐந்து");
say(6, "ஆறு");
say(7, "ஏழு");
say(8, "எட்டு");
say(9, "ஒன்பது ஒம்பது");
say(10, "பத்து");
say(14, "பதினாலு பதினான்கு");
say(15, "பதினஞ்சு பதினைந்து");
say(20, "இருபது இருபத்தி இருபத்து");
say(30, "முப்பது முப்பத்தி முப்பத்து");
say(40, "நாற்பது நாப்பது நாற்பத்தி நாற்பத்து");
say(50, "ஐம்பது அம்பது ஐம்பத்தி ஐம்பத்து");
say(60, "அறுபது அறுபத்தி அறுபத்து");
say(70, "எழுபது எழுபத்தி எழுபத்து");
say(80, "எண்பது எம்பது எண்பத்தி எண்பத்து");
say(90, "தொண்ணூறு தொண்ணூத்தி தொண்ணூற்று");
say(200, "இருநூறு இருநூத்தி இருநூற்றி");
say(500, "ஐநூறு ஐந்நூறு அஞ்சுநூறு ஐநூத்தி");
say(600, "அறுநூறு அறுநூத்தி அறுநூற்றி");
const HALF: Record<string, number> = { आधा: 0.5, आधी: 0.5, आधे: 0.5, half: 0.5, हाफ: 0.5, aadha: 0.5, aadhi: 0.5, அரை: 0.5, डेढ़: 1.5, dedh: 1.5, ढाई: 2.5, dhai: 2.5 };
const TIMES: Record<string, number> = { நூறு: 100, நூத்தி: 100, நூற்றி: 100, நூற்று: 100, ஆயிரம்: 1000, hundred: 100, हंड्रेड: 100, सौ: 100, sau: 100, thousand: 1000, थाउजेंड: 1000, हज़ार: 1000, हजार: 1000, hazaar: 1000, k: 1000 };
const HALVES = new Map(Object.entries(HALF).map(([w, n]) => [w.normalize("NFC"), n]));
const SCALES = new Map(Object.entries(TIMES).map(([w, n]) => [w.normalize("NFC"), n]));

/** The words with every spoken number turned into digits, so "फाइव हंड्रेड" and "500" are the same. */
export function withDigits(text: string): string[] {
  // "forty, one in the morning" is 40 and 1. A comma inside "60,000" stays.
  return text.split(/[,;.!?।](?=\s|$)/).flatMap(clauseWithDigits);
}

function clauseWithDigits(text: string): string[] {
  const words = tokens(text);
  const out: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i].toLowerCase();
    if (HALVES.has(w)) {
      out.push(String(HALVES.get(w)));
      continue;
    }
    const plusHalf = w === "साढ़े".normalize("NFC") || w === "sadhe";
    const first = plusHalf ? words[i + 1]?.toLowerCase() : w;
    // "सौ mg" and "hundred ml" are 100. A lone "k" is a letter.
    let n = first === undefined ? NaN : SCALES.has(first) && first !== "k" ? SCALES.get(first)! : /^\d/.test(first) ? Number(first) : (NUMBER[first] ?? NaN);
    if (Number.isNaN(n)) {
      out.push(words[i]);
      continue;
    }
    if (plusHalf) i++;
    if (plusHalf) n += 0.5;
    const spoken = !/^\d/.test(first ?? "");
    for (let next = words[i + 1]?.toLowerCase(); next; next = words[i + 1]?.toLowerCase()) {
      const more = NUMBER[next];
      if (SCALES.has(next) && n > 0) n *= SCALES.get(next)!;
      // "six fifty" is 650, "twenty five" is 25, "six hundred fifty" is 650.
      else if (spoken && more >= 20 && n >= 1 && n <= 9) n = n * 100 + more;
      else if (spoken && more >= 1 && more <= 9 && n >= 20 && n % 10 === 0 && n % 100 !== 0) n += more;
      else if (spoken && more >= 10 && n >= 100 && n % 100 === 0) n += more;
      else break;
      i++;
    }
    out.push(String(n));
  }
  return out;
}

// ---------- Facts ----------

const UNITS: [string, RegExp][] = [
  ["mg", /^(mg|milligrams?|मिलीग्राम|एमजी|எம்ஜி|மில்லிகிராம்)$/i],
  ["mcg", /^(mcg|micrograms?|माइक्रोग्राम|एमसीजी)$/i],
  ["ml", /^(ml|millilit\w*|एमएल|मिलीलीटर|मिली|எம்எல்|மில்லி)$/i],
  ["unit", /^(iu|iuv?|units?|आईयू|आई\.?यू|यूनिट|यूनिट्स|யூனிட்|யூனிட்ஸ்)$/i],
  ["%", /^(%|percent|परसेंट|प्रतिशत)$/i],
  ["g", /^(gm|g|grams?|ग्राम)$/i],
];

const TIME_WORDS: [string, RegExp][] = [
  ["morning", /காலை|सुबह|मॉर्निंग|\b(subah|morning)\b/],
  ["noon", /மதியம்|दोपहर|लंच|आफ्टरनून|\b(dopahar|afternoon|lunch)\b/],
  ["evening", /சாயங்கால|மாலை|शाम|इवनिंग|\b(shaam|sham|evening)\b/],
  ["night", /ராத்திரி|இரவு|रात|नाइट|डिनर|\b(raat|night|bedtime|dinner)\b/],
  ["before food", /சாப்பா\S* (முன்|முன்ன)|வெறும் வயி|(खाने|नाश्ते|भोजन) (से|के) पहले|खाली पेट|बिफोर (मील|फूड)|\b(khali pet|khane se pehle|before (food|meals?|eating|breakfast)|empty stomach)\b/],
  ["after food", /சாப்பா\S* (அப்புறம்|பிறகு|பின்)|(खाने|नाश्ते|भोजन) के बाद|आफ्टर (मील|फूड)|\b(khane ke baad|after (food|meals?|eating))\b/],
  ["weekly", /வாரத்து|வாரம் ஒரு|(हफ्ते|हफ़्ते|सप्ताह) में|वीकली|\b(hafte mein|weekly|(a|per|every) week)\b/],
  ["only if", /இருந்தா|வந்தா|(हो|आए|लगे) तो|\b(ho to|sos|s o s|if needed|when required|as needed)\b/],
];

export type Facts = { numbers: string[]; strengths: string[]; timing: string[]; noes: number };

export function facts(text: string): Facts {
  const spelled = text.replace(/\b(\d)\s*-\s*(\d)\s*-\s*(\d)\b/g, " ").replace(/एम\.? जी/g, "एमजी").replace(/एम\.? एल/g, "एमएल").replace(/\bm\.? g\b/gi, "mg").replace(/\bm\.? l\b/gi, "ml");
  const words = withDigits(spelled).map((w) => w.toLowerCase());
  const line = words.join(" ").normalize("NFC");
  const numbers = words.filter((w) => /^\d/.test(w) && w !== "1" && w !== "0");
  const strengths: string[] = [];
  words.forEach((w, i) => {
    const unit = /^\d/.test(w) && UNITS.find(([, re]) => re.test(words[i + 1] ?? ""));
    if (unit) strengths.push(`${w} ${unit[0]}`);
  });
  const timing = TIME_WORDS.filter(([, re]) => re.test(line)).map(([name]) => name);
  for (const m of line.matchAll(/([\d.]+) (बार|baar|bar|times?|टाइम्स?|வேளை|தடவை|முறை)(?= |$)/g)) timing.push(`${m[1]} times`);
  for (const [n, re] of [["1 times", /\b(once|od)\b|वन्स/], ["2 times", /\b(twice|bd|bid)\b|ट्वाइस/], ["3 times", /\b(thrice|tds|tid)\b|थ्राइस/]] as const) {
    if (re.test(line)) timing.push(n);
  }
  for (const m of line.matchAll(/([\d.]+) (दिन|दिनों|डेज़?|days?|din|நாள்|நாளா|நாளாக|நாளைக்கு|நாட்கள்)(?= |$)/g)) timing.push(`${m[1]} days`);
  for (const m of line.matchAll(/([\d.]+) (हफ्ते|हफ्तों|हफ्ता|वीक्स?|weeks?|hafte|வாரம்)(?= |$)/g)) timing.push(`${m[1]} weeks`);
  for (const m of line.matchAll(/([\d.]+) (महीने|महीना|महीनों|मंथ्स?|months?|mahine|mahina|மாசம்|மாதம்)(?= |$)/g)) timing.push(`${m[1]} months`);
  for (const m of line.matchAll(/([\d.]+) (घंटे|घंटा|hours?|ghante|ghanta|மணி)(?= |$)/g)) timing.push(`${m[1]} hours`);
  const noes = words.filter((w) => NO.test(w.normalize("NFC"))).length;
  return { numbers, strengths, timing: [...new Set(timing)], noes };
}

const NO = /^(இல்லை|இல்ல|இல்லையே|வேண்டாம்|வேணாம்|கூடாது|नहीं|नही|नहि|नई|मत|बिना|नो|नॉट|डोंट|no|not|nahi|nahin|nahi+n?|mat|never|without|don't|don|didn't|doesn't|can't)$/;

export type Tally = { said: number; heard: number; extra: number };

/** Counts how many of the expected items were heard, and how many were heard but never said. */
export function overlap(want: string[], got: string[]): Tally {
  const left = [...got];
  let heard = 0;
  for (const w of want) {
    const at = left.indexOf(w);
    if (at >= 0) {
      left.splice(at, 1);
      heard++;
    }
  }
  return { said: want.length, heard, extra: left.length };
}

// ---------- Word error rate ----------

const FILLER = /^(हम्म|हम्|हूं|अह|आह|अं|uh|um|hmm+|hm|ah|mm)$/;

function plainWords(text: string): string[] {
  return withDigits(text).filter((w) => !FILLER.test(w.toLowerCase().normalize("NFC")));
}

/** Words wrong, missing or added. A word counts as right when it sounds the same in either script. */
export function wordErrors(said: string, heard: string): { errors: number; words: number } {
  const a = plainWords(said).map((w) => (/^\d/.test(w) ? w : sound(w)));
  const b = plainWords(heard).map((w) => (/^\d/.test(w) ? w : sound(w)));
  const same = (x: string, y: string) => x === y || (!/^\d/.test(x) && !/^\d/.test(y) && distance(x, y) <= 0.45);
  let row = b.map((_, i) => i + 1);
  row.unshift(0);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next.push(Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (same(a[i - 1], b[j - 1]) ? 0 : 1)));
    row = next;
  }
  return { errors: row[b.length], words: a.length };
}
