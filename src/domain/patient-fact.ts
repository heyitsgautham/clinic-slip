// Advice, tests and referrals on the patient's half.
// Nothing here is translated by a model. The patient gets the doctor's own words when they were in the patient's language,
// a checked phrase when the advice is one of the common ones, and the English line in every other case.

import type { Evidence, FactLine, MedicineLine, Pad, PatientLang, Segment } from "./types";
import { mentionsIn } from "./orphans";
import { conditionPhrase, PHRASES } from "./patient-text";
import { find, isIndic, plain, tokens } from "./text";

/** The whole line must match, so "Avoid cold drinks and rice" is not cut down to "Avoid cold drinks". {n} is a number from the line. */
export const ADVICE: { id: string; en: string; match: string; hi: string; ta: string }[] = [
  { id: "fluids", en: "Drink plenty of water and fluids", match: "(?:drink |take |have )?(?:plenty of|lots of|more|adequate|enough|extra) (?:water|fluids?|liquids?|oral fluids|water and fluids|fluids and water)(?: orally)?|drink (?:water|fluids) (?:well|often|frequently)|(?:increase|good) (?:fluid|water) intake|stay hydrated|keep hydrated|plenty (?:fluids|water)", hi: "पानी और तरल चीज़ें ज़्यादा पिएं", ta: "தண்ணீர், நீர் ஆகாரம் அதிகம் குடிக்கவும்" },
  { id: "warmplenty", en: "Drink plenty of warm water", match: "(?:drink |take |have )?(?:plenty of|lots of|more|enough) (?:warm|lukewarm|hot) water", hi: "खूब गुनगुना पानी पिएं", ta: "வெதுவெதுப்பான தண்ணீர் நிறைய குடிக்கவும்" },
  { id: "warmwater", en: "Drink warm water", match: "(?:drink |take |have )?(?:only )?(?:warm|lukewarm|hot) water(?: only| to drink)?", hi: "गुनगुना पानी पिएं", ta: "வெதுவெதுப்பான தண்ணீர் குடிக்கவும்" },
  { id: "warmfluids", en: "Drink warm fluids", match: "(?:drink |take |have )?(?:plenty of |lots of |more )?(?:warm|hot) (?:fluids?|liquids?|drinks?)", hi: "गरम तरल चीज़ें पिएं", ta: "சூடான பானங்கள் குடிக்கவும்" },
  { id: "rest", en: "Rest", match: "(?:take |complete |adequate |good |proper |bed |enough |get )?rest(?: at home| well)?|take (?:complete|adequate|good|proper|bed|enough) rest", hi: "आराम करें", ta: "ஓய்வு எடுக்கவும்" },
  { id: "outside", en: "Avoid outside food", match: "(?:avoid|no|do not eat|don't eat|do not have|stop) (?:eating )?(?:outside|street|hotel|junk) food", hi: "बाहर का खाना न खाएं", ta: "வெளி உணவு சாப்பிட வேண்டாம்" },
  { id: "alcohol", en: "No alcohol", match: "(?:avoid|no|do not (?:drink|take)|don't (?:drink|take)|stop) alcohol(?: during (?:the )?(?:treatment|course|this)| with this medicine| while on (?:the |this )?medicine)?", hi: "शराब न पिएं", ta: "மது அருந்த வேண்டாம்" },
  { id: "smoking", en: "No smoking", match: "(?:avoid|no|stop|quit|do not|don't) (?:smoking|smoke)(?: completely| fully| totally)?", hi: "बीड़ी-सिगरेट न पिएं", ta: "புகை பிடிக்க வேண்டாம்" },
  { id: "course", en: "Finish the full course", match: "(?:finish|complete|take) (?:the )?(?:full |whole |entire )?(?:course|antibiotic course|course of (?:antibiotics?|medicines?|tablets))(?: of (?:antibiotics?|medicines?|tablets))?", hi: "दवा का पूरा कोर्स करें, बीच में न छोड़ें", ta: "மருந்தை முழு நாட்களும் எடுக்கவும், நடுவில் நிறுத்த வேண்டாம்" },
  { id: "worse", en: "Come back sooner if it gets worse", match: "(?:come back|return|come|show|review|report|visit)(?: back)?(?: sooner| earlier| immediately| at once| early)? if (?:it |symptoms |condition |things |the pain |pain )?(?:gets |get |becomes |is |are )?(?:worse|worsens?|worsening|increases?)", hi: "तकलीफ़ बढ़े तो जल्दी दिखाएं", ta: "தொந்தரவு அதிகமானால் உடனே வரவும்" },
  { id: "light", en: "Eat light food", match: "(?:eat |have |take )?(?:light|soft|bland) (?:food|diet|meals?)(?: only)?", hi: "हल्का खाना खाएं", ta: "எளிதில் செரிக்கும் உணவு சாப்பிடவும்" },
  { id: "spicyoily", en: "Avoid oily and spicy food", match: "(?:avoid|no|less) (?:oily|fried|fatty) (?:and |, )?spicy food|(?:avoid|no|less) spicy (?:and |, )?(?:oily|fried|fatty) food", hi: "तला हुआ और मसालेदार खाना न खाएं", ta: "எண்ணெயில் பொரித்த, காரமான உணவு சாப்பிட வேண்டாம்" },
  { id: "spicy", en: "Avoid spicy food", match: "(?:avoid|no|stop|do not eat|don't eat) spicy (?:food|foods)", hi: "मसालेदार खाना न खाएं", ta: "காரமான உணவு சாப்பிட வேண்டாம்" },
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
  { id: "ice", en: "Ice pack", match: "(?:apply |do )?ice (?:pack|packs|compress|fomentation)|apply ice|ice", hi: "बर्फ़ की सिकाई करें", ta: "ஐஸ் ஒத்தடம் கொடுக்கவும்" },
  { id: "coldcompress", en: "Cold compress", match: "(?:apply |do )?cold (?:pack|packs|compress|compresses|fomentation)", hi: "ठंडी सिकाई करें", ta: "குளிர்ந்த ஒத்தடம் கொடுக்கவும்" },
  { id: "restice", en: "Rest, ice and crepe bandage", match: "rest(?: and)? ice(?: and)? crepe bandage", hi: "आराम करें, बर्फ़ की सिकाई करें और क्रेप पट्टी बांधें", ta: "ஓய்வு எடுக்கவும், ஐஸ் ஒத்தடம் கொடுக்கவும், கிரேப் பேண்டேஜ் கட்டவும்" },
  { id: "restfor", en: "Rest for {n} days", match: "(?:take |complete |bed )*rest for (\\d+) days?", hi: "{n} दिन आराम करें", ta: "{n} நாட்கள் ஓய்வு எடுக்கவும்" },
  { id: "tepid", en: "Tepid sponging", match: "(?:do )?(?:tepid|lukewarm)(?: water)? spong(?:e|ing)(?: if (?:there is )?fever)?", hi: "गुनगुने पानी की पट्टी करें", ta: "வெதுவெதுப்பான நீரில் உடலைத் துடைக்கவும்" },
  { id: "litres", en: "Drink {n} litres of water a day", match: "drink (?:at least )?(\\d+(?:\\.\\d+)?) (?:litres?|liters?|l) (?:of )?water(?: a day| daily| per day| every day)?", hi: "दिन में {n} लीटर पानी पिएं", ta: "ஒரு நாளைக்கு {n} லிட்டர் தண்ணீர் குடிக்கவும்" },
  { id: "honey", en: "Honey with warm water", match: "(?:take |drink )?honey (?:and|with|in) (?:warm|lukewarm) water", hi: "गुनगुने पानी में शहद मिलाकर पिएं", ta: "வெதுவெதுப்பான நீரில் தேன் கலந்து குடிக்கவும்" },
  { id: "small", en: "Small meals, often", match: "(?:eat |take |have )?small(?: and)? frequent (?:meals|feeds)|small meals often", hi: "थोड़ा-थोड़ा करके बार-बार खाएं", ta: "கொஞ்சம் கொஞ்சமாக அடிக்கடி சாப்பிடவும்" },
  { id: "eatwell", en: "Eat properly", match: "eat (?:properly|well|on time)", hi: "ठीक से खाना खाएं", ta: "ஒழுங்காகச் சாப்பிடவும்" },
  { id: "fruits", en: "More fruits, vegetables and water", match: "(?:eat |take )?(?:more|plenty of) fruits(?: and)? vegetables(?: and)? water", hi: "फल, सब्ज़ी और पानी ज़्यादा लें", ta: "பழம், காய்கறி, தண்ணீர் அதிகம் எடுக்கவும்" },
  { id: "skipmeal", en: "Do not skip meals", match: "(?:do not|don't|never|no) skip(?:ping)? (?:any )?meals?", hi: "खाना न छोड़ें", ta: "சாப்பாட்டைத் தவிர்க்க வேண்டாம்" },
  { id: "skipdinner", en: "Do not skip dinner", match: "(?:do not|don't|never) skip (?:the |your )?dinner", hi: "रात का खाना न छोड़ें", ta: "இரவு உணவைத் தவிர்க்க வேண்டாம்" },
  { id: "sweets", en: "No sweets", match: "(?:avoid|no|stop|do not eat|don't eat) (?:sweets|sugar|sweet things)", hi: "मीठा न खाएं", ta: "இனிப்பு சாப்பிட வேண்டாம்" },
  { id: "redmeat", en: "No red meat", match: "(?:avoid|no|stop|do not eat|don't eat) red meat", hi: "लाल मांस न खाएं", ta: "சிவப்பு இறைச்சி சாப்பிட வேண்டாம்" },
  { id: "teaafter", en: "No tea or coffee after {n} in the evening", match: "no (?:tea|coffee) or (?:tea|coffee) after ([4-7]) ?pm", hi: "शाम {n} बजे के बाद चाय या कॉफ़ी न पिएं", ta: "மாலை {n} மணிக்குப் பிறகு டீ, காபி குடிக்க வேண்டாம்" },
  { id: "honeybaby", en: "No honey before one year", match: "(?:no|do not give|don't give|avoid) honey (?:before|till|until|under) (?:1 year|the age of 1)", hi: "1 साल से पहले शहद न दें", ta: "1 வயதுக்கு முன் தேன் கொடுக்க வேண்டாம்" },
  { id: "breastfeed", en: "Continue breastfeeding", match: "(?:continue|keep) (?:breast ?feeding|breast feeds?|mother's milk)", hi: "मां का दूध देते रहें", ta: "தாய்ப்பால் தொடர்ந்து கொடுக்கவும்" },
  { id: "feeding", en: "Continue normal feeding and breastfeeding", match: "continue normal feeding and breast ?feeding|continue breast ?feeding and normal (?:feeding|food)", hi: "सामान्य खाना और मां का दूध देते रहें", ta: "வழக்கமான உணவும் தாய்ப்பாலும் தொடர்ந்து கொடுக்கவும்" },
  { id: "noantibiotic", en: "No antibiotic needed", match: "(?:no )?no antibiotics?(?: is| are)?(?: needed| required)?|antibiotics? (?:is |are )?not (?:needed|required)", hi: "एंटीबायोटिक की ज़रूरत नहीं", ta: "ஆன்டிபயாடிக் தேவையில்லை" },
  { id: "nocoughsyrup", en: "No cough syrup", match: "(?:no|avoid|do not give|don't give|do not take|don't take) (?:any )?cough syrups?", hi: "खांसी का सिरप न दें", ta: "இருமல் சிரப் கொடுக்க வேண்டாம்" },
  { id: "missdose", en: "Do not miss any dose", match: "(?:do not|don't|never) (?:miss|skip|forget) (?:any |a |the |your )?(?:doses?|medicines?|tablets?)|no missed doses?", hi: "कोई खुराक न छोड़ें", ta: "ஒரு வேளை மருந்தையும் தவறவிட வேண்டாம்" },
  { id: "nottogether", en: "Do not take the two together", match: "(?:do not|don't|never) take (?:them|these|both|the two|these two|both of them)(?: medicines| tablets)? (?:together|at the same time)", hi: "ये दोनों दवाइयां एक साथ न लें", ta: "இந்த இரண்டு மருந்துகளையும் ஒன்றாக எடுக்க வேண்டாம்" },
  { id: "family", en: "The whole family should take it", match: "(?:the )?whole family (?:should|must|to|can) take (?:it|this)", hi: "घर के सभी लोग इसे लें", ta: "குடும்பத்தில் எல்லோரும் இதை எடுக்கவும்" },
  { id: "driving", en: "Do not drive", match: "(?:avoid|no|do not|don't) (?:driving|drive)(?: vehicles?)?", hi: "गाड़ी न चलाएं", ta: "வண்டி ஓட்ட வேண்டாம்" },
  { id: "swimming", en: "Do not swim alone", match: "(?:avoid|no|do not|don't) (?:swimming|swim) alone", hi: "अकेले न तैरें", ta: "தனியாக நீந்த வேண்டாம்" },
  { id: "phonebed", en: "No phone in bed", match: "(?:no|avoid) (?:phone|mobile|screen)s? in bed", hi: "बिस्तर पर फ़ोन न चलाएं", ta: "படுக்கையில் ஃபோன் பார்க்க வேண்டாம்" },
  { id: "screens", en: "Less phone and TV", match: "(?:avoid|no|less|reduce) (?:screens?|screen time)", hi: "मोबाइल और टीवी कम देखें", ta: "ஃபோன், டிவி பார்ப்பதைக் குறைக்கவும்" },
  { id: "getup", en: "Get up slowly from bed", match: "get up slowly(?: from (?:the )?bed)?", hi: "बिस्तर से धीरे-धीरे उठें", ta: "படுக்கையிலிருந்து மெதுவாக எழவும்" },
  { id: "ontime", en: "Sleep on time", match: "sleep on time", hi: "समय पर सोएं", ta: "நேரத்துக்குத் தூங்கவும்" },
  { id: "nails", en: "Keep the nails cut", match: "(?:cut|trim) (?:the |your )?nails|keep (?:the |your )?nails (?:cut|short|trimmed)", hi: "नाखून काटकर रखें", ta: "நகங்களை வெட்டி வைக்கவும்" },
  { id: "foot", en: "Take care of the feet", match: "foot care|take care of (?:the |your )?feet", hi: "पैरों का ध्यान रखें", ta: "பாதங்களைக் கவனமாகப் பார்த்துக்கொள்ளவும்" },
  { id: "areadry", en: "Keep the area dry", match: "keep (?:the |that )?(?:area|skin)(?: clean and)? dry", hi: "उस जगह को सूखा रखें", ta: "அந்த இடத்தை ஈரம் இல்லாமல் வைக்கவும்" },
  { id: "cotton", en: "Wear loose cotton clothes", match: "wear (?:loose )?cotton (?:clothes|clothing)", hi: "ढीले सूती कपड़े पहनें", ta: "தளர்வான பருத்தி உடை அணியவும்" },
  { id: "towel", en: "Do not share towels", match: "(?:do not|don't|no) (?:share|sharing) (?:the |your )?towels?", hi: "अपना तौलिया किसी को न दें", ta: "துண்டைப் பகிர்ந்துகொள்ள வேண்டாம்" },
  { id: "lenses", en: "No contact lenses", match: "(?:no|avoid|do not (?:wear|use)|don't (?:wear|use)) contact lens(?:es)?", hi: "कॉन्टैक्ट लेंस न लगाएं", ta: "கான்டாக்ட் லென்ஸ் அணிய வேண்டாம்" },
  { id: "earbuds", en: "No ear buds", match: "(?:no|avoid|do not use|don't use) (?:ear|cotton) ?buds?", hi: "कान में बड या तीली न डालें", ta: "காதில் பட்ஸ் போட வேண்டாம்" },
  { id: "sunlight", en: "Sunlight for {n} minutes", match: "(?:sunlight|sun exposure)(?: for)? (\\d+) (?:min|mins|minutes)(?: daily| a day)?", hi: "{n} मिनट धूप लें", ta: "{n} நிமிடம் வெயிலில் இருக்கவும்" },
  { id: "weight", en: "Reduce weight", match: "(?:reduce|lose|cut down) (?:your )?weight|weight (?:reduction|loss)", hi: "वज़न कम करें", ta: "உடல் எடையைக் குறைக்கவும்" },
  { id: "physio", en: "Physiotherapy", match: "(?:do |start )?physio(?:therapy)?", hi: "फिज़ियोथेरेपी कराएं", ta: "பிசியோதெரபி செய்யவும்" },
  { id: "weightchart", en: "Write down the weight every day", match: "(?:daily|everyday) weight(?: chart)?|(?:check|record|weigh) (?:the |your )?weight (?:daily|every day)|weight chart daily", hi: "रोज़ वज़न नापकर लिखें", ta: "தினமும் எடை பார்த்து எழுதவும்" },
  { id: "bpchart", en: "Write down the BP every day at home", match: "bp chart daily at home|(?:daily|home) bp chart(?: at home)?|(?:check|record|monitor) (?:the |your )?bp (?:daily|every day) at home", hi: "घर पर रोज़ बीपी नापकर लिखें", ta: "வீட்டில் தினமும் பிபி பார்த்து எழுதவும்" },
  { id: "nopainkillers", en: "No painkillers", match: "(?:no|avoid|do not take|don't take) (?:any )?pain ?killers?", hi: "दर्द की दवा न लें", ta: "வலி மாத்திரை எடுக்க வேண்டாம்" },
  { id: "dressing", en: "Change the dressing every day", match: "(?:daily|everyday) dressing|(?:change )?(?:the )?dressing (?:daily|every day)", hi: "रोज़ पट्टी बदलवाएं", ta: "தினமும் கட்டு மாற்றவும்" },
  { id: "dentist", en: "See a dentist", match: "(?:see|visit|consult|refer to|show to) (?:a |the )?dentist", hi: "दांत के डॉक्टर को दिखाएं", ta: "பல் மருத்துவரைப் பார்க்கவும்" },
  { id: "eyecheck", en: "Get the eyes checked", match: "eye (?:check ?up|check|examination)", hi: "आंखों की जांच कराएं", ta: "கண் பரிசோதனை செய்யவும்" },
  { id: "sugarchart", en: "Check sugar {n} times a day and bring the chart", match: "check (?:the |your )?(?:blood )?sugar (\\d+) times (?:a day|daily) and bring (?:the |your )?chart", hi: "दिन में {n} बार शुगर जांचें और चार्ट साथ लाएं", ta: "ஒரு நாளைக்கு {n} முறை சர்க்கரை பார்த்து, சார்ட்டைக் கொண்டு வரவும்" },
  { id: "lowsugar", en: "If sugar is below {n}, take {m} teaspoons of sugar and call", match: "if (?:the |your )?(?:blood )?sugar (?:is |goes |falls )?(?:below|under|less than) (\\d+) take (\\d+) (?:teaspoons?|tsp) (?:of )?(?:sugar|glucose) and call(?: me| us)?", hi: "शुगर {n} से कम हो तो {m} छोटे चम्मच चीनी लें और फ़ोन करें", ta: "சர்க்கரை {n}-க்குக் கீழே போனால் {m} டீஸ்பூன் சர்க்கரை சாப்பிட்டு, ஃபோன் செய்யவும்" },
  { id: "sleep", en: "Sleep early", match: "sleep early(?: at night)?", hi: "रात को जल्दी सोएं", ta: "இரவில் சீக்கிரம் தூங்கவும்" },
  { id: "lift", en: "Do not lift heavy weights", match: "(?:avoid|no|do not|don't) (?:lifting |lift )?(?:heavy (?:weights?|objects?|things|lifting|loads?))", hi: "भारी सामान न उठाएं", ta: "கனமான பொருட்களைத் தூக்க வேண்டாம்" },
  { id: "empty", en: "Do not take the medicine on an empty stomach", match: "(?:do not|don't|never) take (?:it |this |the medicines? |medicines? )?on (?:an )?empty stomach", hi: "दवा खाली पेट न लें", ta: "மருந்தை வெறும் வயிற்றில் எடுக்க வேண்டாம்" },
  { id: "stop", en: "Do not stop the medicines on your own", match: "(?:do not|don't|never) stop (?:the |your |any |taking )*(?:medicines?|tablets|treatment|medication)(?: on (?:your|their) own| suddenly| without asking(?: the doctor)?)?", hi: "अपने आप दवा बंद न करें", ta: "நீங்களாக மருந்தை நிறுத்த வேண்டாம்" },
  { id: "ors", en: "ORS after every loose motion", match: "(?:take |drink |give )?ors (?:sips )?after (?:each|every) (?:loose )?(?:motions?|stools?)", hi: "हर दस्त के बाद ORS पिएं", ta: "ஒவ்வொரு பேதிக்குப் பிறகும் ORS குடிக்கவும்" },
  { id: "boiled", en: "Drink boiled water", match: "(?:drink |use )?(?:only )?boiled(?: and cooled)? water(?: only)?", hi: "उबला हुआ पानी पिएं", ta: "காய்ச்சி ஆறிய தண்ணீர் குடிக்கவும்" },
  { id: "rinse", en: "Rinse the mouth after the inhaler", match: "(?:rinse|wash) (?:the |your )?mouth after (?:the |each |every )?(?:inhaler|puffs?|use|inhaler use|inhalation)|gargle after (?:the |each |every )?(?:inhaler|puffs?|use|inhaler use|inhalation)", hi: "पफ लेने के बाद कुल्ला करें", ta: "பஃப் எடுத்த பிறகு வாய் கொப்பளிக்கவும்" },
];

