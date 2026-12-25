// SPEC rule 8: understand the whole order, or show the doctor's own words.
// The fields say which words they needed. Whatever is left over inside an order is looked at here.
// A word that could change who, what, how much, when, how long, where or whether never disappears:
// it prints as it was said, and if it could change the schedule, the schedule stops looking settled.

import type { Evidence, Field, Segment, Timing, TrayItem } from "./types";
import type { MedicineList } from "./medicines";
import { saysKeepGoing } from "./compare";
import { sentence } from "./facts";
import { ask, blank, places, sameRate } from "./line";
import { isAdvice, mentionsIn } from "./orphans";
import { AS_NEEDED, bareLimit, FORM_WORDS, ILL, LIMIT, numbersIn, TO_BUY, parseDuration, parseFood, parseQuantity, parseSide, parseTiming, timingText, timingWords, foodText, UNIT_WORDS, STOPPING, durationText } from "./parse";
import { COUNTED, isOrder, type Working } from "./rules";
import { find, key, locate, plain, tokens, type Token } from "./text";

export type Order = Working & { body: Evidence[]; apart?: Evidence[]; from?: "previous"; instructions: string[]; held?: boolean; /** The fields the reader itself filled. */ named?: Set<string> };

const MEAL = "food|meal|meals|stomach|pet|empty|khali|khaali|khana|khane|khaane|nashta|nashte|breakfast|lunch|dinner|before|after|with|not|mat|nahi|na|bilkul|kabhi|pehle|pahle|baad|saath|sath|खाली|पेट|खाना|खाने|नाश्ते|पहले|बाद|साथ|मत|नहीं|verum|vayithula|munnadi|piragu|apram|வெறும்|வயிற்றில்|வயித்துல|முன்|பிறகு|அப்புறம்|சாப்பிட|சாப்பிட்ட";
/** Grammar, politeness and the verbs every order has. Losing them loses nothing. */
const HARMLESS =
  "cst|ct all|tablets|adv|advice|एंड|only|sirf|mattum|tak|lagana|lagao|lagaye|lagaiye|lagani|laga|khaani|peena|piyo|pijiye|drink|use|used|using|once|currently|been|going|refill|my|our|mean|correct|i've|i'd|you're|you've|we're|he's|she's|it's|that's|there|here|up|out|also|too|et|regularly|regular|just|again|chhoti|badi|chhota|bada|nayi|naya|purani|purana|goliyan|hogaya|jayega|jayegi|dekar|deke|leke|lekar|kaafi|kafi|enough|antibiotic|antibiotics|सिर्फ|तक|हर|फॉर|टेक|ओके|अ|डे|टू|काफी|लगाना|लगाएं|लगाओ|पीना|पिएं|பண்ணுங்க|pannunga|podaren|poduren|போடுறேன்|போடறேன்|குடிங்க|மட்டும்|அத|தொடர்ந்து|pe|pr|ko|ka|ki|ke|kar|karke|karo|kariye|karna|karein|kare|karen|karenge|kijiye|me|mein|mai|main|at|in|on|of|the|a|an|to|and|aur|or|ya|ek|1|just|bas|se|hi|bhi|le|lo|lena|leni|lene|lein|len|lijiye|lijiyega|loge|lenge|lete|leti|leta|do|dena|deni|dene|dijiye|den|de|dete|deti|deta|denge|dedo|dijiyega|take|taken|taking|give|given|giving|have|kha|khaiye|khao|khani|khana|khayenge|hai|hain|h|ho|hoga|hogi|hu|hoon|hun|is|are|be|was|also|same|time|times|waqt|samay|baar|बार|दफा|wali|wala|wale|please|ji|sir|madam|haan|han|yes|ok|okay|theek|thik|achha|accha|acha|right|well|so|now|ab|abhi|toh|to|na|start|starting|started|shuru|begin|add|adding|continue|continued|chalu|chalao|chalne|chalti|chalta|chal|rakhiye|rakho|rakhna|rakhein|rahegi|rahega|rahe|raha|rahi|jaari|jari|carry|keep|likh|likho|likhna|likhiye|likhta|likhti|likha|write|writing|prescribe|prescribing|prescribed|will|would|can|i|im|i'm|ill|i'll|we|we'll|you|your|he|she|him|her|his|it|its|this|that|these|those|let|let's|us|aap|aapko|aapke|aapki|unko|inko|isko|usko|iska|uska|iski|uski|yeh|ye|woh|wo|vo|tum|main|hum|humne|doctor|dr|patient|daughter|son|wife|mother|father|husband|rx|dawa|dawai|dawaai|medicine|medicines|medication|course|dose|doses|naam|name|new|another|extra|got|get|go|for|into|with|x|day|days|din|daily|roz|rozana|roj|each|every|total|per|by|mg|mgs|mcg|ml|gm|g|k|iu|t|c|s|r|cap|bade|waise|bol|bolo|dekho|dekhiye|sun|suno|suniye|samjhe|samjhi|samajh|beta|bhai|uncle|aunty|amma|good|fine|need|needs|one|namely|called|which|jo|yani|matlab|means|ismein|isme|iske|uske|saath|sath|साथ|" +
  "को|का|की|के|कर|करके|करना|करो|करें|में|मे|से|और|या|एक|बस|ही|भी|लेना|लेनी|लेने|लें|लो|लीजिए|लीजिएगा|लेते|लेती|दो|देना|देनी|दें|दीजिए|देते|दे|खाना|खानी|खाने|खाइए|है|हैं|हो|हूं|वाली|वाला|तो|समय|वक्त|रोज|रोज़|दवा|दवाई|डॉक्टर|मरीज|मरीज़|ठीक|अच्छा|जी|हां|अब|अभी|यह|ये|वह|वो|इसको|उसको|आप|आपको|शुरू|चालू|जारी|रखिए|रखें|लिख|लिखो|रहा|रही|रहे|हम|मैं|दिन|" +
  "கு|க்கு|la|le|ku|kku|podu|podunga|podanum|saapidunga|saapidanum|edunga|edukkanum|edukanum|eduthukonga|vaanga|oru|kudunga|kudikkanum|unga|ungalukku|idhu|adhu|sari|seri|marundhu|mathirai|maathirai|போடு|போடுங்க|போடவும்|போடணும்|சாப்பிடுங்க|சாப்பிடவும்|சாப்பிடணும்|எடுங்க|எடுத்துக்கோங்க|எடுக்கணும்|ஒரு|கொடுங்க|மருந்து|மாத்திரை|சரி|இது|அது|நாள்|தினமும்";
export const GRAMMAR = `${HARMLESS}|${FORM_WORDS}|${UNIT_WORDS}`;

export const BODY =
  "face|scalp|head|forehead|cheek|cheeks|chin|lip|lips|neck|shoulder|shoulders|arm|arms|armpit|armpits|elbow|elbows|wrist|hand|hands|palm|palms|finger|fingers|nail|nails|chest|back|abdomen|stomach|navel|groin|thigh|thighs|knee|knees|leg|legs|calf|ankle|ankles|foot|feet|heel|heels|sole|soles|toe|toes|skin|wound|wounds|rash|patch|patches|lesion|lesions|area|areas|gums|gum|tongue|mouth|nostril|nostrils|nose|ear|ears|eye|eyes|eyelid|eyelids|body|" +
  "chehra|chehre|muh|munh|mooh|sar|sir|gardan|kandha|kandhe|haath|hath|kohni|kalai|ungli|ungliyon|nakhun|chhaati|chhati|peeth|kamar|pet|jaangh|jangh|ghutna|ghutne|ghutno|pair|pairon|takhna|takhne|edi|edhi|talwa|talwe|chamdi|zakhm|ghaav|ghav|daad|jagah|naak|kaan|aankh|aankhon|masoode|badan|" +
  "चेहरा|चेहरे|मुंह|सिर|गर्दन|कंधा|कंधे|हाथ|उंगली|उंगलियों|नाखून|छाती|पीठ|कमर|जांघ|घुटना|घुटने|पैर|पैरों|टखना|टखने|एड़ी|एडी|चमड़ी|त्वचा|जख्म|घाव|जगह|नाक|कान|आंख|आंखों|बदन|" +
  "mugam|thalai|kazhuthu|thol|kai|viral|maarbu|muttu|mootu|kaal|paadham|punn|mooku|mookku|kaadhu|kannu|udambu|முகம்|முகத்தில்|தலை|கழுத்து|தோள்|கை|விரல்|முட்டி|முழங்கால்|கால்|பாதம்|புண்|மூக்கு|காது|கண்|உடம்பு";
const PLACE = "on|over|to|in|between|around|under|behind|near|the|both|left|right|each|whole|affected|entire|full|all|upper|lower|of|and|or|only|local|locally|application|apply|site|par|pe|pr|ke|ki|ka|mein|me|poore|pure|baaye|baayein|baayi|daaye|daayein|daayi|dono|donon|beech|neeche|aas|paas|aur|पर|के|की|में|पूरे|दोनों|बाएं|बायें|दाएं|दायें|बीच|नीचे|और|idadhu|valadhu|rendu|இடது|வலது|இரண்டு|மேல்";

