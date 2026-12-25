// "Every meaningful word inside an order must be used by a field or shown as said." This finds the words nothing used.
import { NEGATION } from "@/domain/parse";
import { find, plain } from "@/domain/text";
import { FORM_WORDS } from "@/domain/parse";

/** Words that join an order together and change nothing in it. */
const FILL =
  `${FORM_WORDS}|a|an|the|of|to|and|aur|or|ya|take|taking|takes|give|giving|given|start|started|starting|put|use|using|apply|applying|have|lagana|lagao|lagaiye|lagaye|lagani|laga|lagate|lena|leni|lene|lein|len|lo|le|lijiye|lijiyega|leta|leti|khana|khani|khao|khaiye|dena|deni|dein|den|dijiye|do|de|dete|karna|karni|hai|hain|h|hi|bhi|ko|ka|ki|ke|se|pe|par|mein|me|main|is|it|its|this|that|these|yeh|ye|woh|wo|wali|wala|wale|please|for|on|in|at|with|by|x|you|your|her|him|she|he|his|we|we'll|will|i|i'll|i'm|am|are|be|prescribe|prescribing|also|rx|adv|likho|likh|likhna|raha|rahi|rahe|hoon|karo|kar|karein|kijiye|okay|ok|theek|achha|so|then|sir|madam|doctor|dr|patient|now|there|let|let's|should|can|need|tab|cap|syp|syr|inj|t|c|s|e|d|as|directed|told|change|switch|` +
  "और|को|का|की|के|से|पर|में|है|हैं|लेना|लेनी|लीजिए|दीजिए|देना|लगाना|लगाइए|एक|यह|ये|भी|podunga|kudunga|edunga|saapidunga|podu|பண்ணுங்க|போடுங்க|குடுங்க|சாப்பிடுங்க|எடுங்க|தடவுங்க";

const PLACE =
  "knee|knees|elbow|elbows|shoulder|shoulders|face|neck|back|chest|hand|hands|palm|palms|foot|feet|sole|soles|toe|toes|finger|fingers|nail|nails|nostril|nostrils|nose|ear|ears|eye|eyes|eyelid|scalp|hair|skin|body|wound|cut|area|patch|patches|gums|gum|tongue|groin|thigh|thighs|arm|arms|armpit|leg|legs|calf|ankle|heel|heels|lips|mouth|cheek|forehead|buttock|navel|cord|ghutna|ghutne|ghutno|kohni|kandha|kandhe|kandhon|chehra|chehre|gardan|peeth|kamar|haath|haathon|pair|pairon|ungli|ungliyon|naak|naakh|kaan|aankh|aankhon|jaangh|jaanghon|ghaav|muh|munh|gale|chhaati|chhaale|edi|badan|chamdi|घुटने|कोहनी|कंधे|कंधों|चेहरे|गर्दन|पीठ|कमर|हाथ|पैर|पैरों|नाक|कान|आँख|जांघ|घाव|मुँह|छाती|एड़ी|बदन|kaal|kai|mugam|kazhuthu|mudhugu|mootu|moonji|punn|கால்|கை|முகம்|கழுத்து|முதுகு|மூட்டு|புண்|மூக்கு|காது|கண்";
const HOW =
  "water|milk|juice|saline|glass|litre|liter|doodh|paani|pani|honey|shahad|nariyal|spacer|nebuliser|nebulizer|nebulise|nebulize|neb|machine|rotahaler|syringe|drip|infusion|bolus|slowly|dheere|chew|chewed|chabana|chaba|choosna|swallow|nigal|dissolve|ghol|crush|crushed|sublingual|jeebh|shake|massage|malish|test dose|overnight|under|wash|rinse|dho|kulla|sips|bhaap|thin layer|patli|दूध|पानी|गिलास|मशीन|धीरे|चबाकर|जीभ|மஞ்சள்|தண்ணி|தண்ணீர்|பால்";
const WHEN =
  "monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|wed|thu|fri|sat|sun|weekdays|weekend|somwar|somvar|mangalwar|mangalvar|budhwar|budhvar|guruwar|guruvar|shukrawar|shukravar|shukrvar|shaniwar|shanivar|itwar|itvar|ravivar|सोमवार|मंगलवार|बुधवार|गुरुवार|शुक्रवार|शनिवार|रविवार|इतवार|if|agar|unless|until|till|jab|jab tak|tab tak|when|whenever|once|after|before|baad|pehle|pahle|during|while|only|sirf|max|maximum|more than|zyada|jyada|upto|up to|least|kam se kam|increase|raise|step up|go up|badha|badhana|badhao|badhate|ghata|ghatana|reduce|decrease|taper|double|hold|pause|skip|restart|resume|phir se|wapas|dobara|repeat|again|stop|band|rok|rokna|each|both|dono|every|har|alternate|operation|surgery|scan|procedure|fasting|report|अगर|जब|तक|बाद|पहले|सिर्फ|ज्यादा|बंद|फिर से|वापस|दोनों|हर|ऑपरेशन|piragu|munnadi|mattum|appuram|பிறகு|முன்னாடி|மட்டும்|அப்புறம்|ரெண்டு";