/** "Come at once if ...": each sign must be here, or the whole line stays as it was said. A danger sign cut in half is worse than one in English. */
export const SIGNS: { id: string; en: string; match: string; hi: string; ta: string }[] = [
  { id: "bloodstool", en: "blood in the stool", match: "(?:there is )?blood in (?:the )?(?:stools?|motions?)|bloody (?:stools?|motions?)", hi: "मल में खून", ta: "மலத்தில் ரத்தம்" },
  { id: "blackstool", en: "black stool", match: "black (?:stools?|motions?)", hi: "काला मल", ta: "கறுப்பு மலம்" },
  { id: "bloodvomit", en: "vomiting blood", match: "vomit(?:s|ing)? (?:of )?blood|blood in (?:the )?vomit", hi: "खून की उल्टी", ta: "ரத்த வாந்தி" },
  { id: "bleeding", en: "bleeding", match: "(?:there is )?(?:any )?bleeding", hi: "खून बहना", ta: "ரத்தப்போக்கு" },
  { id: "heavybleeding", en: "heavy bleeding", match: "(?:heavy|excessive|too much) bleeding", hi: "ज़्यादा खून बहना", ta: "அதிக ரத்தப்போக்கு" },
  { id: "nodrink", en: "cannot drink", match: "(?:cannot|can't|can not|not able to|unable to|not) drink(?:ing)?(?: anything| water| milk)?|(?:not|poor|refuses) feeding|(?:not|refuses to) feed", hi: "कुछ न पी पाना", ta: "எதுவும் குடிக்க முடியாமை" },
  { id: "vomits", en: "vomiting again and again", match: "(?:repeated|continuous|persistent|frequent) vomiting|vomiting (?:again and again|repeatedly|everything)|vomits everything", hi: "बार-बार उल्टी", ta: "திரும்பத் திரும்ப வாந்தி" },
  { id: "vomiting", en: "vomiting", match: "vomiting|vomits", hi: "उल्टी", ta: "வாந்தி" },
  { id: "loose", en: "loose motions", match: "loose (?:motions?|stools?)|diarrhoea|diarrhea", hi: "दस्त", ta: "வயிற்றுப்போக்கு" },
  { id: "fits", en: "fits", match: "(?:any )?(?:fits?|seizures?|convulsions?)", hi: "दौरा या झटके", ta: "வலிப்பு" },
  { id: "faint", en: "fainting", match: "faint(?:s|ing)?|unconscious(?:ness)?|passes out|black ?outs?", hi: "बेहोशी", ta: "மயக்கம்" },
  { id: "drowsy", en: "too sleepy or drowsy", match: "(?:very |too |more |excessive )?(?:drowsy|drowsiness|sleepy|sleepiness)", hi: "ज़्यादा नींद या सुस्ती", ta: "அதிக தூக்கம் அல்லது சோர்வு" },
  { id: "confused", en: "confusion", match: "confusion|confused", hi: "बातें समझ न आना", ta: "குழப்பம்" },
  { id: "breath", en: "trouble breathing", match: "breathless(?:ness)?|breathing (?:difficulty|trouble|problem)|(?:difficulty|trouble|problem) (?:in )?breathing|short(?:ness)? of breath", hi: "सांस लेने में तकलीफ़", ta: "மூச்சு விட சிரமம்" },
  { id: "fastbreath", en: "fast breathing", match: "fast breathing|breathing fast", hi: "तेज़ सांस चलना", ta: "வேகமாக மூச்சு விடுதல்" },
  { id: "chestpain", en: "chest pain", match: "(?:any )?chest pain", hi: "सीने में दर्द", ta: "நெஞ்சு வலி" },
  { id: "severepain", en: "severe pain", match: "(?:severe|bad|unbearable) pain", hi: "बहुत तेज़ दर्द", ta: "கடுமையான வலி" },
  { id: "bellypain", en: "severe stomach pain", match: "severe (?:stomach|abdominal|abdomen|belly) pain|severe pain in (?:the )?(?:stomach|abdomen|belly)", hi: "पेट में तेज़ दर्द", ta: "கடுமையான வயிற்று வலி" },
  { id: "stomachpain", en: "stomach pain", match: "(?:stomach|abdominal|abdomen|belly) pain|pain in (?:the )?(?:stomach|abdomen|belly)", hi: "पेट में दर्द", ta: "வயிற்று வலி" },
  { id: "badheadache", en: "severe headache", match: "(?:severe|bad) headache", hi: "तेज़ सिर दर्द", ta: "கடுமையான தலைவலி" },
  { id: "headache", en: "headache", match: "headache", hi: "सिर दर्द", ta: "தலைவலி" },
  { id: "vision", en: "blurred vision", match: "blurred vision|blurring(?: of vision)?|blurry vision|(?:loss|change) (?:of|in) vision", hi: "धुंधला दिखना", ta: "பார்வை மங்குதல்" },
  { id: "swelling", en: "swelling", match: "(?:any )?swelling", hi: "सूजन", ta: "வீக்கம்" },
  { id: "faceswelling", en: "swelling of the face or lips", match: "swelling (?:of|on|in) (?:the )?(?:face|lips|face or lips|lips or face)|(?:face|lip) swelling", hi: "चेहरे या होंठों पर सूजन", ta: "முகம் அல்லது உதடு வீக்கம்" },
  { id: "rash", en: "a rash", match: "(?:a |any )?(?:skin )?rash(?:es)?", hi: "शरीर पर दाने", ta: "உடலில் தடிப்பு" },
  { id: "feverabove", en: "fever above {n}", match: "(?:high )?fever (?:is |goes |more than |above |over |crosses )+(\\d{2,3}(?:\\.\\d)?)", hi: "{n} से ज़्यादा बुखार", ta: "{n}-க்கு மேல் காய்ச்சல்" },
  { id: "highfever", en: "high fever", match: "high fever", hi: "तेज़ बुखार", ta: "அதிக காய்ச்சல்" },
  { id: "fever", en: "fever", match: "fever|fever (?:comes back|again)", hi: "बुखार", ta: "காய்ச்சல்" },
  { id: "nourine", en: "no urine", match: "(?:no|less|not passing|unable to pass|cannot pass) urine", hi: "पेशाब न आना या बहुत कम आना", ta: "சிறுநீர் வராமை அல்லது குறைவாக வருதல்" },
  { id: "weakside", en: "weakness of an arm or a leg", match: "weakness (?:of|in) (?:the |an |one |any )?(?:arm|leg|hand|limb|side)(?: or (?:a |the )?(?:arm|leg|hand))?", hi: "हाथ या पैर में कमज़ोरी", ta: "கை அல்லது காலில் பலவீனம்" },
  { id: "speech", en: "slurred speech", match: "slurred speech|slurring|(?:trouble|difficulty) (?:in )?speaking", hi: "बोलने में लड़खड़ाहट", ta: "பேச்சு குழறுதல்" },
  { id: "giddy", en: "giddiness", match: "giddiness|dizziness|giddy|dizzy", hi: "चक्कर", ta: "தலைசுற்றல்" },
  { id: "yellow", en: "yellow eyes", match: "yellow(?:ing)?(?: of)?(?: the)? (?:eyes|skin|eyes or skin)|jaundice", hi: "आंखों में पीलापन", ta: "கண்கள் மஞ்சளாகுதல்" },
  { id: "sweating", en: "sweating or shaking", match: "sweating|shaking|shivering|sweating or (?:shaking|shivering)|tremors?", hi: "पसीना या कंपकंपी", ta: "வியர்வை அல்லது நடுக்கம்" },
  { id: "babymove", en: "the baby moves less", match: "(?:baby|foetal|fetal|the baby)(?: is)? (?:not moving|moves less|moving less|movements? (?:is |are )?(?:less|reduced))|(?:less|reduced|no) (?:baby|foetal|fetal) movements?", hi: "पेट में बच्चे की हलचल कम होना", ta: "வயிற்றில் குழந்தையின் அசைவு குறைதல்" },
  { id: "leaking", en: "water leaking", match: "(?:water |fluid )?leaking|leaking (?:of )?(?:water|fluid)", hi: "पानी जाना", ta: "நீர் கசிவு" },
  { id: "pus", en: "pus", match: "pus|(?:any )?discharge", hi: "मवाद", ta: "சீழ்" },
  { id: "worse", en: "it gets worse", match: "(?:it |pain |symptoms? )?(?:gets |get |becomes |is )?(?:worse|worsens?)|worsening", hi: "तकलीफ़ बढ़ना", ta: "தொந்தரவு அதிகமாதல்" },
];
const GO = "(?:come|go|bring|take|return|report)(?: him| her| the child| the baby| back)?";
const PLACE_TO_GO = "(?:the |a |nearest |the nearest )?(?:hospital|emergency|casualty|er)";
const SHOW = "(?:come|return|report|show|review|visit|see me|bring (?:him|her|the child|the baby))";
const CALL = "(?:call|phone|contact)(?: me| us| the clinic| the doctor)?";
/** What to do, and how fast. {a} is the list of signs. "At once" is printed only when it was said. */
export const DANGER: { id: string; en: string; match: string; hi: string; ta: string }[] = [
  { id: "sameday", en: "Come to the hospital the same day if any of these happens: {a}", match: "(?:come|go|bring|return|report|rush)(?: him| her| the child| the baby| back)?(?: to (?:the |a )?(?:hospital|emergency|casualty|clinic))?(?: on)? (?:the )?same day", hi: "इनमें से कुछ भी हो तो उसी दिन अस्पताल आएं: {a}", ta: "இவற்றில் எது இருந்தாலும் அதே நாளில் மருத்துவமனைக்கு வரவும்: {a}" },
  { id: "hospitalnow", en: "Go to the hospital at once if any of these happens: {a}", match: `${GO}(?: immediately| at once| urgently)? to ${PLACE_TO_GO}(?: immediately| at once| right away| urgently)`, hi: "इनमें से कुछ भी हो तो तुरंत अस्पताल जाएं: {a}", ta: "இவற்றில் எது இருந்தாலும் உடனே மருத்துவமனைக்குச் செல்லவும்: {a}" },
  { id: "hospitalnow2", en: "Go to the hospital at once if any of these happens: {a}", match: `(?:rush|${GO} (?:immediately|at once|urgently)) to ${PLACE_TO_GO}`, hi: "इनमें से कुछ भी हो तो तुरंत अस्पताल जाएं: {a}", ta: "இவற்றில் எது இருந்தாலும் உடனே மருத்துவமனைக்குச் செல்லவும்: {a}" },
  { id: "hospital", en: "Go to the hospital if any of these happens: {a}", match: `${GO} to ${PLACE_TO_GO}`, hi: "इनमें से कुछ भी हो तो अस्पताल जाएं: {a}", ta: "இவற்றில் எது இருந்தாலும் மருத்துவமனைக்குச் செல்லவும்: {a}" },
  { id: "come", en: "Come at once if any of these happens: {a}", match: `${SHOW}(?: back)? (?:immediately|at once|right away|urgently|straight away)`, hi: "इनमें से कुछ भी हो तो तुरंत दिखाएं: {a}", ta: "இவற்றில் எது இருந்தாலும் உடனே வரவும்: {a}" },
  { id: "comeback", en: "Come back if any of these happens: {a}", match: `${SHOW}(?: back)?`, hi: "इनमें से कुछ भी हो तो दिखाएं: {a}", ta: "இவற்றில் எது இருந்தாலும் வரவும்: {a}" },
  { id: "callnow", en: "Call at once if any of these happens: {a}", match: `${CALL} (?:immediately|at once|right away)`, hi: "इनमें से कुछ भी हो तो तुरंत फ़ोन करें: {a}", ta: "இவற்றில் எது இருந்தாலும் உடனே ஃபோன் செய்யவும்: {a}" },
  { id: "call", en: "Call if any of these happens: {a}", match: CALL, hi: "इनमें से कुछ भी हो तो फ़ोन करें: {a}", ta: "இவற்றில் எது இருந்தாலும் ஃபோன் செய்யவும்: {a}" },
];
/** The list of signs, in the patient's language. Null when one of them has no checked phrase. "Fever and rash" is no sign of its own, so two that must come together have none. */
function signsIn(text: string, lang: PatientLang): string | null {
  const parts = text.split(/,|\bor\b/i).map((x) => plain(x.replace(/^\s*(?:if|for|when|there is|there are|he|she|has|have|any)\b\s*/i, "")).trim()).filter(Boolean);
  const said = parts.map((x) => { for (const g of SIGNS) { const hit = find(` ${x} `, `(?<=^ )(?:(?:if|for|when|there is|he has|she has|has|any) )*(?:${g.match})(?= $)`); if (hit) return g[lang].replace("{n}", hit.slice(1).find(Boolean) ?? ""); } return null; });
  return said.length && said.every(Boolean) ? [...new Set(said)].join(", ") : null;
}
/** "If blood in stool or cannot drink, come immediately", either way round. */
function dangerPhrase(text: string, lang: PatientLang): string | null {
  const line = text.replace(/[.।]+\s*$/, "").trim();
  const first = /^(?:please )?((?:if|in case of|for)\b.+?)(?:,|\bthen\b|\b(?=(?:come|go|bring|take|return|report|rush|call|phone|contact|show|review|visit|see me)\b))\s*(?:then |please )?((?:come|go|bring|take|return|report|rush|call|phone|contact|show|review|visit|see me)\b.+)$/i.exec(line);
  const last = /^(?:please )?((?:come|go|bring|take|return|report|rush|call|phone|contact|show|review|visit|see me)\b.*?)\s+(?:if|for|in case of|when)\s+(.+)$/i.exec(line);
  for (const [when, act] of [first && [first[1], first[2]], last && [last[2], last[1]]].filter((x): x is string[] => !!x)) {
    const how = DANGER.find((d) => find(plain(act), `(?<=^ )(?:${d.match})(?= $)`));
    const signs = how && signsIn(when.replace(/^(?:if|in case of|for)\s+/i, ""), lang);
    if (how && signs) return how[lang].replace("{a}", signs);
  }
  return null;
}