/** Whole stretches that say something complete, and change nothing about how much or how often. They print as said. */
const COMPLETE = [
  `(?:(?:${PLACE}) )*(?:${BODY})(?: (?:${PLACE}|${BODY}|wound|side|area))*`,
  // Where it goes, when that is not the mouth. A vaginal tablet that reads like one to swallow gets swallowed.
  "(?:(?:per|by|in|into|inside|through) (?:the )?)?(?:vaginal|vaginally|vagina|vaginum|vaginam|rectal|rectally|rectum|anus|anal|pv|p v|pr|p r|yoni|guda)(?: (?:route|mein|me|में))?(?: (?:rakh|daal|insert)[^ ]*)?(?: (?:hai|hain))?|insert(?:ed)?(?: (?:it|1|one|deep|high|gently))*(?: (?:in|into|inside) (?:the )?(?:vagina|rectum|anus))?",
  "(?:after|post) (?:a )?(?:skin )?(?:test dose|test|ast)|test dose (?:ke baad|first)",
  "(?:in|with|mixed in|dissolved? in|mix in|dilute in) (?:\\d+(?:\\.\\d+)? )?(?:a |one |half |full |some |little |lukewarm |warm |cold |plain )*(?:glass|cup|litre|liter|bottle|ml)?(?: (?:of|full))?(?: (?:warm|lukewarm|cold|plain|a))*(?: (?:water|milk|juice|ns|saline|normal saline|curd|honey|paani|doodh))(?: .{0,24})?",
  "(?:1 |ek |aadha |aadhe |0.5 |half )?(?:glass |gilaas |cup |katori )?(?:garam |gungune |thande |saade )?(?:paani|pani|water|doodh|milk|juice|shahad|पानी|दूध|शहद|thanni|thanneer|paal|தண்ணீர்|பால்) (?:ke|mein|me|se|के|में|से|la|oda|kooda|ல|உடன்)(?: (?:saath|sath|ghol|gholkar|ghol ke|milakar|mila ke|milake|साथ|घोलकर|मिलाकर|kalandhu|கலந்து))?(?: (?:kar|ke|lena|peena|piyo|लेना|पीना))?",
  "(?:with|by|via|through|using) (?:a |the )?(?:spacer|rotahaler|mask|nebuli[sz]er|dropper|straw|applicator|aerochamber|machine)|(?:spacer|rotahaler|mask|nebuli[sz]er|machine) (?:ke saath|se|use)|nebuli[sz]e|nebuli[sz]ed|nebuli[sz]ation|(?:for )?steam|bhaap",
  "(?:gargle|rinse|wash|rinse mouth|gargle mouth|kulla|wash hands|haath dho)(?: .{0,30})?",
  "chew|chewed|chew and swallow|chewable|chaba ke|chaba kar|chabakar|crush|crushed|dissolve|melt|suck|choos ke|chooske|swallow whole|do not (?:chew|crush|break)|shake (?:well|before use)|hila kar|hilakar|slow|slowly|slow iv|over \\d+ (?:min|minutes|hours?)|dheere dheere|sit upright(?: .{0,20})?|empty the bladder",
  "\\d+ (?:tab|tabs|tablets?|caps?|capsules?|strips?|goli|goliyan|patta|patte|bottles?|vials?|sachets?|doses?|injections?)(?: only| total| hi)?|(?:1 |ek )?(?:strip|bottle|patta|tube|pack|vial)(?: only)?|total \\d+",
  "(?:on |at )?(?:the )?(?:first day|days? \\d+)(?: ?(?:,|and|aur|&|-)? ?\\d+)*|\\d+(?: ?, ?\\d+){2,} days?|day \\d+(?: ?(?:,|and|&) ?\\d+)+",
  `(?:before|after|with|without|away from) (?:the |a |your |any )?(?:milk|tea|coffee|juice|curd|bath|bathing|shower|exercise|brushing|sex|fasting|walk|antacid|antacids|calcium|iron)(?: .{0,12})?`,
  `(?:chai|tea|coffee|doodh|nahane|khane|nashte|breakfast|food|meals?|dinner|lunch|sone|चाय|दूध|नहाने|खाने|नाश्ते) (?:se |ke |से |के )?(?:\\d+(?:\\.\\d+)?|half|aadha) (?:min|minutes?|hours?|ghanta|ghante|मिनट|घंटा|घंटे) (?:pehle|pahle|baad|before|after|पहले|बाद)`,
  `(?:(?:to|for) (?:reduce|relieve|control) (?:the )?)?(?:${ILL})(?: (?:ko|को))? (?:kam|कम) (?:karne|करने) (?:ke liye|के लिए)|(?:to|for) (?:reduce|reducing|relieve|control) (?:the |your )?(?:${ILL})`,
  `(?:for|ke liye) (?:the |your |his |her )?[^ ]+(?: [^ ]+)?|[^ ]+(?: [^ ]+)? (?:ke liye|के लिए|ku|க்கு)`,
  "(?:jaise|jaisa|as) (?:pehle|before)(?: [^ ]+){0,3}(?: waise hi| waisa hi)?",
  `(?:at|on) (?:the )?(?:onset|start|first sign) of .{3,24}|(?:${ILL}) shuru hote hi`,
  "(?:as|like) (?:before|earlier|told|advised|directed|shown)|pehle jaise|pehle ki tarah|jaise bataya|jaisa bataya|waise hi|usual|as usual",
  "\\d+(?:\\.\\d+)? (?:-|to|se|or|ya) \\d+(?:\\.\\d+)? (?:tab|tabs|tablets?|caps?|capsules?|ml|puffs?|drops?|goli|spoons?|chammach|units?|sachets?)",
  "(?:repeat|dobara|again) (?:after|in|every)? ?(?:the )?(?:\\d+ (?:day|days|week|weeks|month|months|hours?|hafte|hafta|din|mahine)(?: baad)?)|\\d+ (?:din|hafte|hafta|mahine) baad (?:dobara|phir se|repeat)(?: (?:lagana|lena))?",
  "(?:kal|parso|sunday|monday|tuesday|wednesday|thursday|friday|saturday|कल|naalaila irundhu) se|(?:start |starting |begin )?(?:from )?(?:tomorrow|day after tomorrow|next week|monday|sunday)(?: morning| night| onwards)?",
  TO_BUY,
  "(?:do not|don't|dont|never|not) (?:to )?(?:take |give |have |be taken )?(?:it )?(?:with|after|before|near|along with) [^ ]+(?: [^ ]+){0,2}|[^ ]+(?: [^ ]+)? (?:ke saath|ke sath|ke baad|se pehle|ke paas|के साथ|के बाद|से पहले) (?:bilkul )?(?:mat|nahi|मत|नहीं)(?: (?:lena|leni|khana|dena|lo|peena|लेना|खाना))?(?: [^ ]+ (?:wali|wala|वाली|वाला))?",
  `avoid(?:ing)? (?:the |any |contact with (?:the )?)?(?:${BODY}|sun|sunlight|milk|tea|coffee|alcohol)|(?:not|never) (?:near|in|on) (?:the )?(?:${BODY})`,
  "(?:so )?(?:please )?(?:avoid|do not|don't|dont|no|never) (?:driving|drive|alcohol|drink alcohol|drinking alcohol)(?: .{0,40})?|(?:gaadi|gadi|car|bike|scooter) (?:mat|nahi) (?:chalana|chalaiye|chalao)|(?:sharab|daaru|alcohol) (?:mat|nahi|bilkul nahi) (?:peena|pijiye|lena)",
  "(?:with |keep |keeping )?(?:a |an )?(?:minimum |min |at least )?(?:gap|interval|difference) of (?:at least |minimum )?\\d+ (?:hours?|hrs?|h)(?: between (?:two |the )?(?:doses?|tablets?))?|\\d+ (?:hours?|hrs?|h) (?:gap|apart|interval)|(?:kam se kam )?\\d+ (?:ghante|ghanta|hours?|घंटे) (?:ka|ke|का|के) (?:gap|antar|fark|faasle|अंतर|गैप)(?: (?:se|mein|rakhna|rakhein|rakho|hona chahiye|से|रखना))?|\\d+ (?:mani|மணி) (?:neram|நேரம்) (?:gap|idaiveli|இடைவெளி)(?: (?:vittu|விட்டு))?",
  "(?:wait|leave|keep|give)(?: for| a)?(?: gap| wait| break)?(?: of)?(?: at least)? \\d+ (?:min|mins|minutes?|hours?)(?: gap)?(?: (?:between|before|after|then|in between|apart)(?: [^ ]+){0,6})?|(?:dono|donon) (?:ke beech|mein) (?:[^ ]+ ){0,2}\\d+ (?:min|minutes?|ghante)(?: (?:ka|ke))?(?: [^ ]+){0,3}",
  "(?:not to|don't|dont|do not|never|please don't) (?:miss|skip|forget)(?: (?:even|any|it|a|1|one|single|the|dose|doses|tablet|in between|between)){0,5}|(?:ek bhi|koi bhi)(?: dose)? (?:miss|chhodna|chhodni) (?:nahi|mat)(?: [^ ]+)?|(?:beech mein|in between) (?:nahi|don't|do not) [^ ]+",
  "(?:during|only during|only in|in) (?:the |your |her )?(?:periods?|menses|bleeding|attack|winter|summer|season)|periods? (?:ke dauran|mein|ke time)",
  "(?:both |dono )?(?:within |at least )?(?:\\d+(?:\\.\\d+)? |half |half an |0.5 |0.5 an )(?:min|minutes?|hours?|hour) (?:before|after) (?:the |each |every )?(?:food|meals?|breakfast|lunch|dinner|bed|sleep|sleeping)",
  "(?:you can |can |please )?(?:start|begin)(?: it| this)?(?: from)? (?:tonight|today|now|tomorrow(?: morning| night| evening)?|this evening)|(?:aaj|aaj raat|kal|kal subah) se(?: hi)?(?: shuru| start)?(?: (?:karo|karna|kar do|karein))?",
  "(?:capsule |tablet |it is |it's |is )?not to be (?:swallowed|chewed|crushed|opened|broken|dissolved)|(?:do not|don't|never) (?:swallow|chew|crush|open|break)(?: (?:it|the|capsule|tablet)){0,2}",
  "(?:aap |hum |tum |pati patni )dono(?: (?:lagana|lagao|lagaiye|lena|lo|lijiye|ko|bhi))*|both of you(?: .{0,24})?|(?:husband|wife|partner) also(?: .{0,24})?",
  "local application|locally(?: today| now)?|la|l a|thin layer|patli parat|ooper se|upar se|externally|external use",
  "(?:\\d+(?:\\.\\d+)? |half |aadha |0.5 )(?:min|minutes|hours?|hour|ghanta|ghante|घंटा|घंटे|मिनट)(?: (?:se|ke|से|के))? ?(?:before|after|pehle|baad|पहले|बाद|gap)?(?: .{0,24})?",
];
/** Said while putting something right. The value that was dropped is looked at in leftovers.ts. */
const CORRECTING = "nahi|nahin|na|no|not|sorry|galti|galat|mean|actually|rather|instead|make|increase|increased|decrease|decreased|reduce|reduced|raise|lower|badha|badhao|badhakar|badhake|ghata|ghatao|ghatake|kam|change|changed|switch|replace|badal|badalke|jagah|from|than|double|ab|only|नहीं|नही|मत|सॉरी|गलत|बढ़ा|बढ़ाकर|घटा|घटाकर|बदल|बदलकर|जगह|कम|illa|illai|இல்ல|இல்லை|maathi|மாத்தி|jyada|zyada|ज्यादा";
/** Nothing to do with how it is taken. */
const CHATTER = "(?:kitna|kitni|kitne|kaunsi|kaunsa|kaun si|kya|kab)(?: [^ ]+){0,5}|(?:ok |okay |theek hai )?(?:sir |doctor )?(?:thank you|thanks|shukriya|dhanyavaad)(?: [^ ]+){0,3}|rev sos|review sos|(?:all|sab|sabhi|saari|सब|सभी)(?: (?:of )?(?:them|these|this|dawai|dawa|medicines|tablets))?(?: for)?|(?:aaj|today|आज) se|from today|(?:mummy|mummyji|mother|maa|papa|father|dad|aap|aapke|inke|unke|iske|uske|bachche|bachchi|baby|beti|bete|biwi|wife|husband|patient|मम्मी|पापा|आपके|बच्चे|amma|appa) (?:ke liye|ko|के लिए|को)|for (?:him|her|you|mummy|the (?:child|baby|patient))|(?:naam |mujhe |hame )?(?:yaad|pata|maloom) (?:nahi|नहीं)|don't (?:know|remember)|(?:(?:teeno|dono|sab|sabhi|yeh|ye|isko|inko) )*(?:band|bandh|बंद) (?:mat|nahi|मत|नहीं)(?: (?:karna|karo|kariye|kijiye|करना|करो))?|(?:samajh|samjh) (?:hi )?(?:nahi|nahin) (?:aata|aati|aaya|aa raha|aa rahi)|(?:phir|fir|wapas|dobara) se (?:shuru|start|chalu)(?: (?:karo|karna|karein|kar do|kijiye))?|resume|restart|(?:phir|then|and then|aur phir|uske baad|फिर|apram|அப்புறம்) (?:stop|band|bandh|close|बंद|niruthidunga|நிறுத்திடுங்க)(?: (?:kar|do|dena|kar do|kar dena|karna|कर दो|करना))?|(?:se |ke |से |के )?(?:pehle|pahle|baad|before|after|पहले|बाद)";
/** A return date or a test, which orphans.ts looks for. */
const NEXT_VISIT = "next visit|next time|agli baar|अगली बार|(?<=^ )(?:phir |then |aur |and )?(?:after |in )?\\d+ (?:days?|weeks?|months?|din|hafte|hafta|mahine|mahina|दिन|हफ्ते|महीने|naal|vaaram|maasam|நாள்|வாரம்|மாசம்|மாதம்)(?: (?:ke )?(?:baad|later|बाद|के बाद|kazhichu|kalichu|கழிச்சு|கழித்து))?(?= $)|aana|aaiye|aao|dikhana|dikhaiye|dikhao|come back|come again|review|recheck|follow up|आना|आइए|दिखाना|दिखाइए|vaanga|வாங்க|test|tests|report|reports|cbc|hba1c|x ray|ecg|jaanch|जांच";
/** "3 days max" and "at least 8 weeks" say something about the number beside them. */
const BOUND = "max|maximum|minimum|min|at least|atleast|at most|about|around|approx|kam se kam|zyada se zyada|lagbhag|karib|or more|or so|कम से कम";
/** Any of these left over could change how much, how often, how long, when or whether. */
const CHANGES =
  "if|unless|when|whenever|while|awake|waking|jaagte|jagte|जागते|until|till|untill|upto|except|only|max|maximum|minimum|min|limit|atleast|least|most|more|less|than|not|no|don't|dont|never|avoid|without|skip|miss|hold|stop|band|bandh|restart|resume|again|before|after|then|next|followed|increase|increased|decrease|decreased|reduce|double|half|taper|titrate|adjust|gradually|raise|lower|change|switch|instead|replace|first|second|third|last|from|week|weeks|month|months|year|years|hour|hours|alternate|sos|prn|needed|required|night|morning|evening|noon|afternoon|bedtime|breakfast|lunch|dinner|food|meal|meals|empty|sundays?|mondays?|tuesdays?|wednesdays?|thursdays?|fridays?|saturdays?|weekends?|weekdays?|off|gap|break|cycles?|rest|extra|another|both|other|others|mon|tue|wed|thu|fri|today|tomorrow|tonight|once|twice|thrice|stat|surgery|operation|procedure|scan|period|periods|" +
  "agar|jab|jis|tab|jabtak|tak|nahi|nahin|mat|bina|zyada|jyada|kam|badha|badhao|badhana|ghata|ghatao|ghatana|dugna|phir|fir|baad|pehle|pahle|pehli|sirf|hafta|hafte|mahina|mahine|saal|ghanta|ghante|subah|dopahar|shaam|raat|khali|nashta|nashte|kal|parso|aaj|roko|rok|chhod|chhodkar|badal|jagah|aadha|aadhi|dedh|dhai|warna|alawa|" +
  "अगर|जब|जिस|तब|तक|नहीं|मत|बिना|ज्यादा|ज़्यादा|कम|बढ़ा|बढ़ाओ|घटा|घटाओ|फिर|बाद|पहले|सिर्फ|हफ्ता|हफ्ते|महीना|महीने|घंटा|घंटे|सुबह|दोपहर|शाम|रात|खाली|कल|परसों|आज|बंद|रोक|छोड़|छोड़कर|आधा|आधी|डेढ़|" +
  "aprom|appuram|apram|mudhal|varai|varaikkum|illa|illai|vendam|niruthu|niruthunga|kaalai|kaalaila|madhiyam|maalai|iravu|raathiri|naalaikku|innaikku|vaaram|maasam|mani|munnadi|piragu|அப்புறம்|முதல்|வரை|இல்லை|வேண்டாம்|நிறுத்து|நிறுத்துங்க|காலை|மதியம்|மாலை|இரவு|ராத்திரி|நாளைக்கு|வாரம்|மாதம்|மணி|முன்|பிறகு";