/** A word that could change what, how much, when, how long, where or whether. */
const TELLS = [NEGATION, PLACE, HOW, WHEN, "\\d+(?:\\.\\d+)?", "½|¼|¾"].join("|");
/** "Do saal se", at the end of a stretch, is how long somebody has had it. */
const SINCE = /(?: \d+(?:\.\d+)? \S+ (?:se|से|irundhu|இருந்து)| since .*| ago) $/u;
/** "Phir se shuru karo" is what a start is, "500 nahi" is a value taken back, and "Pt 2" is a label. None of them is an instruction. */
const STARTS = "phir|fir|dobara|again|restart|resume|wapas|फिर|दोबारा";
const EMPTY = new RegExp(`^ (?:(?:${NEGATION}|sabse|pehle|ab|only|just|bas|sirf|zaroorat|jaise|waise|sir) )+$|^ (?:pt|patient|case) \\d+ $| (?:lete|leti|khate|khati) (?:the|thi|tha) `, "u");
/** For a stop, the word that stops it is the action itself. "Hold" and "restart" still say more. */
const STOPS = "zaroorat|nahi|no|need|needed|stop|stopped|stopping|band|bandh|rok|rokna|discontinue|from|today|aaj|now|ab|no|longer|बंद|आज|niruthu|niruthunga|நிறுத்து|நிறுத்துங்க";

type Range = { start: number; end: number };

const LIMITS =
  "if|agar|unless|until|till|tak|before|after|pehle|pahle|baad|only|sirf|for \\d+(?:\\.\\d+)? (?:day|days|week|weeks|month|months)|\\d+(?:\\.\\d+)? (?:din|hafte|hafta|mahine|day|days|week|weeks|month|months)|restart|resume|again|phir|fir|wapas|dobara|shuru|start|hold|pause|skip|rakho|tomorrow|kal|parso|day of|morning of|on the day|monday|tuesday|wednesday|thursday|friday|saturday|sunday|somvar|mangalvar|budhvar|guruvar|shukravar|shanivar|ravivar|itvar|operation|surgery|scan|procedure|extraction|अगर|जब तक|तक|पहले|बाद|सिर्फ|फिर|दोबारा|कल|ऑपरेशन|varaikkum|vara|munnadi|appuram|வரை|முன்னாடி|அப்புறம்";
/** Whether these words make a stop shorter than for good. "Your potassium is high, so I'd like" is only why, and on the line it would read as a pause. */
export const limits = (words: string) => !!find(plain(words), LIMITS);

/** "Pantocid 40 once a day and stop the Lasix": the verb belongs to the medicine after it. */
const NEXT_VERB = /[\s,;]*(?:(?:and|aur|also|then|please|but|lekin)\s+)*(?:stop|hold|pause|continue|change|skip|reduce|increase|start|add|give)\s+(?:(?:the|her|his|your|taking)\s+)*$/i;
/** Where the words of one order end, when the next medicine's name starts at `next`. */
export const beforeVerb = (text: string, start: number, next: number): number => next - (NEXT_VERB.exec(text.slice(start, next))?.[0].length ?? 0);

