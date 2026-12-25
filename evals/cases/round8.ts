// The last fresh set about two people, written after round seven was read and fixed, and run once.
import type { Case } from "../case";

const two = (id: string, c: Omit<Case, "id" | "kind" | "from">): Case => ({ id: `r8-${id}`, kind: "two-in-script", from: "round 8", ...c });
const one = (id: string, c: Omit<Case, "id" | "kind" | "from">): Case => ({ id: `r8-${id}`, kind: "one-in-script", from: "round 8", ...c });

export const round8: Case[] = [
  // ---------- Two people ----------
  two("deva-mother-and-newborn-brother", {
    text: ["तनु और मनु दोनों को दस्त लगे हैं डॉक्टर साहब", "तनु पाँच साल की, सत्रह किलो, मनु तीन साल का, तेरह किलो", "तनु को ज़िंकोनिया 5 एमएल रोज़, चौदह दिन", "मनु को स्पोरलैक सुबह शाम, पाँच दिन"],
    orders: [{ name: "ज़िंकोनिया|Zinconia", act: "start", a: "5 एमएल = 5 ml", d: "चौदह दिन = 14" }],
    notOrders: ["स्पोरलैक"],
    newPatient: "मनु",
  }),
  two("deva-wife-asks-for-husband", {
    text: ["मुझे गर्दन में दर्द है चार दिन से", "ज़ीरोडॉल एसपी सुबह शाम खाने के बाद, पाँच दिन", "डॉक्टर, इनको भी रात को नींद नहीं आती", "इनको मेलाटोनिन रात को एक दीजिए, दस दिन"],
    orders: [{ name: "ज़ीरोडॉल एसपी|Zerodol SP", act: "start", t: "सुबह शाम = 1-0-1", f: "खाने के बाद = after", d: "पाँच दिन = 5" }],
    notOrders: ["मेलाटोनिन"],
  }),
  two("tamil-daughter-then-mother", {
    text: ["என் பொண்ணு தீபாவுக்கு அரிப்பு, பன்னெண்டு வயசு, முப்பத்தி நாலு கிலோ", "தீபாவுக்கு செட்ரிசின் 10 ராத்திரி ஒண்ணு, ஏழு நாள்", "எனக்கும் அதே அரிப்பு இருக்கு டாக்டர்", "நீங்க கேண்டிட் க்ரீம் காலையில் ராத்திரி போடுங்க, ரெண்டு வாரம்"],
    orders: [{ name: "செட்ரிசின்|Cetirizine", act: "start", s: "10 = 10 mg", t: "ராத்திரி ஒண்ணு = 0-0-1", d: "ஏழு நாள் = 7" }],
    notOrders: ["கேண்டிட்"],
  }),
  two("tamil-grandparents", {
    text: ["தாத்தாவுக்கு பிபி, பாட்டிக்கு சுகர் டாக்டர்", "தாத்தாவுக்கு டெல்மா 40 காலையில் ஒண்ணு, ஒரு மாசம்", "பாட்டிக்கு க்ளைகோமெட் 500 காலையில் ராத்திரி, ஒரு மாசம்"],
    orders: [{ name: "டெல்மா|Telma", act: "start", s: "40 = 40 mg", t: "காலையில் ஒண்ணு = 1-0-0", d: "ஒரு மாசம் = 30" }],
    notOrders: ["க்ளைகோமெட்"],
  }),
  two("roman-flatmates", {
    text: ["nikhil aur varun dono ko food poisoning hui hai", "nikhil ko emeset 4 ek abhi", "varun ko sirf ulti nahi, dast hain, varun ko sporlac ds do baar, teen din"],
    orders: [{ name: "emeset", act: "start", s: "4 = 4 mg" }],
    notOrders: ["sporlac ds"],
    newPatient: "varun",
  }),
  two("roman-mother-baby-feeding", {
    text: ["bachchi do mahine ki hai, paanch kilo, uski naak band hai", "nasivion saline do boond naak mein teen baar", "mummy ko calcium bhi chahiye, mummy aap shelcal 500 roz ek lena, teen mahine"],
    orders: [{ name: "nasivion", act: "start", t: "teen baar = x3" }],
    notOrders: ["shelcal"],
    corrected: "It wanted the page to stop, and nothing in these words needs that.",
  }),
  two("roman-sasur-bahu", {
    text: ["sasur ji ko saans ki dikkat hai, unhattar saal, aur bahu ko bhi zukam hai", "sasur ji ko deriphyllin raat ko, das din", "bahu ko sinarest subah shaam, teen din"],
    orders: [{ name: "deriphyllin", act: "start", t: "raat ko = 0-0-1", d: "das din = 10" }],
    notOrders: ["sinarest"],
  }),
  two("lower-sister-tags-along", {
    text: "mira has a sore throat she is nine and thirty kilos. azithral 200 syrup 7.5 ml once daily for three days. while you are here can you look at her sister too. sure. ria has worms so give ria zentel syrup 10 ml tonight.",
    orders: [{ name: "azithral", act: "start", s: "200", a: "7.5 ml", d: "three days = 3" }],
    notOrders: ["zentel"],
    newPatient: "ria",
  }),
  two("lower-ward-round", {
    text: "bed four ganesh fifty five male pneumonia augmentin 625 thrice daily seven days. bed five salma thirty eight female dengue dolo 650 thrice daily three days.",
    orders: [{ name: "augmentin", act: "start", s: "625 = 625 mg", t: "thrice daily = x3", d: "seven days = 7" }],
    notOrders: ["dolo"],
    newPatient: "salma",
    age: 55,
  }),
  two("deva-husband-spoken-to-second", {
    text: ["बताइए भाभी जी", "मुझे कमज़ोरी रहती है", "आप लिवोजेन रात को लीजिए, दो महीने", "भाई साहब, आपका बीपी भी बढ़ा है, आप टेल्मा 40 सुबह लीजिए, एक महीना"],
    orders: [{ name: "लिवोजेन|Livogen", act: "start", t: "रात को = 0-0-1", d: "दो महीने = 60" }],
    notOrders: ["टेल्मा"],
  }),

  // ---------- One person ----------
  one("deva-interpreter-friend", {
    text: ["ये मेरे दोस्त हैं डॉक्टर, इनको हिंदी नहीं आती, मैं बताता हूँ", "इनके दाँत में दर्द है, तीस साल के हैं", "इनको ज़ीरोडॉल पी सुबह शाम दीजिए, तीन दिन", "और आप इनको डेंटिस्ट के पास ले जाइए"],
    orders: [{ name: "ज़ीरोडॉल पी|Zerodol P", act: "start", t: "सुबह शाम = 1-0-1", d: "तीन दिन = 3" }],
    age: 30,
  }),
  one("deva-names-of-days-and-parts", {
    text: ["कंधे और कोहनी में दर्द है, बावन साल", "कंधे को सेंक दीजिए। दर्द को कम करने के लिए अल्ट्रासेट सुबह शाम, पाँच दिन", "सोमवार को विटामिन डी 60000, आठ हफ्ते"],
    orders: [{ name: "अल्ट्रासेट|Ultracet", act: "start", t: "सुबह शाम = 1-0-1", d: "पाँच दिन = 5" }, { name: "विटामिन डी|vitamin d", act: "start", s: "60000", d: "आठ हफ्ते = 56" }],
    age: 52,
  }),
  one("tamil-wife-reminds", {
    text: ["இவருக்கு பிபி மாத்திரை மறந்து போகுது டாக்டர், நான் அவர் மனைவி மல்லிகா", "மல்லிகா, நீங்க தினமும் ஞாபகப்படுத்துங்க", "இவருக்கு டெல்மா 40 காலையில் ஒண்ணு, மூணு மாசம்", "மல்லிகா, உப்பு கம்மியா போடுங்க சமையல்ல"],
    orders: [{ name: "டெல்மா|Telma", act: "start|continue", s: "40 = 40 mg", t: "காலையில் ஒண்ணு = 1-0-0", d: "மூணு மாசம் = 90" }],
  }),
  one("tamil-cousin-took-it", {
    text: ["எனக்கு சைனஸ், என் கசின் ரகுவுக்கும் இதே பிரச்சனை", "ரகுவுக்கு ஆகுமென்டின் குடுத்தாங்களாம்", "உங்களுக்கு வேண்டாம், நீங்க மான்டெக் எல்சி ராத்திரி சாப்பிடுங்க, பத்து நாள்"],
    orders: [{ name: "மான்டெக் எல்சி|Montek LC", act: "start", t: "ராத்திரி = 0-0-1", d: "பத்து நாள் = 10" }],
    notOrders: ["ஆகுமென்டின்"],
  }),
  one("roman-teacher-brought-him", {
    text: ["main iska class teacher hoon, shalini, school se seedha laayi hoon", "farhan ko chakkar aaya assembly mein, tera saal ka hai, chalis kilo", "shalini ji, isne nashta kiya tha?", "nahi doctor", "farhan ko abhi ors do, aur zincovit roz ek, ek mahina"],
    orders: [{ name: "ors", act: "start" }, { name: "zincovit", act: "start", d: "ek mahina = 30" }],
  }),
  one("roman-same-as-mother", {
    text: ["meri mummy ko migraine tha, mujhe bhi wahi lagta hai", "chaubis saal, aadhe sar mein dard", "naproxen 250 dard ho to ek, aur flunarizine 5 raat ko, ek mahina"],
    orders: [{ name: "naproxen", act: "start", s: "250 = 250 mg" }, { name: "flunarizine", act: "start", s: "5 = 5 mg", t: "raat ko = 0-0-1", d: "ek mahina = 30" }],
    age: 24,
  }),
  one("lower-operation-note", {
    text: "post op day two kamini forty one hernia repair wound dry. augmentin 625 twice daily five days. paracip 650 if pain. husband counselled about dressing. remove stitches after ten days.",
    orders: [{ name: "augmentin", act: "start|continue", s: "625 = 625 mg", t: "twice daily = x2", d: "five days = 5" }, { name: "paracip", act: "start|continue", s: "650 = 650 mg", c: "pain" }],
    age: 41,
  }),
  one("lower-child-minder", {
    text: "hi i am the nanny rosy. baby aarohi has a cold she is two and eleven kilos. rosy any fever. no doctor. nasivion saline two drops three times a day for five days. rosy please keep her head up when she sleeps.",
    orders: [{ name: "nasivion", act: "start", t: "three times a day = x3", d: "five days = 5" }],
    weight: 11,
    stops: true,
    corrected: "The drops come in more than one strength and nobody said which, so the page is right to stop.",
  }),
  one("deva-father-and-his-own-past", {
    text: ["बेटे को साँस फूलती है खेलते समय, ग्यारह साल का है, तीस किलो", "मुझे भी बचपन में दमा था", "बेटे को एस्थालिन इनहेलर दो पफ, ज़रूरत पड़ने पर", "आप घर में सिगरेट मत पीजिए"],
    orders: [{ name: "एस्थालिन|Asthalin", act: "start", a: "दो पफ = 2 puff" }],
    age: 11,
    corrected: "The answer stands. The unit was spelled in a way the counting does not know.",
  }),
  one("roman-ramu-kaka", {
    text: ["ramu kaka ko ghutne ka dard hai, pachattar saal", "kaka, kaunsa ghutna?", "dono beta", "ramu kaka ko zerodol p subah shaam, paanch din, aur dono ghutno pe volini gel"],
    orders: [{ name: "zerodol p", act: "start", t: "subah shaam = 1-0-1", d: "paanch din = 5" }, { name: "volini", act: "start" }],
    age: 75,
  }),
];