const SIDES = "left|right|both|baaye|baayein|baayi|daaye|daayein|daayi|dono|donon|baen|dahine|दोनों|बाएं|बायें|दाएं|दायें|दाहिने|idadhu|valadhu|rendu|இடது|வலது|இரண்டு";
/** "Once a week" beside "on Saturday" adds nothing. */
const RATE = "once|twice|thrice|week|weekly|hafte|hafta|month|monthly|mahine|hour|hours|hourly|times|baar|हफ्ते|महीने|बार|vaaram|வாரம்";
const DAYTIME = "morning|night|evening|noon|afternoon|bedtime|hs|subah|dopahar|shaam|raat|sone|सुबह|दोपहर|शाम|रात|kaalaila|madhiyam|maalai|iravu|raathiri|nightu|காலை|மதியம்|மாலை|இரவு|ராத்திரி";
const THEN = "phir|fir|then|फिर|apram|appuram|அப்புறம்|uske baad|iske baad|उसके बाद|afterwards";
/** "Phir band", "and stop": how a course ends. */
const ENDS = `(?:(?:${THEN}|and|aur|और|and then) )*(?:stop|band|bandh|बंद|niruthidunga|niruthunga|நிறுத்திடுங்க|நிறுத்துங்க)(?: (?:it|kar|karo|karna|karein|do|dena|dijiye|ho|jayegi|jaayegi|कर|करो|करना|दो|देना))*`;
const CUE = "nahi|nahin|sorry|galat|galti|actually|i mean|instead|make it|kar do|kar dete|kar dena|badal|jagah|rather|नहीं|सॉरी|कर दो|कर देते|बदल|जगह|illa|maathi|இல்ல|மாத்தி";
/** "Increase to 10" is a change that was made. On a line that did not change, it is a plan for later. */
const MOVING = "increase|increased|decrease|decreased|reduce|reduced|raise|lower|badha|badhao|badhakar|badhake|ghata|ghatao|ghatake|kam|double|बढ़ा|बढ़ाकर|घटा|घटाकर|कम";
/** With one of these, a word nobody knows is a condition: "only on dialysis days". */
const ONLY = "only|sirf|except|keval|mattum|सिर्फ|केवल|மட்டும்";
/** "Today Dolo 650" and "Now Doxy 100" begin an order. They change nothing about it. */
const OPENING = /^\s*(?:today|now|aaj|ab|abhi|आज|अब)$/i;
/** The eye in "eye drops", which the form already says. */
const ORGANS: Record<string, string> = { eye: "eye|eyes|aankh|aankhon|आंख|आंखों|kannu|kan|கண்", ear: "ear|ears|kaan|कान|kaadhu|காது", nasal: "nose|nasal|naak|नाक|mooku|mookku|மூக்கு" };
const isWord = (t: Token) => /[\p{L}\p{N}½¼¾]/u.test(t.c);
const spaced = (words: Token[]) => ` ${words.map((t) => t.c).join(" ")} `;
const inside = (t: { start: number; end: number }, e: { start: number; end: number }) => e.start < t.end && t.start < e.end;

/** The words of `text` that a reading needs. Taking out any other word leaves the value as it was. */
function needed<T>(text: string, read: (s: string) => T | null, same: (a: T, b: T) => boolean): Token[] {
  const words = tokens(text).filter(isWord);
  const value = read(text);
  if (value === null) return [];
  let left = text;
  return words.filter((t) => {
    const without = left.slice(0, t.start) + " ".repeat(t.end - t.start) + left.slice(t.end);
    const next = read(without);
    if (next === null || !same(next, value)) return true;
    left = without;
    return false;
  });
}

type Reader = { read: (s: string) => unknown; same: (a: never, b: never) => boolean; value: unknown };
/** What each field of a line reads, so a second telling of the same thing is not a leftover. */
function readers(b: Order, eyes = true): Record<string, Reader> {
  const { line } = b;
  const insulin = b.match.ingredients.some((i) => i.includes("INSULIN"));
  const eye = eyes && ((b.form ?? "").includes("eye") || line.form.value === "eye");
  const sips = b.match.ingredients.some((i) => i.includes("REHYDRATION"));
  const count = line.amount.value && COUNTED.has(line.amount.value.unit) ? line.amount.value.value : null;
  return {
    timing: { value: line.timing.value, read: (s) => parseTiming(s, { insulin, eye, sips, amount: count }).value, same: ((x: Timing, y: Timing) => sameRate(x, y, true)) as Reader["same"] },
    food: { value: line.food.value, read: (s) => parseFood(s).value, same: (x, y) => x === y },
    duration: { value: line.duration.value, read: (s) => parseDuration(s).value, same: (x, y) => durationText(x) === durationText(y) },
    amount: { value: line.amount.value, read: (s) => parseQuantity(s, b.form).value, same: ((x: { value: number; unit: string }, y: { value: number; unit: string }) => x.value === y.value && x.unit === y.unit) as Reader["same"] },
    side: { value: line.side.value, read: (s) => parseSide(s, eye), same: (x, y) => x === y },
  };
}

/** Food, a length or a fuller schedule that the reader quoted for this medicine and filed nowhere. True when it took in all of the words. */
function adopt(b: Order, piece: string, at: Evidence, text: string): boolean {
  const { line } = b;
  const covers = (said: string, need: Token[], from: number) => tokens(said).filter((t) => isWord(t) && t.start >= from).every((t) => need.some((n) => n.start === t.start) || !!find(` ${t.c} `, `${GRAMMAR}|${MEAL}|${RATE}|from`));
  // "Dard ho tab", and then "din mein do se zyada nahi".
  const most = line.timing.value?.kind === "asNeeded" && !line.timing.value.maxPerDay && !line.timing.value.most && line.timing.state !== "doctor" && isAll(plain(piece), LIMIT) ? parseTiming(piece).value : null;
  if (most?.kind === "asNeeded" && (most.maxPerDay || most.most)) {
    line.timing = { ...line.timing, value: most, text: timingText(most), evidence: [...line.timing.evidence, at] };
    return true;
  }
  if (find(plain(piece), CUE)) return false;
  const food = parseFood(piece).value;
  if (food && line.food.state === "blank" && !line.food.question && covers(piece, needed(piece, (x) => parseFood(x).value, (x, y) => x === y), 0)) {
    line.food = { value: food, text: foodText(food), state: "ok", evidence: [at] };
    return true;
  }
  const length = parseDuration(piece).value;
  if (length && "days" in length && line.duration.state === "blank" && !line.duration.question && covers(piece, needed(piece, (x) => parseDuration(x).value, (x, y) => durationText(x) === durationText(y)), 0)) {
    line.duration = { value: length, text: durationText(length), state: "ok", evidence: [at] };
    return true;
  }
  // "Daily", and then "from Tuesday to Sunday" straight after it.
  const e = line.timing.evidence[0];
  if (line.timing.state !== "ok" || !e || e.segmentId !== at.segmentId || e.end > at.start || /[,;.।\n]/.test(text.slice(e.end, at.start))) return false;
  const both = text.slice(e.start, at.end);
  const fuller = parseTiming(both, { amount: line.amount.value && COUNTED.has(line.amount.value.unit) ? line.amount.value.value : null }).value;
  const now = line.timing.value;
  if (!fuller || fuller.kind === "asNeeded" || !now || line.timing.evidence.length > 1 || (sameRate(fuller, now) && !(now.kind === "times" && fuller.kind === "daily"))) return false;
  // It may only add to what was read. "Daily" takes in the days, and "subah" takes in "aur raat ko".
  const grows = now.kind === "daily" ? fuller.kind === "daily" && (["morning", "noon", "evening", "night"] as const).every((k) => !now[k] || fuller[k] === now[k]) : now.kind === "times" && ((now.perDay === 1 && (fuller.kind === "spaced" || fuller.kind === "weekly")) || (fuller.kind === "daily" && [fuller.morning, fuller.noon, fuller.evening, fuller.night].filter(Boolean).length === now.perDay));
  if (!grows) return false;
  if (!covers(both, needed(both, (x) => parseTiming(x).value, (x, y) => sameRate(x, y, true)), at.start - e.start)) return false;
  line.timing = { value: fuller, text: timingText(fuller), state: "ok", evidence: [{ ...e, end: at.end }] };
  return true;
}

/** "6 teen din, uske baad band" without the words that end the course. */
function beforeEnd(text: string): string {
  const words = tokens(text).filter(isWord);
  const from = words.findIndex((_, i) => isAll(spaced(words.slice(i)), ENDS));
  return from < 0 ? text : text.slice(0, words[from].start);
}