/** The words that could be a name nobody has placed: up to three in a row that are no filler, number, timing or place. */
export function nameLeft(text: string, region: Range, used: Range[]): Range | null {
  let found = null as Range | null;
  let count = 0;
  for (const m of text.slice(region.start, region.end).matchAll(/[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N}'’-]*/gu)) {
    const w = { start: region.start + m.index, end: region.start + m.index + m[0].length };
    const word = plain(m[0]);
    const taken = used.some((u) => u.start < w.end && w.start < u.end) || /^ \d/.test(word) || !!find(word, FILL) || !!find(word, TELLS);
    if (taken || count === 3) {
      if (found) break;
      continue;
    }
    found = { start: found?.start ?? w.start, end: w.end };
    count++;
  }
  return found && text.slice(found.start, found.end).replace(/[^\p{L}]/gu, "").length >= 3 ? found : null;
}

/**
 * The stretches of `text` inside `region` that no field and no other line used, each cut to its first and last telling word.
 * Everything returned is a slice of the text.
 */
export function unused(text: string, region: Range, used: Range[], action: "start" | "stop" | "other" = "other"): Range[] {
  const words = [...text.slice(region.start, region.end).matchAll(/[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N}'’./%-]*/gu)].map((m) => ({ start: region.start + m.index, end: region.start + m.index + m[0].replace(/[.'’/-]+$/, "").length }));
  const runs: Range[][] = [];
  let run: Range[] = [];
  const close = () => {
    if (run.length) runs.push(run);
    run = [];
  };
  for (const [i, w] of words.entries()) {
    // A field, a comma or a full stop ends a stretch.
    if (used.some((u) => u.start < w.end && w.start < u.end)) close();
    else {
      if (run.length && /[,;:.।()]\s*$/.test(text.slice(words[i - 1].end, w.start).trimEnd()) && !/\d\s*$/.test(text.slice(0, words[i - 1].end))) close();
      run.push(w);
    }
  }
  close();
  return runs.flatMap((r) => {
    const fills = (w: Range) => {
      const word = plain(text.slice(w.start, w.end));
      // "Kar do" is "do it", and never two of something.
      if (word === " 2 " && /(?:kar|rehne|chalne|likh|hata|band|chhod|badal|bata|de)\s*$/i.test(text.slice(0, w.start))) return true;
      return (action === "stop" && !!find(word, STOPS)) || (action === "start" && !!find(word, STARTS)) || (!!find(word, FILL) && !find(word, TELLS));
    };
    let [a, b] = [0, r.length - 1];
    while (a <= b && fills(r[a])) a++;
    while (b >= a && fills(r[b])) b--;
    if (a > b) return [];
    // "Phir band" keeps its "phir", or it would read as a stop today.
    const then = /(?:phir|fir|then|uske baad|फिर|उसके बाद)\s+$/iu.exec(text.slice(region.start, r[a].start));
    const range = { start: then && find(plain(text.slice(r[a].start, r[a].end)), "band|stop|rok|बंद") ? r[a].start - then[0].length : r[a].start, end: r[b].end };
    const said = plain(text.slice(range.start, range.end));
    return find(said, TELLS) && !SINCE.test(said) && !EMPTY.test(said) ? [range] : [];
  });
}

const IF = "if|agar|unless|when|whenever|jab|tab|until|only|in case|after each|after every|every time|har baar|sos|prn|as needed|if needed|needed|zaroorat|zarurat|jarurat|ho to|ho toh|hone par|hone pe|hon to|hon toh|hote hi|aaye to|aaye toh|lage to|lage toh|mein|badhe|na utre|na ho|na mile|अगर|जब|हो तो|होने पर|आए तो|लगे तो|ज़रूरत|vandha|vandhal|irundha|irundhal|வந்தா|வந்தால்|இருந்தா|இருந்தால்|(?:nahi|nahin) .*(?:to|toh)";
/** "For pain" says why, and "if there is pain" says when. Only the second makes a medicine "as needed". */
export function isReason(condition: string, timing: string | null): boolean {
  const s = plain(condition);
  if (find(s, IF) || (timing && find(plain(timing), "sos|prn|as needed|if needed|when needed|only if|zaroorat|जरूरत"))) return false;
  return /^ (?:for|during|due to|because of) /.test(s) || / (?:ke liye|ki wajah se|ke dauran|के लिए|kku|ukku) $/.test(s) || !!find(s, "for|during|ke liye|के लिए");
}
/** Starts like a condition, so a leftover belongs in `condition`. */
export const opensWithIf = (words: string) => /^ (?:if|agar|unless|when|whenever|jab|in case|अगर|जब) /.test(plain(words)) || !!find(plain(words), "ho to|ho toh|aaye to|aaye toh|lage to|lage toh|badhe to|badhe toh|हो तो|आए तो|வந்தா|இருந்தா");

