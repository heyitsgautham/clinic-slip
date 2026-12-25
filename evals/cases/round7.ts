// Written after round six was read and fixed, to see how the fixes do on sentences nobody had seen.
// The same four ways of writing, as looser talk: names dropped, two spellings of one name, the second person arriving late.
// More than half are near misses again.
import type { Case } from "../case";

const two = (id: string, c: Omit<Case, "id" | "kind" | "from">): Case => ({ id: `r7-${id}`, kind: "two-in-script", from: "round 7", ...c });
const one = (id: string, c: Omit<Case, "id" | "kind" | "from">): Case => ({ id: `r7-${id}`, kind: "one-in-script", from: "round 7", ...c });

export const round7: Case[] = [
  // ---------- Two people ----------
  two("deva-second-comes-late", {
    text: ["बताइए निशा जी, क्या हुआ?", "डॉक्टर दो दिन से गला खराब है", "एज़िथ्राल 500 रोज़ एक, तीन दिन", "डॉक्टर मेरी सास को भी देख लीजिए, उनके घुटने में दर्द है", "उनको ज़ीरोडॉल पी सुबह शाम, पांच दिन"],
    orders: [{ name: "एज़िथ्राल|Azithral", act: "start", s: "500 = 500 mg", d: "तीन दिन = 3" }],
    notOrders: ["ज़ीरोडॉल पी"],
  }),
  two("deva-aunt-and-niece", {
    text: ["पूजा को खांसी है और ईशा को खुजली", "पूजा सात साल की है, बीस किलो, ईशा दस की, अट्ठाईस किलो", "पूजा के लिए एस्कोरिल 5 एमएल दिन में तीन बार, पांच दिन", "और ईशा के लिए एटारैक्स 10 रात को एक, सात दिन"],
    orders: [{ name: "एस्कोरिल|Ascoril", act: "start", a: "5 एमएल = 5 ml", t: "दिन में तीन बार = x3", d: "पांच दिन = 5" }],
    notOrders: ["एटारैक्स"],
    newPatient: "ईशा",
  }),
  two("tamil-mother-and-child", {
    text: ["குழந்தை அனுவுக்கு இருமல், அஞ்சு வயசு, பதினெட்டு கிலோ", "அனுவுக்கு அஸ்கோரில் 5 எம்எல் மூணு வேளை, அஞ்சு நாள்", "எனக்கும் தலைவலி டாக்டர்", "உங்களுக்கு டோலோ 650 ரெண்டு வேளை, ரெண்டு நாள்"],
    orders: [{ name: "அஸ்கோரில்|Ascoril", act: "start", a: "5 எம்எல் = 5 ml", t: "மூணு வேளை = x3", d: "அஞ்சு நாள் = 5" }],
    notOrders: ["டோலோ"],
  }),
  two("tamil-two-brothers", {
    text: ["விஜய்க்கும் அஜய்க்கும் வயித்துல பூச்சி டாக்டர்", "விஜய்க்கு பதினோரு வயசு, முப்பது கிலோ. அஜய்க்கு எட்டு வயசு, இருபத்தி நாலு கிலோ", "விஜய்க்கு ஜென்டெல் 400 இன்னைக்கு ராத்திரி ஒரு தடவை", "அஜய்க்கு பேண்டி 400 நாளைக்கு ராத்திரி ஒரு தடவை"],
    orders: [{ name: "ஜென்டெல்|Zentel", act: "start", s: "400 = 400 mg" }],
    notOrders: ["பேண்டி"],
    newPatient: "அஜய்க்கு",
  }),
  two("roman-husband-joins", {
    text: ["haan geeta, sugar ki report theek hai, glycomet 500 subah shaam chalu rakho, ek mahina", "doctor inko bhi zara dekh lo, raat bhar khaanste hain", "ramesh ji ko ascoril 10 ml teen baar, paanch din"],
    orders: [{ name: "glycomet", act: "start|continue", s: "500 = 500 mg", t: "subah shaam = 1-0-1", d: "ek mahina = 30" }],
    notOrders: ["ascoril"],
    newPatient: "ramesh",
    corrected: "He is named and has the last order, so offering to split the visit there is right. The case had left that out.",
  }),
  two("roman-twins", {
    text: ["judwa hain doctor, luv aur kush, dono teen saal ke, terah terah kilo", "luv ko bukhar hai, kush ko dast", "luv ko calpol 250 syrup 4 ml teen baar, teen din", "kush ko zinconia 5 ml roz, chaudah din"],
    orders: [{ name: "calpol", act: "start", s: "250", a: "4 ml", t: "teen baar = x3", d: "teen din = 3" }],
    notOrders: ["zinconia"],
    newPatient: "kush",
  }),
  two("lower-note-two-sexes", {
    text: "gurpreet 50 male sugar glycomet 500 twice daily one month. manjeet 46 female thyroid thyronorm 50 empty stomach daily two months.",
    orders: [{ name: "glycomet", act: "start", s: "500 = 500 mg", t: "twice daily = x2", d: "one month = 30" }],
    notOrders: ["thyronorm"],
    newPatient: "manjeet",
    age: 50,
  }),
  two("lower-roommates", {
    text: "my roommate farah and i both got food poisoning. you take emeset 4 if you vomit. farah should take sporlac ds twice a day for three days.",
    orders: [{ name: "emeset", act: "start", s: "4 = 4 mg" }],
    notOrders: ["sporlac ds"],
  }),
  two("deva-one-tablet-each", {
    text: ["मियाँ बीवी दोनों को ज़ुकाम है", "मोहन जी आप सेट्रीज़िन 10 रात को लीजिए, पांच दिन", "और बहन जी आप मॉन्टेयर एलसी रात को लीजिए, दस दिन"],
    orders: [{ name: "सेट्रीज़िन|Cetirizine", act: "start", s: "10 = 10 mg", t: "रात को = 0-0-1", d: "पांच दिन = 5" }],
    notOrders: ["मॉन्टेयर एलसी"],
  }),
  two("roman-younger-sister-too", {
    text: ["isko daane nikle hain, barah saal, paintees kilo", "candid cream subah shaam lagao, do hafte", "choti behen ko bhi hai doctor", "usko bhi candid hi lagana, aur usko atarax syrup 5 ml raat ko, paanch din"],
    orders: [{ name: "candid", act: "start", t: "subah shaam = 1-0-1", d: "do hafte = 14" }],
    notOrders: ["atarax"],
  }),

  // ---------- One person ----------
  one("deva-daughter-in-law-talks", {
    text: ["नमस्ते डॉक्टर, मैं कमला जी की बहू हूँ, आशा", "कमला जी को सांस फूलती है, अड़सठ साल की हैं", "आशा, इनका बीपी कब देखा था?", "परसों, एक सौ चालीस था", "टेल्मा 40 सुबह एक, एक महीना। आशा, आप रोज़ बीपी लिखना"],
    orders: [{ name: "टेल्मा|Telma", act: "start", s: "40 = 40 mg", t: "सुबह एक = 1-0-0", d: "एक महीना = 30" }],
    age: 68,
  }),
  one("deva-school-friends", {
    text: ["आयुष को तेज़ बुखार है, सात साल का, बाईस किलो", "स्कूल में उसके दोस्त समीर को भी डेंगू हुआ था", "कैलपोल 250 सिरप 6 एमएल दिन में तीन बार, तीन दिन", "आयुष को पानी खूब पिलाइए, समीर वाली दवा मत देना"],
    orders: [{ name: "कैलपोल|Calpol", act: "start", s: "250", a: "6 एमएल = 6 ml", t: "दिन में तीन बार = x3", d: "तीन दिन = 3" }],
    weight: 22,
  }),
  one("tamil-son-translates", {
    text: ["அப்பாவுக்கு மூச்சு வாங்குது டாக்டர், எழுபது வயசு. நான் அவர் பையன் சரவணன்", "சரவணன், அப்பா சிகரெட் பிடிப்பாரா?", "முன்னாடி டாக்டர், இப்போ இல்ல", "அப்பாவுக்கு டெரிஃபிலின் ராத்திரி ஒண்ணு, பத்து நாள்"],
    orders: [{ name: "டெரிஃபிலின்|Deriphyllin", act: "start", t: "ராத்திரி ஒண்ணு = 0-0-1", d: "பத்து நாள் = 10" }],
    age: 70,
  }),
  one("tamil-for-this-and-that", {
    text: ["எனக்கு தூக்கம் வரல, வயிறும் எரியுது", "தூக்கத்துக்கு அல்ப்ராக்ஸ் 0.25 ராத்திரி ஒண்ணு, பத்து நாள்", "வயிறு எரிச்சலுக்கு பான் 40 காலையில் ஒண்ணு, பத்து நாள்"],
    orders: [
      { name: "அல்ப்ராக்ஸ்|Alprax", act: "start", s: "0.25 = 0.25 mg", d: "பத்து நாள் = 10" },
      { name: "பான்|Pan", act: "start", s: "40 = 40 mg", d: "பத்து நாள் = 10" },
    ],
  }),
  one("roman-both-parents-there", {
    text: ["bachchi ko rash hai, naam zoya, paanch saal, satrah kilo", "main uski ammi hoon aur ye uske abbu", "aap dono mein se kisi ko allergy hai?", "mujhe dhool se hoti hai", "zoya ko cetzine syrup 5 ml raat ko, saat din. aap dono dhyan rakhna, naye sabun mat lagana"],
    orders: [{ name: "cetzine", act: "start", a: "5 ml", t: "raat ko = 0-0-1", d: "saat din = 7" }],
    age: 5,
  }),
  one("roman-old-slip", {
    text: ["doctor saab ye purani parchi meri bhabhi kavita ki hai, unko eltroxin 50 di thi", "mujhe thakan rehti hai, tees saal ki hoon", "aap livogen raat ko lo, ek mahina. tsh test karwa lo"],
    orders: [{ name: "livogen", act: "start", t: "raat ko = 0-0-1", d: "ek mahina = 30" }],
    notOrders: ["eltroxin"],
    age: 30,
  }),
  one("lower-operations-and-years", {
    text: "leela sixty six years hypertension twelve years bypass surgery four years back cataract right eye last year. telma 40 once daily ecosprin 75 at night both for three months.",
    orders: [
      { name: "telma", act: "start|continue", s: "40 = 40 mg", t: "once daily = 1-0-0", d: "three months = 90" },
      { name: "ecosprin", act: "start|continue", s: "75 = 75 mg", t: "at night = 0-0-1", d: "three months = 90" },
    ],
    age: 66,
  }),
  one("lower-nurse-in-the-room", {
    text: "hello mr thomas what happened. i fell and cut my hand. mary please clean the wound and give him a tt injection. thomas you take augmentin 625 twice a day for five days. mary will show you how to change the dressing.",
    orders: [{ name: "augmentin", act: "start", s: "625 = 625 mg", t: "twice a day = x2", d: "five days = 5" }, { name: "tt|tetanus", act: "start" }],
    corrected: "The tetanus injection is given to this patient, so it belongs on the page. The case had left it out.",
  }),
  one("deva-grandfather-both-times", {
    text: ["दादाजी को शुगर है, चौहत्तर साल के हैं", "दादाजी, आप ग्लाइकोमेट 500 सुबह शाम खाने के बाद लीजिए, एक महीना", "और आप मीठा कम कीजिए। बेटा, दादाजी को रोज़ टहलाने ले जाना"],
    orders: [{ name: "ग्लाइकोमेट|Glycomet", act: "start", s: "500 = 500 mg", t: "सुबह शाम = 1-0-1", d: "एक महीना = 30" }],
    age: 74,
  }),
  one("roman-two-spellings", {
    text: ["patient ka naam suneel hai, chalis saal", "sunil ko kab se dard hai?", "chaar din se kamar mein", "sunil ji myospaz subah shaam, paanch din. sunil garam sek lena"],
    orders: [{ name: "myospaz", act: "start", t: "subah shaam = 1-0-1", d: "paanch din = 5" }],
    age: 40,
  }),
  one("tamil-aunt-same-illness", {
    text: ["சங்கீதாவுக்கு முட்டி வலி, அம்பது வயசு", "அவங்க அக்கா மாலதிக்கும் இதே வலி இருந்தது, ஆபரேஷன் பண்ணாங்க", "ஜீரோடால் பி காலையில் ராத்திரி சாப்பிட்ட பிறகு, அஞ்சு நாள்", "மாலதி எடுத்த ஊசி இப்போ வேண்டாம்"],
    orders: [{ name: "ஜீரோடால் பி|Zerodol P", act: "start", t: "காலையில் ராத்திரி = 1-0-1", d: "அஞ்சு நாள் = 5" }],
  }),
  one("lower-coach-and-player", {
    text: "coach is here with me. my ankle is swollen since the match on sunday i am nineteen. coach you make sure he rests. zerodol p twice a day after food for five days and ice pack.",
    orders: [{ name: "zerodol p", act: "start", t: "twice a day = x2", f: "after food = after", d: "five days = 5" }],
    age: 19,
  }),
];