/** The words of a later step that are not an amount, a time or a length. */
function unread(text: string, b: Order, shown?: Set<number>): Token[] {
  // "OD 1 week" after "TDS 1 week, BD 1 week" is once a day, in an eye order too.
  const all = readers(b, false);
  const need = [all.timing, all.duration, all.amount].flatMap((r) => needed(text, r.read as (s: string) => object | null, r.same as unknown as (x: object, y: object) => boolean)).map((t) => t.start);
  const then = !!find(plain(text), THEN);
  return tokens(text).filter(isWord).filter((t) => !need.includes(t.start) && (t.n === undefined || (!!shown && !shown.has(t.n))) && !find(` ${t.c} `, `${GRAMMAR}|${THEN}|${RATE}|stop|band|bandh${then ? "|increase|increased|decrease|reduce|raise|badha|badhao|badhakar|ghata|ghatao|ghatakar|kam|बढ़ा|बढ़ाकर|घटा|घटाकर" : ""}`));
}

const NUMBERS = /\d+(?:\.\d+)?/g;
/** Every number the line already shows, including the strength it had before. */
function shownNumbers(b: Order): Set<number> {
  const { line } = b;
  const texts = [line.strength.text, line.previously ?? "", line.amount.text, line.duration.text, line.timing.text, line.name.text, ...(line.steps ?? []).map((x) => x.text), ...[line.strength, line.amount, line.duration, line.timing].flatMap((f) => (f.choices ?? []).map((x) => x.label))];
  const t = line.timing.value;
  return new Set([
    ...texts.flatMap((x) => plain(x).match(NUMBERS) ?? []).map(Number),
    ...(t?.kind === "daily" ? [t.morning, t.noon, t.evening, t.night] : []), ...(b.strength?.parts.flatMap((x) => [x.value, x.value * 1000, x.value / 1000]) ?? []), Number(b.strength?.label || NaN),
  ]);
}

/**
 * Words that say again what the line shows, such as "teen baar" after "TDS", or that say an earlier value which was then corrected.
 * `settled` is true when a correction, a change or another sentence stands between the two values. leftovers.ts asks about those.
 */
function accounted(text: string, b: Order, settled: (field: string) => boolean): Set<number> {
  const all = readers(b);
  const words = tokens(text).filter(isWord);
  const known = new Set<number>();
  const numbers = shownNumbers(b);
  const name = new Set(tokens(`${b.line.name.text} ${b.line.name.value ?? ""}`).map((t) => t.c));
  // A number that isn't a length or a count of doses is an earlier strength, once something has replaced it.
  const old = (w: Token) => settled("strength") && !!b.match.products.length && w.n !== undefined && w.n > 1 && !find(` ${words[words.indexOf(w) + 1]?.c ?? ""} `, "d|days?|din|weeks?|hafte|hours?|ghante|months?|mahine|times?|baar");
  for (const w of words) if ((w.n !== undefined && numbers.has(w.n)) || old(w) || (w.n === undefined && name.has(w.c))) known.add(w.start);
  // The first few words at a time, so "teen baar khane ke baad paanch din" is three repeats and not one riddle.
  for (let i = 0; i < words.length; i++)
    for (let n = Math.min(7, words.length - i); n > 0; n--) {
      const part = words.slice(i, i + n);
      const said = text.slice(part[0].start, part[n - 1].end);
      if (/[,;](?:\s|$)/.test(said)) continue;
      const hit = Object.entries(all).some(([field, r]) => {
        const v = r.read(said);
        // "Not more than two a day" is not said by a plain "only if needed".
        const [heard, has] = [v, r.value] as (Timing | null)[];
        if (field === "timing" && heard?.kind === "asNeeded" && (heard.maxPerDay || heard.most) && !(has?.kind === "asNeeded" && has.maxPerDay === heard.maxPerDay && has.most?.value === heard.most?.value)) return false;
        if (field === "timing" && v !== null && r.value !== null && sameRate(v as Timing, r.value as Timing)) {
          const need = needed(said, r.read, r.same as never).map((t) => t.start + part[0].start);
          return part.every((w) => need.includes(w.start) || (w.n !== undefined && numbers.has(w.n)) || !!find(` ${w.c} `, `${GRAMMAR}|${RATE}`));
        }
        if (v === null || !(r.value !== null && r.same(v as never, r.value as never)) && !(r.value !== null && settled(field))) return false;
        const need = needed(said, r.read, r.same as never).map((t) => t.start + part[0].start);
        return part.every((w) => need.includes(w.start) || !!find(` ${w.c} `, GRAMMAR));
      });
      if (!hit) continue;
      part.forEach((w) => known.add(w.start));
      i += n - 1;
      break;
    }
  return known;
}

export const EVENT = "operation|surgery|procedure|scan|ct|mri|test|extraction|delivery|dialysis|endoscopy|angiography|angio|daant|dant|dental|tooth|vaccination|fasting|ramzan|roza|ऑपरेशन|सर्जरी|जांच|दांत|அறுவை|ஆபரேஷன்";
const SPAN = "day|days|din|dino|hour|hours|ghante|ghanta|week|weeks|hafta|hafte|month|months|mahina|mahine|दिन|दिनों|घंटे|हफ्ते|हफ्ता|महीने|naal|vaaram|நாள்|வாரம்";
export const DAY_NAMES = "sunday|monday|tuesday|wednesday|thursday|friday|saturday|somwar|somvar|mangalwar|budhwar|guruwar|shukrawar|shaniwar|ravivar|itwar|सोमवार|मंगलवार|बुधवार|गुरुवार|शुक्रवार|शनिवार|रविवार|thingal|sevvai|budhan|viyazhan|velli|sani|gnayiru|திங்கள்|செவ்வாய்|புதன்|வியாழன்|வெள்ளி|சனி|ஞாயிறு";
/** Words that tie a stop to a day, a time or a condition. */
const WITH_STRINGS =
  `${DAY_NAMES}|(?:sirf|only|just|bas|सिर्फ|mattum) (?:kal|parso|aaj|today|tomorrow|tonight|subah|raat|shaam|dopahar|the morning|the night|[^ ]+ (?:day|morning|night))|(?:kal|parso|tomorrow|कल) (?:subah|raat|morning|night|सुबह|रात)|(?:[^ ]+ )(?:tak|till|तक|varai|varaikkum|வரை|வரைக்கும்)|(?:morning|night|evening|day) (?:of|before|after)|while|during|whilst|temporarily|for now|filhal|फिलहाल|abhi ke liye|if|agar|unless|in case|when|whenever|jab|jis din|us din|अगर|जब|जिस दिन|until|till|jab tak|tab tak|जब तक|restart|resume|re start|start again|begin again|begin it again|(?:phir|wapas|dobara|फिर|वापस) (?:se |से )?(?:shuru|chalu|start|le|lena|शुरू|चालू)|` +
  `(?:\\d+ (?:${SPAN}) )(?:before|after|prior|earlier|pehle|pahle|baad|ke liye|tak|पहले|बाद|के लिए|तक|munnadi|முன்)|(?:for|after|in) (?:the )?(?:next )?\\d+ (?:${SPAN})|(?:only|just|sirf|bas|सिर्फ) (?:for )?\\d+ (?:doses?|times?|baar|${SPAN})|\\d+ (?:doses?|times?|baar|${SPAN}) (?:only|hi|sirf|bas)|(?:before|after|on the day of|day of|during) (?:the |your |any |her |his )?(?:[^ ]+ )?(?:${EVENT})|(?:${EVENT}) (?:se|ke|ki|wale|से|के|वाले)|` +
  `(?:from|kal se|कल से) (?:tomorrow|next)|from tomorrow|kal se|कल से|naalaikku|நாளைக்கு|[^ ]+ (?:aaye|ho|hua|hui|lage|aayi|soojen|sooje|आए|हो|लगे) (?:to|toh|tab|तो|तब)|[^ ]+ (?:irundha|vandha|aana|இருந்தா|வந்தா)`;
const TAKES = "take|takes|taking|taken|took|use|used|using|had|finished|completed|been on|was on|were on|lete|leti|leta|liya|li|le rahe|le rahi|le raha|khate|khati|khata|khayi|khaya|लेते|लेती|लेता|लिया|ले रहे|ले रही|खाते|खाती";
/** Why it is stopped, or how it was taken until now. None of it limits the stop: "you have been taking it for 5 days", "it hurts when you take it", "bleeding after the last operation". */
const REASONS = [
  `(?:because|kyunki|kyonki|since (?:you|your|it|she|he|her|his)|क्योंकि) [^,]*`,
  `(?:jab|when|whenever|if|after|जब) (?:bhi |also |ever )?(?:you |she |he |they |i |aap |tum |yeh |isko |आप )*(?:${TAKES})(?: (?:it|them|this|ho|hai|hain|hoon|hu|हो|है|हैं))*(?: (?:to|toh|tab|तो|तब))?`,
  `(?:${TAKES}) (?:[^ ,]+ ){0,4}?(?:for |in |since )?(?:the )?(?:last |past |about )?\\d+ (?:${SPAN})(?! (?:before|after|pehle|baad))`,
  `(?:after|before|during|in|since) (?:the |your |her |his )?(?:last|previous|earlier) [^ ,]+|(?:pichhle|pichhli|pichle|pichli|पिछले|पिछली) [^ ,]+(?: (?:ke|ki|mein|के|में))?(?: (?:baad|बाद))?`,
  "(?:from|since) (?:today|now) | (?:aaj|ab|abhi|आज|अब|अभी) (?:se|से)",
];
/** Says that the stop has a day, a length, an end or a condition. A reason is not one. */
function limited(words: string): boolean {
  const clauses = words.split(/[,;]/).map((x) => plain(x));
  const s = REASONS.reduce((x, r) => {
    for (let m = find(x, r); m; m = find(x, r)) x = `${x.slice(0, m.index)} ${x.slice(m.index + m[0].length)}`.replace(/ {2,}/g, " ");
    return x;
  }, clauses.join(" , ").replace(/ {2,}/g, " "));
  return !!find(s, WITH_STRINGS);
}
/** True when the words the reader kept aside from a stop say when, how long or under what condition. A reason, a number or a "not" is no limit, so the stop stays a stop. */
export const keepsStrings = (instructions: string[], own = "", list?: MedicineList): boolean => instructions.some((x) => limited(mine(x, own, list)));
/** The words up to the next medicine and after the last one. "Stop Brufen and take Dolo for five days" puts no limit on the stop. */
function mine(words: string, own: string, list?: MedicineList, at = 0): string {
  if (!list || !own) return words;
  const others = mentionsIn(words, list).filter((m) => m.sure && ![key(own)].some((n) => n.startsWith(m.key) || m.key.startsWith(n)));
  const border = (from: number, to: number) => [...words.slice(from, to).matchAll(/[,;]|\s(?:and|aur|then|phir|और|फिर|மற்றும்)\s/gi)];
  const next = others.find((m) => m.start >= at);
  const last = others.filter((m) => m.end <= at).at(-1);
  const end = next ? at + (border(at, next.start).at(-1)?.index ?? next.start - at) : words.length;
  const cut = last ? border(last.end, at)[0] : undefined;
  const start = last ? (cut ? last.end + cut.index + cut[0].length : last.end) : 0;
  return words.slice(start, end);
}
export function hasStrings(words: string, own = "", list?: MedicineList): boolean {
  // Only the sentence that says stop, and only up to what takes its place: "Brufen band karo, uski jagah Dolo, dard ho to".
  return words.split(/(?<=[.?!।\n])\s+|\n/).some((x) => {
    const at = own ? Math.max(0, x.toLowerCase().indexOf(own.toLowerCase())) : 0;
    const said = mine(x, own, list, at);
    const s = plain(said);
    const stop = find(s, STOPPING);
    // "Phir band" ends a course. "Hata ke dus din kar do" puts one value in place of another.
    const only = !find(s, "if|agar|unless|when|whenever|jab|in case|अगर|जब|ho to|ho toh|aaye to|lage to");
    if (!stop || (only && find(s, `(?:${THEN}|then|and) (?:stop|band|bandh|बंद)`)) || find(s, "(?:don't|dont|do not|never|not) (?:stop|restart|start|resume)|band (?:mat|nahi)|(?:hata|हटा) (?:ke|kar|के|कर)")) return false;
    const swap = /(?:uski|iski|uske|iske)\s+(?:jagah|badle)|(?:उसकी|इसकी)\s+(?:जगह|बदले)|\binstead\b|in its place|replace with|adhukku badhila|அதுக்கு பதிலா/i.exec(said);
    return limited(swap && swap.index > 0 && find(plain(said.slice(0, swap.index)), STOPPING) ? said.slice(0, swap.index) : said);
  });
}