const NO_AFTER = /^\s*(?:(?:bilkul|kabhi|hi|bhi|pe|par|ko)\s+)?(?:mat|nahi|nahin|na|मत|नहीं|vendam|koodadhu|koodathu|saapidadhinga|kudikkadhinga|வேண்டாம்|கூடாது)(?![\p{L}\p{M}])(?:\s+(?:lena|leni|lein|lo|le|khana|khani|dena|deni|karna|hai|लेना|लेनी|खाना))*/iu;
const NO_BEFORE = /(?:\bdo not|\bdon['’]?t|\bnot|\bnever|\bavoid|\bwithout)(?:\s+(?!and\b|but\b)[\p{L}]+){0,3}\s*$/iu;
/** The words around a value that turn it into its opposite: "do not take on" before it, or "mat lena" after it. Null when nothing does. */
export function forbidden(text: string, at: Range): Range | null {
  const after = NO_AFTER.exec(text.slice(at.end));
  if (after) return { start: at.start, end: at.end + after[0].length };
  const before = NO_BEFORE.exec(text.slice(0, at.start));
  return before && !/[,.;।]/.test(before[0]) ? { start: before.index, end: at.end } : null;
}

// ---------- Advice and referrals ----------

const SENT = "refer|refers|referred|referring|referral|sending you to|send you to|sending him to|sending her to|send him to|send her to|ambulance|admit|admitted|admission|bharti|casualty|expecting you|chitthi likh|रेफर|भर्ती|एम्बुलेंस|anuppuren|admit pannunga";
const SPECIALIST = "surgeon|specialist|ent|cardiologist|cardiology|neurologist|neurology|neuro|orthopaedic|orthopedic|ortho|gynaecologist|gynecologist|gynae|dermatologist|skin doctor|eye doctor|ophthalmologist|psychiatrist|urologist|nephrologist|oncologist|gastroenterologist|physiotherapist|physiotherapy|physio|paediatrician|dentist|dietician|dietitian|aankhon ke doctor|aankh ke doctor|haddi ke doctor|dil ke doctor|सर्जन|आँखों के डॉक्टर|kan doctor|கண் டாக்டர்";
const GO = "dikhao|dikha|dikhana|dikhaiye|milo|mil|miliye|jao|jaiye|jaana|bhej|bhejta|bhejti|bhejte|see|visit|go to|consult|sending|send|दिखाओ|दिखा|दिखाइए|मिलिए|जाइए|paarunga|kaattunga|poi|பாருங்க|காட்டுங்க";
/** The doctor sends the patient to someone else, or in for admission. */
export const refers = (said: string) => !!find(plain(said), SENT) || (!!find(plain(said), SPECIALIST) && !!find(plain(said), GO));

const NO = "no|not|never|don't|dont|avoid|without|stop|nothing|nor|neither|mat|nahi|nahin|na|band|मत|नहीं|बंद|vendam|koodadhu|saapidadhinga|வேண்டாம்|கூடாது|சாப்பிடாதீங்க";
const noes = (s: string) => [...s.matchAll(/🚫|❌|⛔|✖|🙅/gu)].length + plain(s).split(" ").filter((w) => !!w && !!find(` ${w} `, NO)).length;
/** "No beer, no red meat" can't become "Beer. Red meat". True when the English has lost a "no" that was said. */
export function lostNo(english: string, said: string): boolean {
  const [spoken, kept] = [noes(said), noes(english) + (/\b(?:less|limit|reduce|cut down|quit|keep .* (?:off|dry)|only)\b/i.test(english) ? 1 : 0)];
  // English said in English must keep every one of them. Hindi's "achaar nahi, papad nahi" may become "No pickles or papad".
  return spoken > 0 && (kept === 0 || (kept < spoken && !OTHER_LANGUAGE.test(said)));
}
const OTHER_LANGUAGE = /(?<!\p{L})(nahi|nahin|mat|na|hai|aur|karo|lena|band|illa|vendam)(?!\p{L})|[\u0900-\u097F\u0B80-\u0BFF]/iu;
/** What a medicine does or why to finish it, which is advice and not part of how to take it. */
export const isRemark = (note: string) => /drows|sleepy|side effect|feel better|full course|poora course|course (?:complete|poora)|stomach upset|neend aa|asar hota|asar padta|don't worry|chinta mat/i.test(note);
/** A note worth its place on the line: it holds a word that changes something, or is a phrase and not "aur batana". */
export const tells = (note: string) => !!find(plain(note), TELLS) || plain(note).trim().split(" ").length > 2;

const VACCINE = "vaccine|vaccines|vaccination|teeka|tika|teeke|booster|immunisation|immunization|polio|dose is due|next dose|next shot|टीका|टीके|tadupoosi|தடுப்பூசி";
/** When the next vaccine is due says nothing about when to come back for this illness. */
export const vaccineDate = (said: string) => !!find(plain(said), VACCINE);

const NOT_ALLERGY = "not an allergy|isn't an allergy|is not allergy|not allergy|not really an allergy|no allergy to that|allergy nahi hoti|allergy nahi hai|allergy nahin|allergy nahi hota|एलर्जी नहीं होती|एलर्जी नहीं है|allergy illa|allergy illai|அலர்ஜி இல்ல";
export const deniesAllergy = (said: string) => !!find(plain(said), NOT_ALLERGY) && !/[?？]\s*$/.test(said);
