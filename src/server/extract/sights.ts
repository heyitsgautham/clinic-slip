// People with no capital letter to find them by: "रिया को कैलपोल", "பிரியாவுக்கு ஆறு வயசு", "rohan seven years".
// Speech comes back in Hindi or Tamil script, or all in lower case, so a person is found by what the words around them do.
import { conceptsIn } from "@/domain/concepts";
import { EVERYDAY } from "@/domain/medicines";
import { find, plain } from "@/domain/text";
import { GRAMMAR } from "@/domain/whole";
import { GIVE, KIN_WORDS, kinWord, TAKE, TOLD, type Kin } from "./whose";

export type Sight = {
  name: string;
  /** The word and the sign after it. */
  start: number;
  end: number;
  age: number | null;
  kg: number | null;
  /** "51 M", "sixty male", or a dictated line that opens "harish 40 bp". */
  sexed: boolean;
  kin: Kin | null;
  /** "Mera naam X", "I am X". */
  intro: boolean;
  /** Somebody who came along: "main iski maa X", "her husband X". */
  minder: boolean;
  /** "X ko", "X ke liye", "X-க்கு", "for X", "give X". */
  to: boolean;
  /** "X ko" or "give X" with a medicine right after it. */
  given: "to" | "give" | null;
  /** "Tina Ascoril 5 ml": the medicine is the very next word. */
  bare: boolean;
  /** "X ji", "X aap", "X, you". */
  call: "ji" | "you" | null;
  /** "Sunita, aap Shelcal lena": spoken to, and given something of their own. */
  told: boolean;
  /** "X ko bukhar hai", "X has cough". */
  ill: boolean;
  also: boolean;
  /** "Had it last week". */
  gone: boolean;
  /** "The older one", "chhote ko", "the 6 year old": nobody's name, and still one of two. */
  label: string | null;
};

/** Capitalised words that open a sentence, or stand where a name could. */
export const NOT_NAMES =
  "doctor|dr|mother|father|wife|husband|patient|daughter|son|nurse|sister|brother|relative|mummy|papa|beta|beti|baby|child|both|all|the|this|that|these|those|he|she|they|we|you|i|it|and|but|or|for|give|take|yes|no|ok|okay|tab|tablet|tablets|cap|capsule|capsules|syp|syrup|inj|injection|drops|cream|gel|ointment|spray|inhaler|lotion|sachet|tonic|one|two|three|four|five|six|seven|eight|nine|ten|half|ek|do|teen|chaar|paanch|raat|subah|dopahar|shaam|din|roz|aaj|kal|ab|aur|haan|nahi|theek|dono|sab|sabko|isko|usko|unko|inko|iske|uske|jisko|kisko|kisi|aap|main|mera|meri|mere|unka|unki|uski|uska|dawai|goli|paani|khane|khana|dard|monday|tuesday|wednesday|thursday|friday|saturday|sunday|somvar|mangalvar|budhvar|guruvar|shukravar|shanivar|ravivar|itvar|january|february|march|april|may|june|july|august|september|october|november|december|morning|night|evening|afternoon|today|tomorrow|now|then|also|after|before|with|without|if|when|every|daily|next|review|come|start|stop|continue|same|only|rx|adv|bp|ecg|cbc|ors|sugar|water|milk|food|rest|steam|weight|age|name|naam|umar|report|test|x|hospital|surgery|twins|weeks|days|months|years|on|in|at|to|of|from|by|till|until|last|her|his|your|my|our|please|use|apply|put|wash|drink|avoid|not|new|old|left|right|temp|temperature|pulse|hb|spo2|day|bed|room|grade|stage|category|dose|platelets|platelet|wbc|tsh|creatinine|crp|esr|inr|height|ht|wt|visit|case|pt|token|class|level|score|eat|walk|do|get|keep|call|bring|no|nurse|teacher|maam|sir|madam|ji|sirf|phir|agar|jab|christmas|diwali|holi|eid|india|english|hindi|tamil";