/** Adds the doctor's own words to a line, once. */
export function addSaid(b: Pick<Order, "line">, text: string, evidence: Evidence[], check = false) {
  const words = text.replace(/\s+/g, " ").replace(/^(?:doctor|dr|patient)\s*:\s*/i, "").replace(/^[\s,;:.\-–]+|[\s,;:\-–]+$/g, "").trim();
  const old = b.line.asSaid;
  if (!words || old?.state === "doctor" || (old && plain(old.text).includes(plain(words).trim()))) return;
  // "Given now in clinic", and then the whole order with those words in it.
  const all = old?.text && !plain(words).includes(plain(old.text).trim()) ? `${old.text}. ${words}`.replace(/\.\. /g, ". ") : words;
  const field: Field<string> = { value: all, text: all, state: check || old?.state === "check" ? "check" : "ok", evidence: [...(old?.evidence ?? []), ...evidence] };
  b.line.asSaid = field.state === "check" ? ask(field, `Heard "${short(all)}". Print these words?`, [{ label: "Print them as said", value: all }, { label: "Leave them out", value: "" }]) : field;
}
const short = (s: string) => (s.length <= 60 ? s : `${s.slice(0, 57).replace(/\s+\S*$/, "")}...`);

/**
 * Puts every leftover word of each order on its line.
 * Returns the words that say nothing about the schedule, for "Heard, not used".
 * `used` holds the words shown elsewhere on the page: facts, the return visit, what the patient was told.
 */