/** Things a doctor says no to, for a list such as "Avoid spicy food and tea". */
export const AVOID: { id: string; en: string; match: string; hi: string; ta: string }[] = [
  { id: "spicyfood", en: "spicy food", match: "spicy(?: food| foods| things)?", hi: "मसालेदार खाना", ta: "காரமான உணவு" }, { id: "oilyfood", en: "oily or fried food", match: "(?:oily|fried|fatty)(?: food| foods| things)?", hi: "तला हुआ खाना", ta: "எண்ணெயில் பொரித்த உணவு" },
  { id: "tea", en: "tea", match: "tea", hi: "चाय", ta: "டீ" }, { id: "coffee", en: "coffee", match: "coffee", hi: "कॉफ़ी", ta: "காபி" }, { id: "colddrinks", en: "cold drinks", match: "(?:cold|soft|aerated) drinks?|colas?", hi: "कोल्ड ड्रिंक", ta: "குளிர்பானம்" },
  { id: "icecream", en: "ice cream", match: "ice ?creams?", hi: "आइसक्रीम", ta: "ஐஸ்கிரீம்" }, { id: "sweetthings", en: "sweets", match: "sweets?|sugar", hi: "मीठा", ta: "இனிப்பு" }, { id: "saltyfood", en: "salty food and pickles", match: "salty food|pickles?|papad|pickles? and papad", hi: "ज़्यादा नमक और अचार", ta: "உப்பு அதிகமான உணவு, ஊறுகாய்" },
  { id: "meat", en: "red meat", match: "red meat|mutton", hi: "लाल मांस", ta: "சிவப்பு இறைச்சி" }, { id: "beer", en: "alcohol", match: "alcohol|beer|liquor|drinks", hi: "शराब", ta: "மது" }, { id: "tobacco", en: "smoking and tobacco", match: "smoking|tobacco|cigarettes?|smoking and tobacco", hi: "बीड़ी-सिगरेट और तंबाकू", ta: "புகை, புகையிலை" },
  { id: "outsidefood", en: "outside food", match: "(?:outside|street|hotel|junk) foods?", hi: "बाहर का खाना", ta: "வெளி உணவு" }, { id: "dust", en: "dust and smoke", match: "dust|smoke|dust and smoke|dust or smoke", hi: "धूल और धुआं", ta: "தூசி, புகை" },
];
export const AVOID_ALL = { en: "Avoid these: {a}", hi: "इनसे बचें: {a}", ta: "இவற்றைத் தவிர்க்கவும்: {a}" };
function avoidPhrase(text: string, lang: PatientLang): string | null {
  const m = /^(?:please )?(?:avoid|no|stop|do not (?:take|have|eat|drink)|don't (?:take|have|eat|drink))\s+(.+?)[.।]*$/i.exec(text.trim());
  const parts = m?.[1].split(/,|\band\b|\bor\b/i).map((x) => plain(x.replace(/^\s*no\s+/i, "")).trim()).filter(Boolean) ?? [];
  if (parts.length < 2) return null;
  const said = parts.map((x) => AVOID.find((a) => find(` ${x} `, `(?<=^ )(?:${a.match})(?= $)`))?.[lang]);
  return said.every(Boolean) ? AVOID_ALL[lang].replace("{a}", [...new Set(said)].join(", ")) : null;
}
/** "Do not take Stugeron", with the name left as it is on the box. */
export const NAMED: { id: string; en: string; match: RegExp; hi: string; ta: string }[] = [
  { id: "notnow", en: "Do not take {a} now", match: /^(?:do not|don't) take (.+?) (?:now|for now)$/i, hi: "{a} अभी न लें", ta: "{a} இப்போது எடுக்க வேண்டாம்" },
  { id: "nottake", en: "Do not take {a}", match: /^(?:(?:do not|don't|never) take|no|avoid) (.+)$/i, hi: "{a} न लें", ta: "{a} எடுக்க வேண்டாம்" },
  { id: "notuse", en: "Do not use {a}", match: /^(?:do not|don't|never) (?:use|apply) (.+)$/i, hi: "{a} इस्तेमाल न करें", ta: "{a} பயன்படுத்த வேண்டாம்" },
  { id: "painlike", en: "No painkillers like {a}", match: /^(?:no|avoid|do not take|don't take) pain ?killers? like (.+)$/i, hi: "{a} जैसी दर्द की दवा न लें", ta: "{a} போன்ற வலி மாத்திரை எடுக்க வேண்டாம்" },
  { id: "rinseafter", en: "Rinse the mouth after {a}", match: /^(?:rinse|wash) (?:the |your )?mouth after (?:the |each |every |using )?(.+)$/i, hi: "{a} लेने के बाद कुल्ला करें", ta: "{a} எடுத்த பிறகு வாய் கொப்பளிக்கவும்" },
];
function namedPhrase(text: string, lang: PatientLang): string | null {
  const line = text.trim().replace(/[.।]+$/, "");
  for (const n of NAMED) {
    const name = n.match.exec(line)?.[1].trim();
    if (name && name.length < 32 && mentionsIn(name).some((m) => m.sure && m.start === 0 && m.end >= name.length)) return n[lang].replace("{a}", name);
  }
  return null;
}

const AFTER: Record<Exclude<PatientLang, "en">, Record<string, string>> = {
  hi: { day: "{a}, {n} दिन बाद", week: "{a}, {n} हफ्ते बाद", month: "{a}, {n} महीने बाद" },
  ta: { day: "{a}, {n} நாள் கழித்து", week: "{a}, {n} வாரம் கழித்து", month: "{a}, {n} மாதம் கழித்து" },
};
export const TEST_LATER = AFTER;
export const NEXT_TIME = { hi: "{a}, अगली बार", ta: "{a}, அடுத்த முறை" };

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
    const numbers = hit?.slice(1).filter(Boolean) ?? [];
    if (hit) return (lang === "en" ? a.en : a[lang]).replace("{n}", numbers[0] ?? "").replace("{m}", numbers[1] ?? "");
  }
  return dangerPhrase(text, lang) ?? avoidPhrase(text, lang) ?? namedPhrase(text, lang);
}

/**
 * One line of advice, a test or a referral, in the patient's language.
 * `segments` are the words of the visit. A line the doctor typed by hand has no words behind it.
 */
export function patientFact(line: FactLine, lang: PatientLang, segments: Segment[]): string {
  if (lang === "en") return line.text;
  const words = line.state === "doctor" ? "" : line.evidence.map((e: Evidence) => segments.find((s) => s.id === e.segmentId)?.text.slice(e.start, e.end).trim() ?? "").filter(Boolean).join(". ");
  const spoken = words && words.length <= 160 && spokenIn(words, lang) ? words.replace(/^[\p{L} ]{2,14}:\s*/u, "") : "";
  // "Paani zyada pijiye" is Hindi in English letters. A checked phrase in the patient's own script comes first, when there is one.
  if (spoken && isIndic(spoken)) return spoken;
  const whole = advicePhrase(line.text, lang);
  if (whole) return whole;
  const next = /^(.+?)\s+next (?:visit|time)$/i.exec(line.text.trim());
  if (next && line.text.length < 60) return NEXT_TIME[lang].replace("{a}", next[1]);
  // "Rest. Drink more water" is two pieces of advice. Every piece needs its phrase, or the line stays in English.
  const parts = line.text.split(/[.;]\s+|,\s+(?=[A-Za-z])|\s+and\s+(?=(?:rest|drink|avoid|no|take|eat|walk|gargle|wash|sleep|steam)\b)/i).filter((x) => x.trim());
  const each = parts.map((x) => advicePhrase(x, lang));
  if (parts.length > 1 && each.every(Boolean)) return each.join(lang === "hi" ? "। " : ". ");
  const later = /^(.+?)\s+(?:after|in)\s+(\d+)\s+(day|week|month)s?$/i.exec(line.text.trim());
  if (later) return AFTER[lang][later[3].toLowerCase()].replace("{a}", later[1]).replace("{n}", later[2]);
  return spoken || line.text;
}

/** True when words on the patient's half are still in English letters there, whichever language they are, and not the name of a medicine or a test. */
function leftInEnglish(text: string): boolean {
  return (text.match(/[A-Za-z]{2,}/g)?.filter((w) => !/^(?:ml|mg|mcg|iu|ors)$/i.test(w)).length ?? 0) > 1;
}
/**
 * "Ask the doctor or chemist to read this line to you", once on the page, when an order or a piece of advice stays in the doctor's own words.
 * Null when everything on the half is in the patient's language.
 */
export function readToYou(pad: Pick<Pad, "medicines" | "advice"> & Partial<Pick<Pad, "review">>, lang: PatientLang, segments: Segment[]): string | null {
  if (lang === "en") return null;
  const typed = (l: MedicineLine) => [l.amount, l.timing, l.food, l.duration].filter((f) => !f.value && f.text !== "units").map((f) => f.text);
  const own = (l: MedicineLine) => [l.asSaid?.text, ...typed(l), l.condition.text && !conditionPhrase(l.condition.text) ? l.condition.text : "", ...(l.steps ?? []).map((s) => s.said ?? (s.timing || s.amount ? "" : s.text))];
  const words = [...pad.medicines.filter((l) => l.status !== "cancelled" && l.status !== "taking").flatMap(own), ...pad.advice.map((f) => namedPhrase(f.text, lang) ? "" : patientFact(f, lang, segments)), pad.review && !pad.review.value && pad.review.state === "doctor" ? pad.review.text : "", /^words:(.*)/.exec(pad.review?.value?.reason ?? "")?.[1] ?? ""];
  return words.some((w) => !!w && leftInEnglish(w)) ? PHRASES[lang].readToYou : null;
}