/** Words that stand before "ko", "ke liye", "you" or an age and are nobody's name. The page's own lists of everyday words are used too. */
const PLAIN_WORDS =
  "liye|how|been|swell|ena|una|ungal|engal|enga|unga|avangal|ivangal|edhu|yaarukku|iru|irukku|irukkum|irukka|show|shows|change|clean|please|help|check|explain|bachchon|bacchon|bachon|beton|betiyon|betiyan|ladkon|ladkiyon|baccho|bachcho|pasanga|pasangal|kuzhandhaigal|kuzhandhainga|bahar|andar|upar|neeche|saath|yahan|wahan|do|ek|kya|kab|kaun|kaise|kaisa|kaisi|kitna|kitne|kitni|kahan|kyun|kyon|kaam|batao|bataiye|bataye|bolo|boliye|suno|suniye|dekho|dekhiye|dikhao|chaliye|chalo|abhi|phir|fir|agar|lekin|magar|kyunki|isliye|aise|waise|bahut|thoda|thodi|zyada|kam|roz|rozana|hafta|hafte|mahina|mahine|saal|sal|umar|umra|naam|log|logon|sabhi|sabko|kisi|jisko|kisko|jise|kise|inhe|unhe|ise|use|usse|isse|inse|unse|inka|inki|inke|unka|unki|unke|iska|iski|iske|uska|uski|uske|yeh|ye|woh|wo|us|is|in|un|hum|humko|hume|hamare|hamari|tumhe|tumko|aapko|aapka|aapki|aapke|mujhe|mujhko|khud|apne|apni|apna|doosra|doosre|dusra|dusre|dusri|doosri|pehla|pehle|pehli|teesra|bada|bade|badi|chhota|chhote|chhoti|chota|chote|choti" +
  "|raat|subah|shaam|dopahar|savere|sone|khane|khaane|peene|uthne|neend|khana|naashta|nashta|lunch|dinner|breakfast|bedtime|noon|midnight|weekend|somvar|mangalvar|budhvar|guruvar|shukravar|shanivar|ravivar|itvar|itwaar" +
  "|pet|gala|gale|sir|sar|kamar|ghutna|ghutne|ghutno|ghutnon|pair|pairon|haath|haathon|aankh|aankhon|kaan|kaano|naak|daant|dil|chhati|chaati|seena|seene|gardan|kandha|kandhe|pith|peeth|khoon|haddi|haddiyon|skin|chamdi|baal|muh|munh|jeebh|taakat|takat|kamzori|kamjori|thakan|gas|pain|sujan|dard|bimari|beemari|bimar|beemar|marz|infection|allergy|sardi|zukam|bukhar|khaansi|khansi|ulti|dast|chakkar|khujli|jalan|zakhm|chot|ghaav" +
  "|patient|patients|mareez|mariz|aurat|aadmi|admi|mahila|purush|log|ladka|ladke|ladki|vyakti|uncle|aunty|auntie|bhaiya|bhabhi|bhabhiji|chacha|chachi|mama|mami|mausi|bua|sahab|saab|male|female|man|men|woman|women|lady|gentleman|boy|girl|boys|girls|people|person|family|everyone|everybody|anyone|someone|nobody|who|whom|whose|elder|older|younger|other|others|another|first|second|third|both|each|every|years|year|old|months|month|weeks|week|days|day|hours|hour|minutes|kilo|kilos|weight|weighs|height|name|named|age|aged|about|almost|nearly|around|only|just|since|ago|last|next|till|until|for|from|with|without|because|maybe|really|actually|basically|usually|sometimes|always|never|today|tomorrow|yesterday|tonight|morning|night|evening|afternoon|monday|tuesday|wednesday|thursday|friday|saturday|sunday|once|twice|thrice|daily|weekly|oral|orally|nasal|local|topical|half|full|empty|stomach|throat|chest|head|back|knee|knees|leg|legs|hand|hands|foot|feet|eye|eyes|ear|ears|nose|tooth|teeth|skin|hair|heart|blood|bone|bones|sleep|strength|weakness|swelling|smoking|drinking|alcohol|diabetes|sugar|pressure|thyroid|asthma|operation|surgery|marriage|married|pregnancy|delivery|problem|issue|trouble|complaint|history|report|reports|test|tests|scan|xray|x-ray|medicine|medicines|medication|treatment|course|dose|doses|hospital|clinic|school|office|job|work|home|house|water|food|milk|tea|coffee|fruit|fruits|vegetables|salt|oil|rice|bread|egg|eggs|good|great|fine|better|worse|bad|sure|sorry|thanks|thank|hello|namaste|welcome|look|listen|tell|says|said|told|asked|feels|feeling|having|getting|taking|going|coming|been|started|stopped|okay|now|then|also|too|so|but|and|or|if|when|while|where|what|which|that|this|these|those|there|here|not|don't|does|did|has|have|had|was|were|will|would|should|could|must|may|might|let|make|made|lost|lose|losing|gained|gain|gaining|reduced|dropped|lifts|carries|ghata|ghat|badha|badh|want|wants|need|needs|like|very|much|many|more|less|some|any|all|same|new|again|after|before|during|between|through|onset|chronic|acute|known|case|hypertensive|diabetic|asthmatic|pregnant|smoker|housewife|driver|farmer|teacher|student|engineer|retired" +
  "|naan|naanga|neenga|avan|aval|avar|avanga|ivan|ival|ivar|ivanga|idhu|adhu|enna|eppo|evlo|yaaru|yaarukku|yaar|raathiri|kaalaila|kaalai|madhiyam|saayangaalam|naalu|naal|vaaram|maasam|vayasu|kilo|romba|konjam|thookam|vali|juram|kaichal|sali|irumal|doctor" +
  "|बच्चों|बेटों|बेटियों|लड़कों|लड़कियों|पोते|पोती|नाती|अंदर|ऊपर|नीचे|साथ|यहां|वहां|क्या|कब|कौन|कैसे|कैसा|कैसी|कितना|कितने|कितनी|कहां|क्यों|काम|बताओ|बताइए|बोलो|बोलिए|सुनो|सुनिए|देखो|देखिए|दिखाओ|चलिए|चलो|अभी|फिर|अगर|लेकिन|मगर|क्योंकि|इसलिए|ऐसे|वैसे|बहुत|थोड़ा|थोड़ी|ज्यादा|ज़्यादा|कम|रोज|रोज़|रोज़ाना|हफ्ता|हफ्ते|महीना|महीने|साल|उम्र|नाम|लोग|लोगों|सभी|सब|सबको|किसी|जिसको|किसको|जिसे|किसे|इनको|उनको|इसको|उसको|लिए|इन्हें|उन्हें|इसे|उसे|इसका|इसकी|इसके|उसका|उसकी|उसके|इनका|इनकी|इनके|उनका|उनकी|उनके|यह|ये|वह|वो|इस|उस|इन|उन|हम|हमें|हमको|हमारे|हमारी|हमारा|तुम्हें|तुमको|आपको|आपका|आपकी|आपके|मुझे|मुझको|मेरा|मेरी|मेरे|खुद|अपने|अपनी|अपना|दूसरा|दूसरे|दूसरी|पहला|पहले|पहली|तीसरा|बड़ा|बड़े|बड़ी|छोटा|छोटे|छोटी|दोनों|दोनो|सिर्फ|केवल|घर|बाहर" +
  "|रात|सुबह|शाम|दोपहर|सवेरे|सोने|खाने|पीने|उठने|नींद|खाना|नाश्ता|नाश्ते|लंच|डिनर|सोमवार|मंगलवार|बुधवार|गुरुवार|शुक्रवार|शनिवार|रविवार|इतवार|पेट|गला|गले|सिर|सर|कमर|घुटना|घुटने|घुटनों|पैर|पैरों|हाथ|हाथों|आंख|आंखों|आँख|आँखों|कान|कानों|नाक|दांत|दांतों|दिल|छाती|सीना|सीने|गर्दन|कंधा|कंधे|पीठ|खून|हड्डी|हड्डियों|त्वचा|स्किन|चमड़ी|बाल|मुंह|जीभ|नाखून|ताकत|कमजोरी|कमज़ोरी|थकान|गैस|दर्द|सूजन|बीमारी|बीमार|इन्फेक्शन|इंफेक्शन|एलर्जी|सर्दी|जुकाम|ज़ुकाम|बुखार|खांसी|उल्टी|दस्त|चक्कर|खुजली|जलन|चोट|घाव|शुगर|बीपी|थायराइड" +
  "|मरीज|मरीज़|पेशेंट|औरत|आदमी|महिला|पुरुष|लड़का|लड़के|लड़की|अंकल|आंटी|भैया|भाभी|चाचा|चाची|मामा|मामी|मौसी|बुआ|साहब|डॉक्टर|डाक्टर|सिस्टर|नर्स|वजन|वज़न|किलो|दवा|दवाई|दवाइयां|दवाइयों|गोली|गोलियां|सिरप|क्रीम|मलहम|इंजेक्शन|ड्रॉप्स|टेबलेट|टैबलेट|कैप्सूल|जांच|टेस्ट|रिपोर्ट|एक्सरे|ऑपरेशन|अस्पताल|क्लिनिक|स्कूल|पानी|दूध|चाय|नमक|तेल|चावल|फल|ठीक|अच्छा|अच्छी|अच्छे|नमस्ते|धन्यवाद|शुक्रिया|हुआ|हुई|हुए|था|थी|थे|है|हैं|हूं|रहा|रही|रहे|बाद|समय|बार|दिन|दिनों|हर|आज|कल|परसों|अब|तब|जब|तो|भी|ही|और|या|पर|में|से|तक|को|का|की|के|ने" +
  "|எங்கள்|எது|எல்லார்|குழந்தைகள்|குழந்தைங்க|குழந்தைங்கள்|பசங்க|பசங்கள்|பிள்ளைகள்|பிள்ளைங்க|பிள்ளை|பேரன்|பேத்தி|வெளிய|வெளியே|உள்ள|மேல|கீழ|நான்|நாங்க|நாங்கள்|நீங்க|நீங்கள்|நீ|அவன்|அவள்|அவர்|அவங்க|அவங்கள்|இவன்|இவள்|இவர்|இவங்க|இது|அது|இந்த|அந்த|என்|என்ன|என்னோட|எங்க|உங்க|உங்கள்|உங்களோட|எப்போ|எப்படி|எவ்வளவு|எத்தனை|யார்|யாரு|எல்லார்|எல்லோர்|எல்லாம்|ரெண்டு|இரண்டு|பேர்|பேரு|பெயர்|வயசு|வயது|நாள்|நாளா|நாளைக்கு|வாரம்|மாசம்|மாதம்|வருஷம்|கிலோ|எடை|வெயிட்|ரொம்ப|கொஞ்சம்|இப்போ|அப்புறம்|அப்ப|பிறகு|முன்னாடி|தினமும்|இன்னைக்கு|நாளை|நேத்து|மட்டும்|கூட|சரி|நல்ல|நல்லா|வணக்கம்|நன்றி|டாக்டர்|நர்ஸ்|சிஸ்டர்|பேஷண்ட்|நோயாளி|பெண்|ஆண்|ஆள்|பெரிய|சின்ன" +
  "|காலை|காலையில்|காலைல|மதியம்|சாயங்காலம்|மாலை|ராத்திரி|இரவு|நைட்|தூக்கம்|தூங்க|தூங்கும்|சாப்பாடு|சாப்பாட்டு|டிபன்|திங்கள்|செவ்வாய்|புதன்|வியாழன்|வெள்ளி|சனி|ஞாயிறு|வயிறு|வயித்து|வயிற்று|தொண்டை|தலை|தலைவலி|இடுப்பு|முதுகு|முட்டி|முழங்கால்|கால்|கை|கண்|காது|மூக்கு|பல்|நெஞ்சு|கழுத்து|தோள்|ரத்தம்|எலும்பு|தோல்|வாய்|நாக்கு|நகம்|முடி|வலி|மூட்டுவலி|வீக்கம்|காய்ச்சல்|ஜுரம்|சளி|இருமல்|வாந்தி|பேதி|அரிப்பு|எரிச்சல்|மயக்கம்|தலைசுற்றல்|சுகர்|பிபி|பிரஷர்|தைராய்டு|சத்து|பலம்|அசதி|சோர்வு|கேஸ்|அலர்ஜி|இன்ஃபெக்ஷன்|வீடு|வீட்டு|வீட்ல|ஸ்கூல்|ஆஸ்பத்திரி|தண்ணி|தண்ணீர்|பால்|மருந்து|மாத்திரை|சிரப்|ஊசி|க்ரீம்|டெஸ்ட்|ரிப்போர்ட்|உடம்பு|இருக்கு|இருக்கா|இருக்காங்க|இல்ல|இல்லை|வேளை|வேளைக்கு|தடவை|ஒரு|ஒண்ணு";