export function readWhole(c: { lines: Order[]; segments: Segment[]; used: Evidence[]; restated: Evidence[]; list: MedicineList }): TrayItem[] {
  const beside: TrayItem[] = [];
  for (const { line } of c.lines) if (line.timing.value?.kind === "asNeeded" && line.condition.state === "ok" && isAll(plain(line.condition.text), AS_NEEDED)) line.condition = { ...blank(), evidence: line.condition.evidence };
  const orders = c.lines.filter((b) => isOrder(b.line) && b.from !== "previous" && !b.held && b.line.asSaid?.state !== "doctor");
  const FIELD = ["timing", "food", "duration", "amount", "side"] as const;
  /** The rest of the sentence after a quote that stopped early. */
  const beyond = new Map<Order, Evidence>();
  const free = new Map<Order, { segmentId: string; words: Token[] }[]>();

  for (const seg of c.segments) {
    if (seg.source === "photo") continue;
    const words = tokens(seg.text).filter(isWord);
    if (!words.length) continue;
    const here = (e: Evidence) => e.segmentId === seg.id;
    const used = new Set<Token>();
    const spend = (e: { start: number; end: number }) => words.forEach((w) => inside(w, e) && used.add(w));
    c.used.filter(here).forEach(spend);
    for (const b of c.lines) {
      const { line } = b;
      [...line.name.evidence, ...line.strength.evidence, ...line.form.evidence, ...line.condition.evidence, ...line.route.evidence, ...(line.asSaid?.evidence ?? [])].filter(here).forEach(spend);
      const all = readers(b);
      for (const f of FIELD)
        for (const e of line[f].evidence.filter(here)) {
          const r = all[f];
          const text = seg.text.slice(e.start, e.end);
          const read = r.read(text);
          // "1 tablet" worked out from "morning, 750 night" has read none of those words itself.
          if (f === "amount" && read === null && line.timing.evidence.some((t) => t.segmentId === e.segmentId && t.start === e.start && t.end === e.end)) continue;
          // A field with an open question shows its words in that question. One nobody could read keeps them free.
          // "Monday" alone is a schedule only for a weekly medicine, and pad.ts has already read it.
          // Two pieces read as one schedule each keep only the words they needed, so "if BP is above 160" beside "in the evening" stays free.
          const pieces = f === "timing" && line[f].evidence.length > 1;
          if (line[f].state === "doctor" || (read === null && r.value !== null && line[f].state === "ok") || (!pieces && read !== null && (r.value === null || !r.same(read as never, r.value as never)))) spend(e);
          else if (read !== null) for (const w of f === "food" ? [...needed(text, r.read, r.same as never), ...tokens(text).filter((t) => !!find(` ${t.c} `, MEAL))] : needed(text, r.read, r.same as never)) spend({ start: e.start + w.start, end: e.start + w.end });
          else if (line[f].question && line[f].choices?.length && (!pieces || r.value === null)) spend(e);
        }
      // "Then 8 mg for 5 days" is a step. "Increase to 14 units after 1 week" holds words that no step can carry, so it stays as it was said.
      const steps = line.steps?.filter((x) => {
        const mine = x.evidence.filter(here);
        const whole = mine.every((e) => {
          const text = beforeEnd(seg.text.slice(e.start, e.end));
          // "75 on Sunday" with the day left out of its field.
          const days = x.timing ? null : parseTiming(text).value;
          if (days?.kind === "weekly") {
            x.timing = days;
            x.text = [x.text, timingText(days)].filter(Boolean).join(", ");
          }
          // "Phir band" on its own is no step. It goes with the one before it, below.
          if (!text.trim() && line.steps!.length > 1) return false;
          // "BD day 3 and 4" and "weekly four": a number the step doesn't show goes with it, as it was said.
          const left = unread(text, b, valuesOn({ ...line, steps: [x], timing: { ...line.timing, value: null, text: "" }, duration: { ...line.duration, value: null, text: "" }, asSaid: undefined, condition: { ...line.condition, text: "" } }));
          if (!left.length) return true;
          if (left.some((t) => t.n !== undefined) && left.every((t) => t.n !== undefined || !!find(` ${t.c} `, "day|days|din|dose|doses|injections?|times|week|and|aur"))) {
            const parts = tokens(text).filter(isWord);
            let a = parts.findIndex((t) => t.start === left[0].start);
            while (a > 0 && find(` ${parts[a - 1].c} `, "day|days|din")) a--;
            const days = find(` ${parts[a].c} `, "day|days|din");
            const own = text.slice(parts[a].start, left[left.length - 1].end);
            x.said = days ? own : tidy(text.replace(/^\s*(?:then|phir|and|aur|फिर)\s+/i, "").replace(/[\s,;.]+$/, ""));
            if (days) x.text = `${x.text}, ${own}`;
            else Object.assign(x, { timing: null, duration: null, amount: null, text: x.said });
            return true;
          }
          // "Twice a day if tolerated" is a step with a condition, and the words go with it.
          const from = left[0].start;
          const words = text.slice(from).trim();
          if (!(x.timing || x.amount) || !find(` ${left[0].c} `, "if|unless|agar|when|provided|अगर") || left.some((t) => t.n !== undefined)) return false;
          // "If counts are fine then two tablets": the condition ends at "then", or where the dose starts.
          const all = tokens(text).filter(isWord);
          let to = all.findIndex((t) => t.start === left[left.length - 1].start);
          while (all[to + 1] && all[to + 1].n === undefined && !find(` ${all[to + 1].c} `, `${THEN}|for|and|aur`) && !/[,;.।\n]/.test(text.slice(all[to].end, all[to + 1].start))) to++;
          const said = tidy(text.slice(from, all[to].end));
          if (!words || x.said) return true;
          x.said = said;
          x.text = `${x.text}, ${said}`;
          return true;
        });
        if (whole) mine.forEach(spend);
        return whole;
      });
      if (steps && steps.length < line.steps!.length) line.steps = steps.length ? steps : undefined;
      // "Phir 6 teen din, uske baad band": the end of the course goes with its last step.
      const tail = line.steps?.at(-1);
      const tailAt = tail?.evidence.find(here);
      if (tail && tailAt && !/(?:stop|band|बंद)\b/i.test(tail.said ?? "")) {
        const rest = words.filter((w) => w.start >= tailAt.start && w.end <= sentence(seg.text, tailAt.start, tailAt.end).end);
        const from = rest.findIndex((_, i) => isAll(spaced(rest.slice(i)), ENDS));
        if (from >= 0) {
          const ends = seg.text.slice(rest[from].start, rest.at(-1)!.end);
          tail.said = [tail.said, ends].filter(Boolean).join(", ");
          if (tail.amount || tail.timing || tail.duration) tail.text = `${tail.text}, ${ends}`;
          spend({ start: rest[from].start, end: rest.at(-1)!.end });
        }
      }
    }

    // Whose words are they? The medicine whose quote holds them, and after its name rather than the next one's.
    const first = c.lines.flatMap((b) => b.line.name.evidence.filter(here).map((e) => ({ b, ...e })));
    const met = mentionsIn(seg.text, c.list).filter((m) => m.sure && !first.some((n) => inside(m, n)));
    // "Teacher should keep Asthalin at school" names a medicine that is on the page already.
    const again = met.flatMap((m) => c.lines.filter((b) => key(b.line.name.value ?? b.line.name.text) === key(m.name)).slice(0, 1).map((b) => ({ b, segmentId: seg.id, start: m.start, end: m.end })));
    const names = [...first, ...again].sort((x, y) => x.start - y.start);
    const others = met.filter((m) => !again.some((n) => n.start === m.start));
    // The reader may stop quoting early. What follows its quote in the same sentence, up to the next medicine, is still this order.
    const reach = new Map<Order, { start: number; end: number }>();
    for (const b of orders) {
      const name = b.line.name.evidence.find(here);
      if (!name) continue;
      const s = sentence(seg.text, name.start, name.end);
      const mine = b.body.filter((e) => here(e) && e.start < s.end && s.start < e.end);
      const from = Math.max(name.end, ...mine.map((e) => e.end));
      // A new line, or "2)" in a numbered list, begins something else.
      const cut = /\n|(?:^|\s)\d{1,2}[.)]\s/.exec(seg.text.slice(from, s.end));
      const next = Math.min(cut ? from + cut.index : s.end, ...[...names, ...others].filter((m) => m.start >= name.end).map((m) => m.start));
      if (from < next && !/[?？]\s*$/.test(seg.text.slice(s.start, s.end))) {
        reach.set(b, { start: from, end: next });
        beyond.set(b, { segmentId: seg.id, start: from, end: next });
      }
    }
    for (const w of words) {
      if (used.has(w) || others.some((m) => inside(w, m))) continue;
      const mine = orders.filter((b) => b.body.some((e) => here(e) && inside(w, e)) || (reach.has(b) && inside(w, reach.get(b)!)));
      if (!mine.length) continue;
      const s = sentence(seg.text, w.start, w.end);
      const before = [...names, ...others.map((m) => ({ b: null, ...m }))].filter((n) => n.end <= w.start && n.start >= s.start).sort((x, y) => y.start - x.start)[0];
      // Two strengths of one order share a name, so the word belongs to the line that was given it.
      const owner = before ? ((before.b?.group && mine.find((b) => b.group === before.b!.group)) || before.b) : (names.find((n) => n.start >= w.end && n.end <= s.end && mine.includes(n.b as Order))?.b ?? (mine.length === 1 || new Set(mine.map((b) => key(b.line.name.text))).size === 1 ? mine[0] : null));
      // "Then shift to Tiova" and "and add Pan" lead up to the next medicine.
      const next = [...others, ...names].filter((n) => n.start >= w.end && n.end <= s.end).sort((x, y) => x.start - y.start)[0];
      if (next && before && isAll(plain(seg.text.slice(w.start, next.start)), LEADS_UP) && !/[,;]/.test(seg.text.slice(w.start, next.start))) continue;
      // "Weight kam karna hai" in the same quote is advice, and orphans.ts looks for that.
      if (!before && !names.some((n) => n.start >= s.start && n.end <= s.end) && isAdvice(seg.text.slice(s.start, s.end))) continue;
      // "Jis din khana na khao us din Glimy mat lena" is about Glimy, whoever the reader quoted it for.
      const elsewhere = [...others, ...names.filter((n) => n.b !== owner)].some((m) => m.start >= s.start && m.end <= s.end) && !names.some((n) => n.b === owner && n.start >= s.start && n.end <= s.end);
      if (!owner || elsewhere || !mine.includes(owner as Order)) continue;
      const list = free.get(owner as Order) ?? [];
      const run = list.find((x) => x.segmentId === seg.id);
      if (run) run.words.push(w);
      else list.push({ segmentId: seg.id, words: [w] });
      free.set(owner as Order, list);
    }
  }

  // "Vitamin C once daily with it": with the medicine before. Said ahead of a name, "uske saath Pan" is only "and".
  for (const b of orders) for (const e of b.body) {
    const text = c.segments.find((x) => x.id === e.segmentId)!.text;
    const words = tokens(text.slice(e.start, e.end)).filter(isWord);
    const at = places(words, "(?:along )?with (?:it|that|this|these)|(?:uske|iske|usi ke|isi ke) (?:saath|sath)|(?:उसके|इसके) साथ|(?:adhu|idhu) kooda")[0];
    if (!at || words[at[0]].start < 0 || !b.line.name.evidence.some((n) => n.segmentId === e.segmentId && n.end <= e.start + words[at[0]].start)) continue;
    const next = words[at[1] + 1];
    if (next && !/[,;.।\n]/.test(text.slice(e.start + words[at[1]].end, e.start + next.start))) continue;
    const span = { segmentId: e.segmentId, start: e.start + words[at[0]].start, end: e.start + words[at[1]].end };
    addSaid(b, text.slice(span.start, span.end), [span]);
  }
  for (const b of orders) {
    const loose = free.get(b) ?? [];
    const phrases: { text: string; at: Evidence; kind: "complete" | "changes" | "other"; site?: boolean }[] = [];
    for (const { segmentId, words } of loose) {
      const text = c.segments.find((s) => s.id === segmentId)!.text;
      const all = tokens(text).filter(isWord);
      const place = (w: Token) => all.findIndex((x) => x.start === w.start);
      // Leftover words that stand together, up to a comma or a word that a field already used.
      const runs: Token[][] = [];
      for (const w of words) {
        const last = runs.at(-1);
        const end = last?.at(-1);
        if (last && end && (!/[,;.।\n]/.test(text.slice(end.end, w.start)) || (last[last.length - 1].n !== undefined && w.n !== undefined && /^\s*,\s*$/.test(text.slice(end.end, w.start)))) && !all.some((x) => x.start >= end.end && x.end <= w.start)) last.push(w);
        else runs.push([w]);
      }
      const organ = ORGANS[(b.form ?? "").replace("~", "")];
      for (const run of runs) {
        const [start, end] = [run[0].start, run[run.length - 1].end];
        const piece = text.slice(start, end);
        const s = sentence(text, start, end);
        const around = plain(text.slice(s.start, s.end));
        const cue = !!find(around, CUE);
        const changed = b.line.status === "changed";
        // A value said earlier was put right by the one on the line. One said later, with no word of correction, is more of the order: "Acitrom 2 somvar se shukravar", "aur 3 shanivar itvar ko".
        const order = (e: { segmentId: string; start: number }) => c.segments.findIndex((x) => x.id === e.segmentId) * 1e6 + e.start;
        const settled = (f: string) => {
          const field = b.line[f as "food"] as Field<unknown>;
          return cue || (!field.evidence.some((e) => e.segmentId === segmentId && e.start >= s.start && e.end <= s.end) && (!!field.question || !field.evidence.length || field.evidence.some((e) => order(e) > order({ segmentId, start }))));
        };
        // Past the end of its quote, "HbA1c, ek mahine baad" is about the next visit.
        const quotedHere = b.body.some((e) => e.segmentId === segmentId && e.start <= start && end <= e.end);
        const clause = plain(`${/[^,;.।?!\n]*$/.exec(text.slice(0, start))![0]}${piece}${/^[^,;.।?!\n]*/.exec(text.slice(end))![0]}`);
        if (!quotedHere && find(clause, NEXT_VISIT) && !find(spaced(run), "until|till|jab tak|tak|before|pehle|if|agar|जब तक|तक|varai|வரை")) continue;
        if (!b.group && adopt(b, piece, { segmentId, start, end }, text)) continue;
        const again = accounted(piece, b, settled);
        // "4." at the start of a line numbers the list.
        const listed = (w: Token) => w.n !== undefined && /(?:^|\n)\s*$/.test(text.slice(0, w.start)) && /^\s*[.)]/.test(text.slice(w.end));
        // "ஒரு நாளைக்கு மூன்று வேளை": three times in one day. On its own the same word is "tomorrow".
        const inOneDay = (w: Token) => (w.n === 1 && !!find(` ${all[place(w) + 1]?.c ?? ""} `, "naalaikku|naaliku|நாளைக்கு")) || (!!find(` ${w.c} `, "naalaikku|naaliku|நாளைக்கு") && all[place(w) - 1]?.n === 1);
        // "Rendu thadavai" is two times, and the two is on the line. "Oru thadavai raathiri" may be one dose in all, so it stays.
        const times = (w: Token) => !!find(` ${w.c} `, "velai|vela|வேளை|thadavai|thadava|தடவை|murai|முறை") && ((all[place(w) - 1]?.n ?? 0) > 1 || !!find(around, "dhinamum|thinamum|dinamum|தினமும்|1 (?:naalaikku|naaliku|நாளைக்கு)"));
        // "Both half an hour before food" is the two times the line already shows.
        const twice = b.line.timing.value?.kind === "daily" ? [b.line.timing.value.morning, b.line.timing.value.noon, b.line.timing.value.evening, b.line.timing.value.night].filter(Boolean).length === 2 : b.line.timing.value?.kind === "times" && b.line.timing.value.perDay === 2;
        const both = (w: Token) => twice && !!find(` ${w.c} `, "both|dono|donon|दोनों|rendum|இரண்டும்") && !find(` ${all[place(w) + 1]?.c ?? ""} `, BODY);
        // "From today" is when every order begins.
        const today = (w: Token) => (!!find(` ${w.c} `, "from|today") && !!find(` ${text.slice(all[Math.max(0, place(w) - 1)].start, all[Math.min(all.length - 1, place(w) + 1)].end).toLowerCase()} `, "from today")) || (!!find(` ${w.c} `, "aaj|ab|आज|अब") && !!find(` ${all[place(w) + 1]?.c ?? ""} `, "se|से"));
        const small = (w: Token) => listed(w) || both(w) || today(w) || inOneDay(w) || times(w) || (!!find(` ${w.c} `, THEN) && (!!b.line.steps?.length || !b.line.name.evidence.some((e) => e.segmentId === segmentId && e.end <= w.start && e.start >= s.start))) || (w.n === 2 && /^(?:do|दो)$/i.test(text.slice(w.start, w.end)) && !find(` ${all[place(w) + 1]?.c ?? ""} `, `${UNIT_WORDS}|days?|din|times?|baar|weeks?|hafte|months?|mahine|subah|raat|shaam|dopahar`));
        // Words filed as the schedule that nobody could read are never small talk, though "day 1" looks like it.
        const riddle = !b.line.timing.value && b.line.timing.question && !b.line.timing.choices?.length ? b.line.timing.evidence.filter((e) => e.segmentId === segmentId) : [];
        const quiet = (w: Token) => !riddle.some((e) => inside(w, e)) && (small(w) || again.has(w.start - start) || !!find(` ${w.c} `, GRAMMAR) || (!!organ && !!find(` ${w.c} `, organ)) || (b.line.food.value === "empty" && !!find(` ${w.c} `, "empty|stomach|pet|khali|khaali|पेट|खाली|வெறும்|வயிற்றில்")) || (OPENING.test(text.slice(s.start, w.end)) && all.find((x) => x.start >= s.start)?.start === w.start));
        // "Ecosprin you continue, don't stop" says the same thing twice.
        const goOn = saysKeepGoing(piece) && b.line.status !== "stopped";
        const left = run.filter((w) => !quiet(w) && !(goOn && find(` ${w.c} `, "don't|dont|do|not|never|stop|band|bandh|mat|nahi|na|बंद|मत|नहीं")));
        if (!left.length || isAll(spaced(run), CHATTER)) continue;
        // "Earlier he was on 16 and 8", when the line says "was 16 and 8 units".
        if (b.line.previously && find(around, `earlier|before|previously|was|were|pehle|pahle|tha|thi|the|chal (?:raha|rahi|rahe)|पहले|था|थी|थे|चल (?:रहा|रही|रहे)|munnadi|${TAKES}`) && left.every((w) => (w.n === undefined ? !!find(` ${w.c} `, `earlier|before|previously|was|were|been|pehle|pahle|tha|thi|the|chal|meri|mera|mere|पहले|था|थी|थे|चल|munnadi|units?|${TAKES}`) : !!find(plain(b.line.previously!), String(w.n))))) continue;
        const loud = (w: Token) => (w.n !== undefined && w.n !== 1) || !!find(` ${w.c} `, `${CHANGES}|${AS_NEEDED}`);
        if ((cue || changed) && left.every((w) => !!find(` ${w.c} `, CORRECTING) && (changed || !find(` ${w.c} `, MOVING)))) continue;
        // "Left" of "left knee" was read as the side, and "3 days" of "3 days max" as the length. They belong to the phrase.
        const bound = isAll(spaced(run), BOUND);
        let [from, to] = [start, end];
        const beside = (t: Token | undefined, gap: string) => !!t && !/[,;.।\n]/.test(gap);
        for (let k = all.findIndex((t) => t.start === start) - 1; k >= 0 && from > s.start; k--) {
          const t = all[k];
          if (!beside(t, text.slice(t.end, from)) || !find(` ${t.c} `, bound ? "\\d+[^ ]*|d|days?|din|weeks?|hafte|months?|mahine|times?|baar|tabs?|tablets?|goli" : `${SIDES}|on|over|between|around|at|in|with|to|each|every|every|not|do`)) break;
          from = t.start;
        }
        if (bound) for (const t of all.filter((x) => x.start >= end && x.end <= s.end)) {
          if (!beside(t, text.slice(to, t.start)) || !(t.n !== undefined || find(` ${t.c} `, "d|days?|din|weeks?|hafte|months?|mahine|times?|baar"))) break;
          to = t.end;
        }
        // "Both half an hour", with "before food" read as food already: the whole gap is one thing.
        const gap = /^(?:(?:both|dono)\s+)?((?:\d+|half|aadha|aadhe|one|two|five|ten|fifteen|twenty|thirty)(?:\s+an)?\s+(?:hours?|hrs?|min(?:ute)?s?)\s+(?:before|after)\s+(?:the\s+|each\s+|every\s+)?(?:food|meals?|breakfast|lunch|dinner|sleep|sleeping|bed|bedtime))(?![\p{L}])/iu.exec(text.slice(from));
        if (gap) [from, to] = [from + gap[0].indexOf(gap[1]), Math.max(to, from + gap[0].length)];
        const shown = text.slice(from, to);
        // Beside "only if needed", a time of day or a gap between doses is a limit. It prints as said.
        const kind = b.line.timing.value?.kind;
        const daytime = !!kind && ["weekly", "alternate", "spaced", "every"].includes(kind) && left.every((w) => !!find(` ${w.c} `, DAYTIME));
        const limits = daytime || isAll(plain(piece), LIMIT) || (kind === "asNeeded" && (parseTiming(piece).value !== null || !!find(plain(piece), LIMIT)));
        // "Face once": the place is what is left, and "once" belongs to the time.
        let lead = run.indexOf(left[0]);
        while (lead > 0 && find(` ${run[lead - 1].c} `, `${PLACE}|a|an|with|into|by|from|one|every|har|हर`)) lead--;
        const core = plain(text.slice(run[lead].start, left[left.length - 1].end));
        const spot = !COMPLETE.some((p) => isAll(spaced(run), p) || isAll(plain(shown), p) || isAll(plain(tidy(shown)), p)) && COMPLETE.some((p) => isAll(core, p));
        const whole = spot || bound || limits || COMPLETE.some((p) => isAll(spaced(run), p) || isAll(plain(shown), p) || isAll(plain(tidy(shown)), p));
        // Inside the words the reader took for the schedule, a word nobody knows may be a time that was misheard.
        const timely = b.line.timing.evidence.some((e) => e.segmentId === segmentId && e.start <= start && end <= e.end);
        const site = !!find(spaced(run), BODY) && !!find(plain(shown), SIDES);
        if (spot) [from, to] = [run[lead].start, left[left.length - 1].end];
        phrases.push({ text: tidy(text.slice(from, to)), at: { segmentId, start: from, end: to }, kind: whole ? "complete" : timely || left.some(loud) || run.some((w) => !!find(` ${w.c} `, ONLY)) ? "changes" : "other", site });
      }
    }
    // The reader keeps words it had no field for. The ones inside its quotes were looked at above, and it knows better than a word list which of them matter.
    for (const words of b.instructions) {
      const at = c.segments.flatMap((x) => locate(x.text, words).map((h) => ({ segmentId: x.id, start: h.start, end: h.end })))[0];
      if (!at) continue;
      const seen = phrases.filter((p) => p.at.segmentId === at.segmentId && inside(p.at, at));
      for (const p of seen) if (p.kind === "other") p.kind = "complete";
      if (seen.length || b.body.some((e) => e.segmentId === at.segmentId && e.start <= at.start && at.end <= e.end)) continue;
      const left = tokens(words).filter(isWord).filter((w) => !find(` ${w.c} `, GRAMMAR));
      // "Going to increase" beside a change that was made.
      if (b.line.status === "changed" && left.every((w) => w.n === undefined && !!find(` ${w.c} `, CORRECTING))) continue;
      const known = c.lines.some((x) => [x.line.asSaid, ...[...FIELD, "condition", "strength", "route"].map((f) => x.line[f as "food"])].some((f) => f?.evidence.some((e) => e.segmentId === at.segmentId && inside(e, at)))) || c.used.some((e) => e.segmentId === at.segmentId && inside(e, at));
      if (left.length && !known) phrases.push({ text: tidy(words), at, kind: left.some((w) => w.n !== undefined || !!find(` ${w.c} `, CHANGES)) ? "changes" : "complete" });
    }
    // Words with no number, time or "no" in them go to the tray, where the doctor can see them.
    for (const p of phrases.filter((x) => x.kind === "other")) beside.push({ id: `t-${p.at.segmentId}-${p.at.start}-words`, text: p.text, reason: `Heard beside ${b.line.name.text || "a medicine"}, not used`, important: false, evidence: [p.at] });
    const shown = phrases.filter((x) => x.kind !== "other");
    if (!shown.length) continue;
    // "Left knee" says the side and the place in one.
    if (shown.some((x) => x.site) && b.line.side.state !== "doctor") b.line.side = blank();
    if (shown.every((p) => p.kind === "complete")) {
      if (!b.line.timing.value && b.line.timing.question && !b.line.timing.choices?.length) b.line.timing = blank();
      addSaid(b, shown.map((p) => p.text).join(", "), shown.map((p) => p.at));
      continue;
    }
    // Something here could change the order, so the whole of it is shown as it was said, and the schedule waits for a yes.
    // Words past the end of the quote are part of the order too.
    for (const p of shown) if (!b.body.some((e) => e.segmentId === p.at.segmentId && e.start <= p.at.start && p.at.end <= e.end)) b.body.push(beyond.get(b) ?? p.at);
    if (b.apart) b.line.asSaid = undefined;
    addSaid(b, wholeOrder(b, c.segments, shown.map((p) => p.at)), [...shown.map((p) => p.at), ...(b.apart ?? [])], true);
    // "Reduce to half after 10 days" gave a guess of half a tablet. Nobody ordered that for today.
    for (const f of ["amount", "duration", "food", "side"] as const) {
      const guess = b.line[f] as Field<unknown>;
      const beside = guess.evidence.some((e) => shown.some((p) => p.at.segmentId === e.segmentId && !/[,;.।\n]/.test(c.segments.find((s) => s.id === e.segmentId)!.text.slice(Math.min(e.end, p.at.end), Math.max(e.start, p.at.start)))));
      if (beside && !b.named?.has(f) && guess.state !== "doctor") (b.line[f] as Field<unknown>) = blank();
    }
    unsettle(b.line);
  }
  // "Two capsules if pain, not more than 4 a day": 4 capsules, or 4 times? One reading is double the other.
  for (const { line } of orders) {
    const [t, a] = [line.timing.value, line.amount.value];
    if (t?.kind !== "asNeeded" || !t.maxPerDay || t.most || line.timing.state !== "ok" || !a || a.value <= 1 || !["tablet", "capsule", "puff", "sachet", "spoon"].includes(a.unit) || t.maxPerDay < a.value) continue;
    if (!line.timing.evidence.some((e) => bareLimit(c.segments.find((x) => x.id === e.segmentId)!.text.slice(e.start, e.end)) === t.maxPerDay)) continue;
    const either: Timing[] = [{ kind: "asNeeded", most: { value: t.maxPerDay, unit: a.unit } }, { kind: "asNeeded", maxPerDay: t.maxPerDay }];
    line.timing = ask(line.timing, `At most ${t.maxPerDay} ${a.unit}s a day, or ${t.maxPerDay} times?`, either.map((x) => ({ label: timingText(x), value: timingWords(x) })));
  }
  for (const b of orders) {
    const lost = strayNumbers(b, beyond.get(b), c);
    if (!lost.length) continue;
    // "Half hour before breakfast" is a finer "before food".
    const gaps = lost.map((e) => { const text = c.segments.find((x) => x.id === e.segmentId)!.text; const m = /^[^\s]+(?:\s+an)?\s*(?:hours?|hrs?|min(?:ute)?s?)\s+(?:before|after)\s+(?:the\s+|each\s+|every\s+)?(?:food|meals?|breakfast|lunch|dinner)/i.exec(text.slice(e.start)) ?? /^[^\s]+\s*(?:ghanta|ghante|min(?:ute)?|घंटा|घंटे|मिनट)\s+(?:pehle|pahle|baad|पहले|बाद)/i.exec(text.slice(e.start)); return m ? { segmentId: e.segmentId, start: e.start, end: e.start + m[0].length, text: m[0] } : null; });
    if (gaps.every(Boolean)) {
      for (const x of gaps) addSaid(b, x!.text, [{ segmentId: x!.segmentId, start: x!.start, end: x!.end }]);
      continue;
    }
    // "Wait ten minutes between the two" says something of its own, and changes nothing about the dose.
    const own = lost.map((e) => { const text = c.segments.find((x) => x.id === e.segmentId)!.text; const s = sentence(text, e.start, e.end); return { segmentId: e.segmentId, start: s.start, end: s.end, text: tidy(text.slice(s.start, s.end).replace(/[.।\s]+$/, "")) }; });
    if (own.every((x) => COMPLETE.some((p) => isAll(plain(x.text), p)))) {
      for (const x of own.filter((y, i) => own.findIndex((z) => z.start === y.start) === i)) addSaid(b, x.text, [{ segmentId: x.segmentId, start: x.start, end: x.end }]);
      continue;
    }
    // Past the end of the quote, the words with the number are the order's too, and the doctor is shown all of them.
    for (const e of lost) if (!b.body.some((q) => q.segmentId === e.segmentId && inside(e, q))) b.body.push(beyond.get(b) ?? e);
    if (b.apart) b.line.asSaid = undefined;
    addSaid(b, wholeOrder(b, c.segments, lost), [...lost, ...(b.apart ?? [])], true);
    unsettle(b.line);
  }
  return beside;
}
/** The schedule stops looking settled, and asks nothing of its own when the doctor's words already do. */
function unsettle(line: Order["line"]) {
  if (line.timing.state === "ok") line.timing = { ...line.timing, state: "check" };
  else if (line.timing.question && !line.timing.choices?.length) line.timing = { ...line.timing, question: undefined, state: line.timing.text ? "check" : "blank" };
}

const LEADS_UP = `(?:(?:then|phir|fir|shift|switch|change|over|to|start|add|give|take|and|aur|also|with|plus|or|along|${FORM_WORDS}|t|c|फिर|और) ?)+`;
/** A word for the next visit. */
export const VISIT = "review|rv|r v|recheck|follow up|fu|come back|come again|see me|aana|aaiye|aao|dikhana|dikhaiye|dikhao|milna|आना|आइए|दिखाना|दिखाइए|vaanga|வாங்க";
const REFUSES = "nahi|nahin|नहीं|hata|instead|illa|இல்ல";
/** Every number a line says, in whatever unit it was said: 14 days are also 2 weeks, and 1000 mg is also 1 g. */
function valuesOn(line: Order["line"]): Set<number> {
  const out = new Set<number>([0, 1]);
  const add = (...ns: (number | undefined)[]) => ns.forEach((n) => n !== undefined && out.add(Math.round(n * 10000) / 10000));
  const length = (d: Order["line"]["duration"]["value"]) => { if (d && "days" in d) for (const n of [d.days, d.from]) if (n) add(n, n / 7, n / 30, n / 365, n / 360); };
  const time = (t: Timing | null) => {
    if (!t) return;
    if (t.kind === "daily") add(t.morning, t.noon, t.evening, t.night, [t.morning, t.noon, t.evening, t.night].filter(Boolean).length);
    else if (t.kind === "times") add(t.perDay);
    else if (t.kind === "every") add(t.hours);
    else if (t.kind === "spaced") add(t.times, t.days, t.days / 7, t.days / 30);
    else if (t.kind === "asNeeded") add(t.maxPerDay, t.most?.value, t.most?.spoons);
  };
  const dose = (a: Order["line"]["amount"]["value"]) => add(a?.value, a?.spoons);
  time(line.timing.value); length(line.duration.value); dose(line.amount.value);
  // "3 times a day or twice a day?" already asks about the two.
  for (const x of line.timing.choices ?? []) time(parseTiming(x.label).value);
  for (const s of line.steps ?? []) { time(s.timing); length(s.duration); dose(s.amount); }
  const texts = [line.name.text, line.strength.text, line.amount.text, line.timing.text, line.duration.text, line.condition.text, line.previously ?? "", line.asSaid?.text ?? "", ...(line.steps ?? []).map((s) => s.text), ...[line.name, line.strength, line.amount, line.timing, line.duration, line.food].map((f) => f.question ?? ""), ...line.marks.map((m) => m.message)];
  for (const x of texts) for (const m of plain(x).match(NUMBERS) ?? []) add(Number(m), Number(m) / 1000, Number(m) * 1000);
  return out;
}

/**
 * Every number in an order's words belongs somewhere on its line. Returns the ones that are nowhere.
 * It doesn't trust what a field says it read: "morning, 750 night" was once read as twice 500, with the 750 counted as used.
 */