const NOBODY = new Set(`${NOT_NAMES}|${PLAIN_WORDS}`.split("|"));
const folded = (w: string) => plain(w).trim();
const NOBODY_FOLDED = new Set([...NOBODY].map(folded));
const letters = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}]/gu, "");

/** "பிரியாவுக்கு" is பிரியா, "அருணுக்கு" is அருண், and "karthikku" is karthi. */
function unbent(word: string): { base: string; dative: boolean } {
  // "சரோஜாம்மா, நீங்க ...": a respectful ending, and the same சரோஜா.
  const amma = /^(.{3,})(?:யம்மா|ம்மா|யக்கா|க்கா|ண்ணா)$/u.exec(word);
  if (amma) return { base: amma[1], dative: false };
  const tamil = /^(.{2,}?)(வுக்கு|க்கு)(?:ம்|காக)?$/u.exec(word);
  if (tamil) return { base: tamil[2] === "க்கு" ? tamil[1].replace(/ு$/u, "்") : tamil[1], dative: true };
  const latin = /^(\p{L}{3,}?)(?:v?ukku|kku)(?:m|ga)?$/u.exec(word);
  return latin ? { base: latin[1], dative: true } : { base: word, dative: false };
}

/** "Hysterectomy", "hypothyroid", "एंजियोप्लास्टी": no list holds every illness and operation, and their endings give most away. */
const ILLNESS = /(?:itis|ectomy|otomy|plasty|aemia|emia|osis|asis|opathy|oma|gram|graphy|scopy|algia|tension|tensive|thyroid|thyroidism|betes|betic|lepsy|raine|cardia|uria|rrhoea|rrhea|syndrome|disease|disorder|fever|ache|pain|failure|attack|stroke|parkinsons?|cancer|tumou?r|stones?|ulcers?|piles|fracture)$|(?:प्लास्टी|टॉमी|ग्राफी|स्कोपी|थायराइड|टेंशन|டமி|பிளாஸ்டி|டென்ஷன்|தைராய்டு)$/u;
function couldBeName(word: string, isMedicine: (w: string) => boolean): boolean {
  const w = folded(word);
  if (letters(word).length < 3 || !w || /\d/.test(w) || /['’]/.test(word) || ILLNESS.test(w)) return false;
  return !NOBODY_FOLDED.has(w) && !KIN_ALL.has(word.toLowerCase()) && !KIN_TAMIL[word] && !find(` ${w} `, `${GRAMMAR}|${EVERYDAY}`) && !conceptsIn(word).length && !isMedicine(word);
}

/** The Tamil words as they stand on their own. `whose.ts` keeps the stems that go before "க்கு". */
const KIN_TAMIL: Record<string, Kin> = { அம்மா: "mother", அப்பா: "father", பையன்: "son", மகன்: "son", பொண்ணு: "daughter", மகள்: "daughter", குழந்தை: "child", பாப்பா: "child", கணவர்: "husband", புருஷன்: "husband", மனைவி: "wife", பொண்டாட்டி: "wife", பாட்டி: "grandmother", தாத்தா: "grandfather", அண்ணன்: "brother", பேரன்: "child", பேத்தி: "child", தம்பி: "brother", அக்கா: "sister", தங்கச்சி: "sister", மாமியார்: "mother-in-law", மாமனார்: "father-in-law" };
const KIN_ALL = new Set(`${KIN_WORDS}|sister`.split("|"));
const KIN = `${KIN_WORDS}|sister|${Object.keys(KIN_TAMIL).join("|")}`;
const kinOf = (w: string): Kin | null => (w === "sister" ? "sister" : (KIN_TAMIL[w] ?? kinWord(w) ?? null));
const HIS = "iski|iska|iske|uski|uska|uske|inki|inka|inke|unki|unka|unke|her|his|their|इसकी|इसका|उसकी|उसका|इनकी|इनका|उनकी|उनका|அவன்|அவள்|அவர்|அவங்க|இவன்|இவள்|இவர்|இவங்க|avan|aval|avar|ivan|ival|ivar";
const ME = "main|i|i'm|i am|मैं|naan|நான்";
const COP = "is|hai|है|हैं|hain|ka|ki|ke|का|की|के|ko|को|ji|जी|age|aged|umar|umra|उम्र|also|bhi|भी|now|just|only|abhi|turned|and|he is|she is|he's|she's";
const YEARS = "years?|yrs?|yr|saal|sal|baras|साल|बरस|वर्ष|வயசு|வயது|vayasu|vayasa";
const MONTHS = "months?|mahine|mahina|महीने|महीना|மாசம்|மாதம்|maasam";
const KILO = "kilos?|kgs?|किलो|கிலோ";
const PAST = "se|since|ago|back|pehle|from|से|पहले|முன்னாடி";

/** "Salim bhai", "Lakshmi amma": a title after the name, and not a relation of theirs. */
const HONOUR = "ji|bhai|bhaiya|ben|behen|didi|amma|anna|akka|saab|sahab|sahib|sir|madam|aunty|uncle|जी|भाई|भैया|बहन|दीदी|साहब|अम्मा|அம்மா|அண்ணா|அக்கா|சார்|மேடம்";
const JI = `(?: (?:${HONOUR}))?`;
const TO = new RegExp(`^${JI} (?:ko|ke liye|को|के लिए)(?= )`, "u");
const AGE = new RegExp(`^(?: (?:${COP}))* (\\d{1,3}(?:\\.\\d+)?) (?:(${YEARS})|(${MONTHS})|(${KILO})|(m|f|male|female))(?: old)?(?= )(?! (?:${PAST}) )(?:(?: (?:${COP}))* (\\d{1,3}(?:\\.\\d+)?) (?:${KILO})(?= ))?`, "u");
const BARE_AGE = new RegExp(`^(?: (?:${COP}|hoon|हूं))* (\\d{2})(?= )(?! (?:mg|ml|mcg|%|x|times|days?|din|दिन|weeks?|drops?|units?|${KILO}|${MONTHS}|saal (?:${PAST})|years? (?:${PAST})) )`, "u");
const ILL_LINK = new RegExp(`^${JI} (?:ko|को|has|is|have|having|had|got|ke|ki|ka|के|की|का|also|bhi|भी|के भी|dono)(?= )`, "u");
const UNWELL = "bp|b p|sugar|thyroid|pressure|diabetes|asthma|शुगर|बीपी|थायराइड|प्रेशर|சுகர்|பிபி|பிரஷர்|தைராய்டு|beemar|bimar|bimaar|sick|unwell|ill|down|taklif|takleef|dikkat|theek nahi|बीमार|तकलीफ|दिक्कत|ठीक नहीं|உடம்பு|சரியில்ல|pain|dard|दर्द|வலி|வலிக்குது|cold|worms|keede|कीड़े|sardi|zukam|सर्दी|जुकाम|infection";
const GONE = "had|was|were|thi|tha|the|hui thi|hua tha|last week|last month|pichhle|pichle|था|थी|थे|पिछले|இருந்தது|இருந்துச்சு|வந்தது|வந்துச்சு|போன|irundhadhu|irundhuchu";
const ALSO = "bhi|भी|also|too|as well";
const SHOULD = /^ (?:(?:should|must|can|needs to|has to|will)(?: also)? (?:take|have|use|start|get)|needs|takes|gets)(?= )/u;
const YOU = new RegExp(`^${JI} (?:aap|tum|you|आप|तुम|neenga|நீங்க|நீங்கள்|நீ)(?= )`, "u");
const NAMED = new RegExp(` (?:name is|name|naam|नाम|பேர்|பேரு|பெயர்|peru|per)(?: (?:is|hai|है))? $`, "u");
const I_AM = new RegExp(` (?:i am|i'm|im|main|मैं|naan|நான்|this is|ye|yeh|यह|ये|இது|idhu) $`, "u");
const KIN_BEFORE = new RegExp(` (?:(${HIS}) )?(${KIN})(?: (?:is|hai|है|ji|जी|named|(?:ka|ki|का|की) (?:naam|नाम)|பேர்|name is))? $`, "u");
const KIN_AFTER = new RegExp(`^(?: (?:hoon|hu|हूं))?(?: and)? (?:${HIS}) (${KIN})(?= )`, "u");

const SIGN = new RegExp(`^[\\s,]*(?:(?:${HONOUR})(?![\\p{L}\\p{M}])[\\s,]*)?(?:(?:aap|tum|you|आप|तुम|neenga|நீங்க|நீங்கள்|நீ|ko|ke liye|को|के लिए)(?![\\p{L}\\p{M}]))?`, "iu");

/** After "meri patni" a name is followed by one of these, and "papa cigarette peete hain" is not about a Cigarette. */
const JOINT = /^ (?:and|aur|और|bhi|भी|also|too|hoon|हूं|hai|hain|है|हैं|is|has|have|had|ka|ki|ke|का|की|के|ne|ने|aayi|aaya|aaye|आई|आया|he|she|we|\d)(?= )/u;

/** Between a name and the medicine right after it: "Hetal ben Thyronorm", "Kashif take Forcan". */
const BARE = new RegExp(`^\\s+(?:(?:${HONOUR})\\s+)?(?:(?:take|use|have|start)\\s+)?(?:(?:tab|cap|syp|syrup)\\s+)?$`, "iu");

/** Everybody a sentence shows by what is said of them, in the order said. Whether they are somebody is for `peopleIn` to decide. */
export function sights(text: string, isMedicine: (w: string) => boolean): Sight[] {
  const out: Sight[] = labels(text);
  const label = /^\s*\p{L}[\p{L}\p{M} .'-]{0,20}:\s*/u.exec(text)?.[0].length ?? 0;
  const words = [...text.matchAll(/[\p{L}\p{M}]+(?:['’][\p{L}\p{M}]+)?/gu)].filter((m) => m.index >= label).map((m) => ({ word: m[0], start: m.index, end: m.index + m[0].length, ...unbent(m[0]) }));
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (!couldBeName(w.base, isMedicine) || (w.dative && kinDative(w.word)) || out.some((o) => o.label && o.start < w.end && w.start < o.end)) continue;
    const before = plain(text.slice(Math.max(label, w.start - 60), w.start));
    const kinBefore = KIN_BEFORE.exec(before);
    const named = NAMED.test(before);
    // "I am Anil Kumar, 50": the second word is the rest of the name.
    const next = words[i + 1];
    const surname = (kinBefore || named || I_AM.test(before)) && next && /^\s+$/.test(text.slice(w.end, next.start)) && !w.dative && couldBeName(next.base, isMedicine) ? next : null;
    const { end, dative } = surname ?? w;
    const raw = text.slice(end, end + 110);
    const after = plain(raw);
    const said = /^[^.;!?।]*/u.exec(raw)![0];
    const near = said.split(/\s+/).filter(Boolean).slice(0, 7).join(" ");
    const afterKin = KIN_AFTER.exec(after);
    const intro = named || (I_AM.test(before) && (!!afterKin || /^\s*(?:[,.।]|$)/.test(raw) || /^ (?:hoon|hun|hu|हूं|and|aur|और|bol|speaking|here|\d)/u.test(after)));
    // "रिया, छह साल" is her age. "Daane nikle hain, barah saal" is not the age of the word before the comma.
    const pause = /^([^,;]*)[,;]/.exec(raw)?.[1] ?? null;
    const reach = pause === null || !/[\p{L}\p{N}]/u.test(pause.replace(SIGN, "")) || /\d/.test(plain(pause)) ? after : plain(pause);
    const age = AGE.exec(reach);
    // "harish 40 bp telma 40 od": a dictated line opens with the name and the age.
    const opens = /^\s*(?:next\s+|patient\s+)?$/iu.test(text.slice(label, w.start)) && (conceptsIn(near).length > 0 || !!find(plain(near), UNWELL));
    const bare = !age && (intro || kinBefore || opens) ? BARE_AGE.exec(reach) : null;
    const to = dative || TO.test(after);
    const lead = / (?:for|give|to)(?: (?:baby|master|little|mr|mrs|ms|miss|smt|shri))? $/u.exec(before)?.[0] ?? "";
    const you = YOU.exec(after);
    const ji = new RegExp(`^ (?:${HONOUR})(?= )`, "u").test(after);
    const link = dative || ILL_LINK.test(after);
    const medicine = words.find((x) => x.start >= end && isMedicine(x.word));
    const should = SHOULD.test(after) ? (/^\s+(?:(?:should|must|can|needs to|has to|will)(?: also)?\s+\p{L}+|needs|takes|gets)/iu.exec(raw)?.[0].length ?? 0) : 0;
    const signEnd = end + (should || (you || TO.test(after) || ji ? raw.length - raw.replace(SIGN, "").length : 0));
    // "Bahar ka khana doctor, kal se ulti hai": what comes after the comma is about somebody else.
    const own = dative || /^ (?:ko|को|has|is|have|had|got)(?= )/u.test(after) ? near : near.split(",")[0];
    const ill = link && (conceptsIn(own).length > 0 || !!find(plain(own), UNWELL)) && !words.slice(i + 1, i + 6).some((x) => x.start < end + near.length && isMedicine(x.word));
    const nextWord = words.find((x) => x.start >= signEnd && !/^(?:bhi|भी|tab|tablet|cap|capsule|syp|syrup|सिरप|टैब|சிரப்|a|some|the)$/iu.test(x.word));
    const minder = (!!afterKin && intro) || (!!kinBefore?.[1] && !!find(before, ME));
    const s: Sight = {
      name: surname ? `${w.base} ${surname.base}` : w.base,
      start: lead ? w.start - (text.slice(0, w.start).length - text.slice(0, w.start).replace(/(?:for|give|to)\s+(?:(?:baby|master|little|mrs?|ms|miss|smt|shri)\.?\s+)?$/iu, "").length) : w.start,
      end: Math.max(end, signEnd),
      age: age && !age[4] ? Number(age[1]) / (age[3] ? 12 : 1) : bare ? Number(bare[1]) : null,
      kg: age ? (age[4] ? Number(age[1]) : age[6] ? Number(age[6]) : null) : null,
      sexed: !!age?.[5] || (opens && !!bare) || (!!age?.[2] && /^ (?:years? |yrs? |saal )?(?:old )?(?:m|f|male|female|purush|mahila)(?= )/.test(after.slice(age[0].length))),
      kin: afterKin ? kinOf(afterKin[1]) : kinBefore && (JOINT.test(after) || /^\s*(?:[,.।;]|$)/.test(raw) || / (?:is|hai|है|naam|नाम|name|named|பேர்) $/u.test(before) || dative || to || you || ji || age || bare) ? kinOf(kinBefore[2]) : null,
      intro,
      minder,
      to: (to || !!lead || SHOULD.test(after)) && !TOLD.test(text.slice(Math.max(end, signEnd))) && !(/(?:ne|ने)$/u.test(w.base) && !dative),
      given: nextWord && isMedicine(nextWord.word) && /^[\s,]*(?:\p{L}+\s+)?$/u.test(text.slice(signEnd, nextWord.start)) ? (SHOULD.test(after) ? "to" : to && !dative && / (?:ko|को)$/u.test(TO.exec(after)?.[0] ?? "") ? "to" : / give /.test(lead) ? "give" : null) : null,
      bare: !to && BARE.test(text.slice(end, medicine?.start ?? end)),
      call: ji ? "ji" : you ? "you" : null,
      told: !!you && /(?:^|[.,;:!?।])\s*(?:(?:aur|and|ab|now|और|अब)\s+)?$/iu.test(text.slice(0, w.start)) && takesIt(said) === "takes" && words.some((x) => x.start > end && x.start < end + said.length && isMedicine(x.word)),
      ill,
      also: !!find(plain(near.split(",")[0]), ALSO) || /க்கும்$/u.test(w.word),
      gone: ill && !!find(plain(near), GONE),
      label: null,
    };
    if (s.age !== null || s.kg !== null || s.kin || s.intro || s.to || s.call || s.ill || s.bare) out.push(s);
    if (surname) i++;
  }
  return out.sort((a, b) => a.start - b.start);
}
const kinDative = (w: string) => new RegExp(`^(?:${KIN_WORDS})[\\s-]*(?:v|n|r)?[ui]?kk?u`, "iu").test(w);

const ONE = "wale|wali|bachche|bacche|bachchi|bachcha|bete|beti|beta|bhai|behen|ladke|ladki";
const ONE_HI = "वाले|वाली|बच्चे|बच्ची|बेटे|बेटी|भाई|बहन|लड़के|लड़की";
const KID = "one|child|kid|boy|girl|son|daughter|brother|sister|baby";
const E = "(?![\\p{L}\\p{M}])";
const W = "(?<![\\p{L}\\p{M}])";
const LABELS: [string, RegExp][] = [
  ["elder", new RegExp(`${W}(?:bade|badi|bada)(?:\\s+(?:${ONE}))?\\s+(?:ko|ke liye)${E}|${W}(?:बड़े|बड़ी)(?:\\s+(?:${ONE_HI}))?\\s+(?:को|के लिए)${E}|${W}(?:for|give)\\s+(?:the |your |my )?(?:older|elder|bigger|big)(?:\\s+(?:${KID}))?${E}|${W}(?:பெரியவனு|பெரியவளு|பெரியவரு|பெரிய\\s+(?:பையனு|பொண்ணு|குழந்தை))க்கு${E}`, "giu")],
  ["younger", new RegExp(`${W}(?:chhote|chhoti|chote|choti)(?:\\s+(?:${ONE}))?\\s+(?:ko|ke liye)${E}|${W}(?:छोटे|छोटी)(?:\\s+(?:${ONE_HI}))?\\s+(?:को|के लिए)${E}|${W}(?:for|give)\\s+(?:the |your |my )?(?:younger|smaller|small|little)(?:\\s+(?:${KID}))?${E}|${W}(?:சின்னவனு|சின்னவளு|சின்னவரு|சின்ன\\s+(?:பையனு|பொண்ணு|குழந்தை))க்கு${E}`, "giu")],
  ["first", new RegExp(`${W}(?:ek|एक)\\s+(?:ko|को)${E}|${W}(?:pehle|pehli)\\s+(?:${ONE})\\s+(?:ko|ke liye)${E}|${W}(?:पहले|पहली)\\s+(?:${ONE_HI})\\s+(?:को|के लिए)${E}|${W}(?:for|give)\\s+the\\s+first\\s+(?:${KID})${E}`, "giu")],
  ["second", new RegExp(`${W}(?:doosre|dusre|doosri|dusri)(?:\\s+(?:${ONE}))?\\s+(?:ko|ke liye)${E}|${W}(?:दूसरे|दूसरी)(?:\\s+(?:${ONE_HI}))?\\s+(?:को|के लिए)${E}|${W}(?:for|give)\\s+the\\s+(?:second|other)\\s+(?:${KID})${E}`, "giu")],
];
const BY_AGE = new RegExp(`${W}(?:(?:for|give)\\s+the\\s+)?([\\p{L}\\p{M}\\d]+)[\\s-]*(?:saal|साल|years?|வயசு)(?:[\\s-]*old${E}|(?:\\s+(?:ke|ki|ka|के|की|का|${ONE}|${ONE_HI}|பையனு|பொண்ணு|குழந்தை))+\\s*(?:ko|ke liye|को|के लिए|க்கு)${E})`, "giu");
/** "Bade ko ..., chhote ko ...": two people nobody named. */
function labels(text: string): Sight[] {
  const none = { age: null, kg: null, sexed: false, kin: null, intro: false, minder: false, to: true, given: null, bare: false, call: null, told: false, ill: false, also: false, gone: false };
  const found = LABELS.flatMap(([label, re]) => [...text.matchAll(re)].map((m) => ({ ...none, name: label, label, start: m.index, end: m.index + m[0].length })));
  const aged = [...text.matchAll(BY_AGE)].flatMap((m) => {
    const n = Number(folded(m[1]));
    return n > 0 && n < 100 && (/^(?:for|give)/i.test(m[0]) || !/old$/i.test(m[0])) ? [{ ...none, name: `${n} years`, label: `${n} years`, age: n, start: m.index, end: m.index + m[0].length }] : [];
  });
  return [...found, ...aged];
}

/** Whether the words after somebody's name have them take it, or give it to somebody else. */
export function takesIt(text: string): "takes" | "gives" | null {
  const [t, g] = [text.search(TAKE), text.search(GIVE)];
  return g >= 0 && (t < 0 || g < t) ? "gives" : t >= 0 ? "takes" : null;
}