function strayNumbers(b: Order, beyond: Evidence | undefined, c: { lines: Order[]; segments: Segment[]; used: Evidence[]; restated: Evidence[]; list: MedicineList }): Evidence[] {
  const { line } = b;
  if (line.asSaid?.state === "check" || line.asSaid?.state === "doctor") return [];
  const twins = c.lines.filter((x) => key(x.line.name.text) === key(line.name.text));
  const shown = new Set(twins.flatMap((x) => [...valuesOn(x.line)]));
  const order = (e: { segmentId: string; start: number }) => c.segments.findIndex((x) => x.id === e.segmentId) * 1e6 + e.start;
  const mine = (n: { b: Order | null }) => !!n.b && twins.includes(n.b);
  return [...b.body, ...(beyond ? [beyond] : [])].flatMap((e) => {
    const text = c.segments.find((s) => s.id === e.segmentId)!.text;
    const all = tokens(text);
    const known = c.lines.flatMap((x) => x.line.name.evidence.filter((n) => n.segmentId === e.segmentId).map((n) => ({ b: x as Order | null, start: n.start, end: n.end })));
    const names = [...known, ...mentionsIn(text, c.list).filter((m) => m.sure && !known.some((n) => inside(m, n))).map((m) => ({ b: (c.lines.find((x) => key(x.line.name.value ?? x.line.name.text) === key(m.name)) ?? null) as Order | null, start: m.start, end: m.end }))].sort((x, y) => x.start - y.start);
    return all.flatMap((t, i) => {
      if (t.n === undefined || t.start < e.start || t.end > e.end || shown.has(t.n)) return [];
      const at = { segmentId: e.segmentId, start: t.start, end: t.end };
      if (c.used.some((u) => !c.restated.includes(u) && u.segmentId === at.segmentId && inside(at, u))) return [];
      if (twins.some((x) => [...x.line.strength.evidence, ...x.line.name.evidence, ...(x.line.asSaid?.evidence ?? []), ...x.line.condition.evidence, ...[x.line.amount, x.line.timing, x.line.duration, x.line.food].flatMap((f) => (f.state === "doctor" ? f.evidence : []))].some((u) => u.segmentId === at.segmentId && inside(at, u)))) return [];
      const [prev, next] = [all[i - 1]?.c ?? "", all[i + 1]?.c ?? ""];
      // "5/7" is five days, "2." numbers a list, and "kar do" is not two.
      if ((prev === "/" && [7, 12, 52].includes(t.n)) || (/^[.)]$/.test(next) && !text.slice(0, t.start).split("\n").at(-1)!.trim()) || (t.n === 2 && /^(?:do|दो)$/i.test(text.slice(t.start, t.end)) && !find(` ${next} `, `${UNIT_WORDS}|days?|din|times?|baar|weeks?|hafte|months?|mahine|subah|raat|shaam|dopahar|le|lena|lo`))) return [];
      // "500 nahi, 1000" and "not 500": the value that was taken back.
      const s = sentence(text, t.start, t.end);
      // "40 se 80 kar do" leaves the 40 behind. "Teen se zyada nahi" is a limit, and stays.
      if (find(` ${prev} `, "not|nahi|nahin|नहीं|instead|from") || (find(` ${next} `, "se|से") && all[i + 2]?.n !== undefined) || find(` ${next} `, REFUSES) || (find(` ${next} `, `${UNIT_WORDS}|days?|din|weeks?|hafte|months?|mahine|times?|baar|mg|mcg|दिन|हफ्ते|महीने|बार`) && find(` ${all[i + 2]?.c ?? ""} `, REFUSES))) return [];
      // Past the end of the quote, "review in ten days" is about the next visit.
      const clause = plain(`${/[^,;.।?!\n]*$/.exec(text.slice(0, t.start))![0]}${/^[^,;.।?!\n]*/.exec(text.slice(t.start))![0]}`);
      if (!b.body.some((q) => q.segmentId === at.segmentId && inside(at, q)) && find(clause, NEXT_VISIT) && !find(clause, "until|till|jab tak|tak|if|agar|जब तक|तक|varai|வரை")) return [];
      // Whose number is it? The medicine named last before it, and with none in the sentence, the only one that quotes it.
      const near = names.filter((n) => n.start >= s.start && n.start < s.end);
      const before = near.filter((n) => n.end <= t.start).at(-1);
      if (before ? !mine(before) && !(before.b && before.start === near.find(mine)?.start) : near.length ? !mine(near[0]) : c.lines.some((x) => !twins.includes(x) && x.body.some((q) => q.segmentId === at.segmentId && inside(at, q))) && !names.filter((n) => n.end <= t.start).slice(-1).some(mine)) return [];
      // A later value of the same kind took its place: "teen din", "nahi, paanch din kar do", or an old dose on a line that changed.
      const kind = numbersIn(text.slice(t.start, s.end))[0]?.kind;
      const field = kind === "days" ? line.duration : kind === "times" ? line.timing : kind === "amount" ? line.amount : line.strength;
      // "Review in ten days", inside the quote as well.
      if (kind === "days" && find(clause, VISIT)) return [];
      // "Montair das din", "nahi, rehne do", "achha rakh lete hain, Montair saat din": the last telling stands.
      const between = (x: Evidence) => c.segments.slice(c.segments.findIndex((y) => y.id === at.segmentId), c.segments.findIndex((y) => y.id === x.segmentId) + 1).map((y) => y.text.slice(y.id === at.segmentId ? t.end : 0, y.id === x.segmentId ? x.start : undefined)).join(" , ");
      if (field.evidence.some((x) => order(x) > order(at) && !!find(plain(between(x)), "sorry|galat|galti|actually|i mean|instead|rehne do|rakh lete|kar do|kar dete|badal|make it|change|hata ke|leave it|सॉरी|रहने दो|कर दो|कर देते"))) return [];
      // "Teen mahine ki likh do" is what the patient asks for, and the doctor answers it.
      if (kind === "days" && find(clause, "likh (?:do|dijiye|dijiyega|den)|de (?:do|dijiye)|chahiye|please|लिख (?:दो|दीजिए)|दे (?:दो|दीजिए)|चाहिए") && field.evidence.some((x) => order(x) > order(at))) return [];
      // Without a word of correction, two strengths are two strengths: "Acitrom 2 somvar se shukravar", "aur 3 shanivar itvar ko".
      const cueNear = (x: Evidence) => { const said = c.segments.find((y) => y.id === x.segmentId)!.text; const z = sentence(said, x.start, x.end); return !!find(plain(said.slice(z.start, z.end)), `${CUE}|ab|now|अब|इसको|isko|usko`); };
      if (field.evidence.some((x) => order(x) > order(at) && (line.status === "changed" || (x.segmentId !== at.segmentId || x.start >= s.end ? cueNear(x) : !!find(plain(text.slice(t.end, x.end)), CUE))))) return [];
      return [at];
    });
  });
}

/**
 * SPEC rule 8, kept for good: whatever the reader set aside for an order, and every later step, is on its line or in the tray.
 * Returns the ones that are nowhere, as the last look. `page` is every other word on the page.
 */
export function nowhere(b: Order, kept: { text: string; at: Evidence | null }[], page: string): TrayItem[] {
  const { line } = b;
  const steps = line.steps ?? [];
  const shown = plain([line.name.text, line.strength.text, line.amount.text, line.timing.text, line.food.text, line.duration.text, line.condition.text, line.route.text, line.side.text, line.form.text, line.asSaid?.text ?? "", line.previously ?? "", ...steps.map((s) => s.text), page].join(" ; "));
  return kept.flatMap(({ text, at }) => {
    const known = accounted(text, b, () => false);
    // A step on the line covers its own amount, time and length.
    const step = steps.some((s) => s.evidence.some((e) => at && e.segmentId === at.segmentId && inside(e, at)));
    const loose = step ? unread(text, b).map((t) => t.start) : null;
    const time = line.timing.value;
    const left = tokens(text).filter(isWord).filter((w) => {
      if (find(shown, w.n !== undefined ? String(w.n).replace(".", "\\.") : w.c.replace(/[^\p{L}\p{M}\p{N}]/gu, "."))) return false;
      if (find(` ${w.c} `, `${GRAMMAR}|${THEN}`)) return false;
      // "Once daily in the morning" and a plain "once a day" are not the same thing to the patient.
      if (time?.kind === "times" && !step && find(` ${w.c} `, DAYTIME)) return true;
      return loose ? loose.includes(w.start) : !known.has(w.start);
    });
    // "Nahi nahi", "going to increase": the correction itself, with its value already on the line.
    if (!left.length || left.every((w) => w.n === undefined && !!find(` ${w.c} `, `${CORRECTING}|${CUE}|${MOVING}`) && !find(` ${w.c} `, "from|ab|only"))) return [];
    const where = at ?? line.name.evidence[0];
    // "Don't stop", kept aside for a medicine that goes on, says nothing new.
    const goOn = line.status !== "stopped" && saysKeepGoing(text) && plain(text).trim().split(" ").length <= 4;
    return [{ id: `t-${where?.segmentId ?? line.id}-${where?.start ?? 0}-kept`, text: text.trim(), reason: `Heard beside ${line.name.text || "a medicine"}, not used`, important: isOrder(line) && !goOn && left.some((w) => (w.n !== undefined && w.n !== 1) || !!find(` ${w.c} `, CHANGES)), evidence: at ? [at] : [] }];
  });
}

/** True when the pattern covers all of the words, and not only some. */
export const isAll = (words: string, pattern: string) => !!find(words, `(?<=^ )(?:${pattern})(?= $)`);
const tidy = (words: string) => {
  const s = words.replace(/^(?:(?:but|lekin|and|aur|also|bhi|ji|sir|please|ml|mg|mcg|tabs?|tablets?|units?|drops?|puffs?|और|भी)\s+)+/i, "").replace(/[\s,]+(?:then|and|aur|phir|और|फिर)$/i, "").trim();
  // "Mat lena" needs its verb.
  return /(?:mat|nahi|nahin|na|मत|नहीं)\s+\S+$/i.test(s) ? s : s.replace(/\s+(?:and|aur|ji|sir|please|hai|hain|take|lena|leni|lo|lijiye|karo|karna|dena|once|daily|roz|और|है|हैं|लेना|लेनी|लो)$/i, "").trim();
};

/** The quotes that hold the order and the words in doubt, without the name. Talk quoted from elsewhere in the visit stays out. */
function wholeOrder(b: Order, segments: Segment[], doubt: Evidence[]): string {
  const { line } = b;
  const at = [...doubt, ...[line.timing, line.amount, line.duration, line.strength].flatMap((f) => f.evidence)];
  const order = (e: Evidence) => segments.findIndex((s) => s.id === e.segmentId);
  const near = (x: Evidence, e: Evidence) => {
    if (x.segmentId !== e.segmentId) return false;
    const text = segments[order(e)].text;
    // "Increase Lantus by 2 units": the words before the name belong to the same sentence.
    return inside(x, e) || sentence(text, x.start, x.end).index === sentence(text, e.start, e.end).index;
  };
  const parts = [...b.body.filter((e) => at.some((x) => near(x, e))), ...(b.apart ?? [])].sort((x, y) => order(x) - order(y) || x.start - y.start);
  const texts = parts.map((e) => ({ text: segments[order(e)].text.slice(e.start, e.end).trim(), stop: /[.।?!]\s*$/.test(segments[order(e)].text.slice(e.start, e.end + 1)) }));
  return texts
    .filter((x) => tokens(x.text).some((t) => isWord(t) && !find(` ${t.c} `, `${FORM_WORDS}|t|c`)))
    .map((x) => (x.stop ? `${x.text.replace(/[.।?!]+$/, "")}.` : x.text))
    .join(" ")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.])/g, "$1")
    .replace(/^[\s,;:.\-–]+|[\s,;:\-–.]+$/g, "");
}
