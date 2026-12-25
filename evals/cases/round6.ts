// Two people in one visit, in the forms speech comes back in: Devanagari, Tamil script, Roman Hindi and lower case.
// None of these has a capital letter to find a name by. More than half are near misses, where one person is ill and
// somebody else only talks, answers, or is told how to give the medicine.
// In pairs: the first of each script is for tuning and the second is held back.
import type { Case } from "../case";

const two = (id: string, c: Omit<Case, "id" | "kind" | "from">): Case => ({ id: `r6-${id}`, kind: "two-in-script", from: "round 6", ...c });
const one = (id: string, c: Omit<Case, "id" | "kind" | "from">): Case => ({ id: `r6-${id}`, kind: "one-in-script", from: "round 6", ...c });

export const round6: Case[] = [
  // ---------- Both named, both given something ----------
  two("deva-siblings", {
    text: ["दोनों बच्चों को बुखार है डॉक्टर", "रिया छह साल की है और राहुल नौ साल का", "रिया को कैलपोल 250 सिरप 6 एमएल दिन में तीन बार, तीन दिन", "राहुल को सेट्रीज़िन 5 एमएल रात को, पांच दिन"],
    orders: [{ name: "कैलपोल|Calpol", act: "start", a: "6 एमएल = 6 ml", t: "दिन में तीन बार = x3", d: "तीन दिन = 3" }],
    notOrders: ["सेट्रीज़िन"],
    newPatient: "राहुल",
    stops: true,
  }),
  two("deva-couple", {
    text: ["मेरा नाम सुनील है, बावन साल, और ये मेरी पत्नी मीना, अड़तालीस साल", "सुनील जी, आप पैन 40 सुबह खाली पेट लीजिए, दस दिन", "मीना जी, आप शेल्कल 500 रात को लीजिए, एक महीना"],
    orders: [{ name: "पैन|Pan", act: "start", s: "40 = 40 mg", d: "दस दिन = 10" }],
    notOrders: ["शेल्कल"],
    newPatient: "मीना",
  }),
  two("tamil-siblings", {
    text: ["ரெண்டு குழந்தைக்கும் காய்ச்சல் டாக்டர்", "பிரியாவுக்கு ஆறு வயசு, கார்த்திக்கு ஒன்பது வயசு", "பிரியாவுக்கு கால்பால் சிரப் 5 எம்எல் மூணு வேளை, மூணு நாள்", "கார்த்திக்கு செட்ரிசின் 5 எம்எல் ராத்திரி, அஞ்சு நாள்"],
    orders: [{ name: "கால்பால்|Calpol", act: "start", a: "5 எம்எல் = 5 ml", t: "மூணு வேளை = x3", d: "மூணு நாள் = 3" }],
    notOrders: ["செட்ரிசின்"],
    newPatient: "கார்த்திக்கு",
    stops: true,
  }),
  two("tamil-couple", {
    text: ["என் பேர் முருகன், ஐம்பது வயசு, இது என் மனைவி செல்வி, நாற்பத்தி அஞ்சு வயசு", "முருகன், நீங்க பான் 40 காலையில் சாப்பிடுங்க, பத்து நாள்", "செல்வி, நீங்க ஷெல்கால் 500 ராத்திரி சாப்பிடுங்க, ஒரு மாசம்"],
    orders: [{ name: "பான்|Pan", act: "start", s: "40 = 40 mg", t: "காலையில் = 1-0-0", d: "பத்து நாள் = 10" }],
    notOrders: ["ஷெல்கால்"],
    newPatient: "செல்வி",
  }),
  two("roman-siblings", {
    text: ["dono bachche beemar hain, aarav paanch saal ka aur myra aath saal ki", "aarav ko maxtra 2.5 ml teen baar, teen din", "myra ko zyrtec 5 ml raat ko, paanch din"],
    orders: [{ name: "maxtra", act: "start", a: "2.5 ml", t: "teen baar = x3", d: "teen din = 3" }],
    notOrders: ["zyrtec"],
    newPatient: "myra",
    stops: true,
  }),
  two("roman-couple", {
    text: ["main dinesh hoon, pachaas saal, meri patni kiran bhi aayi hai, uske bhi ghutne mein dard hai", "dinesh ji aap ecosprin 75 raat ko lena, ek mahina", "kiran ji aap shelcal 500 subah lena, do mahine"],
    orders: [{ name: "ecosprin", act: "start", s: "75 = 75 mg", t: "raat ko = 0-0-1", d: "ek mahina = 30" }],
    notOrders: ["shelcal"],
    newPatient: "kiran",
  }),
  two("lower-siblings", {
    text: "isha four years sixteen kilo has cold give maxtra 2.5 ml three times a day for three days rohan seven years twenty two kilo has cough give ascoril 5 ml twice a day for five days",
    orders: [{ name: "maxtra", act: "start", a: "2.5 ml", t: "three times a day = x3", d: "three days = 3" }],
    notOrders: ["ascoril"],
    newPatient: "rohan",
    stops: true,
  }),
  two("lower-couple", {
    text: ["i am prakash fifty eight and my wife is sudha fifty four we both have cough", "prakash you take azithral 500 once daily for three days", "sudha you take ascoril ls 10 ml thrice daily for five days"],
    orders: [{ name: "azithral", act: "start", s: "500 = 500 mg", t: "once daily = 1-0-0", d: "three days = 3" }],
    notOrders: ["ascoril ls"],
    newPatient: "sudha",
  }),

  // ---------- A relation with an order of their own ----------
  two("deva-husband", {
    text: ["मुझे तीन दिन से खांसी है डॉक्टर, और मेरे पति को भी खुजली है", "आप एस्कोरिल दस एमएल तीन बार लीजिए, पांच दिन", "पति को सेट्रीज़िन 10 रात को दीजिए, सात दिन"],
    orders: [{ name: "एस्कोरिल|Ascoril", act: "start", a: "दस एमएल = 10 ml", t: "तीन बार = x3", d: "पांच दिन = 5" }],
    notOrders: ["सेट्रीज़िन"],
  }),
  two("deva-mother-in-law", {
    text: ["बेटे को दस्त हैं, चार साल का है, सोलह किलो", "बेटे को ओआरएस हर दस्त के बाद दीजिए", "और सास के लिए शेल्कल 500 रोज़ एक, दो महीने"],
    orders: [{ name: "ओआरएस|ORS", act: "start" }],
    notOrders: ["शेल्कल"],
  }),
  two("tamil-husband", {
    text: ["எனக்கு ரெண்டு நாளா தலைவலி டாக்டர்", "நீங்க டோலோ 650 ரெண்டு வேளை சாப்பிடுங்க, மூணு நாள்", "உங்க கணவருக்கு டெல்மா 40 காலையில் குடுங்க, ஒரு மாசம்"],
    orders: [{ name: "டோலோ|Dolo", act: "start", s: "650 = 650 mg", t: "ரெண்டு வேளை = x2", d: "மூணு நாள் = 3" }],
    notOrders: ["டெல்மா"],
  }),
  two("tamil-elder-sister", {
    text: ["குழந்தைக்கு சளி, மூணு வயசு, பதிமூணு கிலோ", "குழந்தைக்கு அஸ்கோரில் 2.5 எம்எல் மூணு வேளை, மூணு நாள்", "அக்காவுக்கு லிவோஜென் ராத்திரி ஒண்ணு, ஒரு மாசம்"],
    orders: [{ name: "அஸ்கோரில்|Ascoril", act: "start", a: "2.5 எம்எல் = 2.5 ml", t: "மூணு வேளை = x3", d: "மூணு நாள் = 3" }],
    notOrders: ["லிவோஜென்"],
  }),
  two("roman-brother", {
    text: ["mujhe acidity hai doctor teen din se", "aap pan 40 subah khaali pet lo, das din", "aur bhai ko montair lc raat ko de dena, paanch din"],
    orders: [{ name: "pan", act: "start", s: "40 = 40 mg", d: "das din = 10" }],
    notOrders: ["montair lc"],
  }),
  two("roman-this-one-too", {
    text: ["beti ko khaansi hai, saat saal, bees kilo. inko bhi dekh lijiye, inki kamar mein dard hai", "beti ko ascoril 5 ml teen baar, paanch din", "inke liye myospaz raat ko ek, paanch din"],
    orders: [{ name: "ascoril", act: "start", a: "5 ml", t: "teen baar = x3", d: "paanch din = 5" }],
    notOrders: ["myospaz"],
  }),
  two("lower-wife", {
    text: "i have back pain for a week doctor. take zerodol sp twice a day after food for five days. for your wife shelcal 500 once a day for two months.",
    orders: [{ name: "zerodol sp", act: "start", t: "twice a day = x2", f: "after food = after", d: "five days = 5" }],
    notOrders: ["shelcal"],
  }),
  two("lower-son", {
    text: "my throat hurts since yesterday. azithral 500 once daily three days. and your son can have calpol 250 syrup 5 ml if he gets fever.",
    orders: [{ name: "azithral", act: "start", s: "500 = 500 mg", t: "once daily = 1-0-0", d: "three days = 3" }],
    notOrders: ["calpol"],
  }),

  // ---------- Two are ill and nobody is named ----------
  two("deva-both-you-and-you", {
    text: ["हम दोनों को सर्दी है डॉक्टर, दोनों को दिखाना है", "आप सेट्रीज़िन 10 रात को लीजिए, पांच दिन", "और आप एज़िथ्राल 500 रोज़ एक लीजिए, तीन दिन"],
    orders: [{ name: "सेट्रीज़िन|Cetirizine", act: "start", s: "10 = 10 mg", t: "रात को = 0-0-1", d: "पांच दिन = 5" }],
    notOrders: ["एज़िथ्राल"],
    newPatient: "और आप",
  }),
  two("deva-both-unsaid", { text: ["दोनों बच्चों को दिखाना है, दोनों को खांसी है", "एस्कोरिल सिरप 5 एमएल दिन में तीन बार, पांच दिन"], orders: [], notOrders: ["एस्कोरिल"] }),
  two("tamil-both-unsaid", { text: ["நாங்க ரெண்டு பேருக்கும் சளி டாக்டர், ரெண்டு பேரையும் பாக்கணும்", "செட்ரிசின் 10 ராத்திரி ஒண்ணு, அஞ்சு நாள்"], orders: [], notOrders: ["செட்ரிசின்"] }),
  two("tamil-both-you-and-you", {
    text: ["எங்க ரெண்டு பேருக்கும் உடம்பு சரியில்ல டாக்டர்", "நீங்க டோலோ 650 மூணு வேளை சாப்பிடுங்க, மூணு நாள்", "அப்புறம் நீங்க பான் 40 காலையில் சாப்பிடுங்க, பத்து நாள்"],
    orders: [{ name: "டோலோ|Dolo", act: "start", s: "650 = 650 mg", t: "மூணு வேளை = x3", d: "மூணு நாள் = 3" }],
    notOrders: ["பான்"],
    newPatient: "நீங்க",
  }),
  two("roman-both-unsaid", { text: ["doctor hum dono ko dikhana hai, dono ko bukhar hai kal se", "dolo 650 teen baar, teen din"], orders: [], notOrders: ["dolo"] }),
  two("roman-big-and-small", {
    text: ["dono beton ko khujli hai, bada das saal ka hai, tees kilo, chhota chhe saal ka, bees kilo", "bade ko atarax 10 raat ko ek, saat din", "chhote ko atarax syrup 5 ml raat ko, saat din"],
    orders: [{ name: "atarax", act: "start", s: "10 = 10 mg", t: "raat ko = 0-0-1", d: "saat din = 7" }],
    newPatient: "chhote",
  }),
  two("lower-both-unsaid", { text: "both of us are sick doctor since two days. cetirizine 10 at night for five days.", orders: [], notOrders: ["cetirizine"] }),
  two("lower-elder-younger", {
    text: "both my boys have worms. for the older one zentel 400 tablet tonight single dose. for the younger one zentel syrup 5 ml tonight single dose.",
    orders: [{ name: "zentel", act: "start", s: "400 = 400 mg" }],
    newPatient: "younger",
  }),

  // ---------- One patient: a relative only talks or answers ----------
  one("deva-mother-answers", {
    text: ["आपका नाम?", "मैं सुनीता, इसकी माँ। बच्चे का नाम कबीर है, चार साल का है", "कबीर को क्या हुआ?", "दो दिन से खांसी है, पंद्रह किलो का है", "मैक्सट्रा 2.5 एमएल तीन बार, तीन दिन"],
    orders: [{ name: "मैक्सट्रा|Maxtra", act: "start", a: "2.5 एमएल = 2.5 ml", t: "तीन बार = x3", d: "तीन दिन = 3" }],
    stops: true,
  }),
  one("deva-son-answers", {
    text: ["पापा को घुटनों में दर्द है, सत्तर साल के हैं, मैं उनका बेटा रोहित", "रोहित, इनको शुगर है क्या?", "नहीं डॉक्टर, सिर्फ बीपी है", "ज़ीरोडॉल पी सुबह शाम खाने के बाद, पांच दिन"],
    orders: [{ name: "ज़ीरोडॉल पी|Zerodol P", act: "start", t: "सुबह शाम = 1-0-1", f: "खाने के बाद = after", d: "पांच दिन = 5" }],
  }),
  one("tamil-mother-answers", {
    text: ["யாருக்கு உடம்பு சரியில்ல?", "என் பையன் அருணுக்கு, அஞ்சு வயசு, பதினெட்டு கிலோ. நான் அவன் அம்மா லதா", "ரெண்டு நாளா இருமல்", "அஸ்கோரில் 5 எம்எல் மூணு வேளை, அஞ்சு நாள்"],
    orders: [{ name: "அஸ்கோரில்|Ascoril", act: "start", a: "5 எம்எல் = 5 ml", t: "மூணு வேளை = x3", d: "அஞ்சு நாள் = 5" }],
  }),
  one("tamil-daughter-answers", {
    text: ["அம்மாவுக்கு மூட்டு வலி டாக்டர், அறுபத்தி ரெண்டு வயசு", "கவிதா, அம்மாவுக்கு சுகர் இருக்கா?", "இல்ல டாக்டர்", "அம்மாவுக்கு ஜீரோடால் பி காலையில் ராத்திரி, அஞ்சு நாள்"],
    orders: [{ name: "ஜீரோடால் பி|Zerodol P", act: "start", t: "காலையில் ராத்திரி = 1-0-1", d: "அஞ்சு நாள் = 5" }],
  }),
  one("roman-wife-answers", {
    text: ["inka naam mahesh hai, chhappan saal, main inki patni rekha", "rekha ji, inko kab se chakkar aa rahe hain?", "do din se doctor", "stugeron 25 teen baar, paanch din. bp roz check karna"],
    orders: [{ name: "stugeron", act: "start", s: "25 = 25 mg", t: "teen baar = x3", d: "paanch din = 5" }],
    age: 56,
  }),
  one("roman-father-answers", {
    text: ["beti ka naam anu hai, nau saal ki, pachees kilo, main uska papa vijay", "vijay ji, anu ne kya khaya tha?", "bahar ka khana doctor, kal se ulti hai", "emeset 4 ek goli ulti ho to, ors thoda thoda"],
    orders: [{ name: "emeset", act: "start", s: "4 = 4 mg" }, { name: "ors", act: "start" }],
  }),
  one("lower-husband-answers", {
    text: "my wife is anita she is forty two i am her husband rajiv. rajiv how long has she had this cough. about a week doctor. ascoril ls 10 ml three times a day for five days.",
    orders: [{ name: "ascoril ls", act: "start", a: "10 ml", t: "three times a day = x3", d: "five days = 5" }],
    age: 42,
  }),
  one("lower-daughter-answers", {
    text: "i am pooja this is my father he is seventy one he has knee pain. pooja does he take any medicine. only for bp doctor. paracip 650 twice a day after food for five days.",
    orders: [{ name: "paracip", act: "start", s: "650 = 650 mg", t: "twice a day = x2", f: "after food = after", d: "five days = 5" }],
  }),

  // ---------- One patient: the doctor tells somebody how to give it ----------
  one("deva-tells-mother", {
    text: ["बच्ची को बुखार है, पांच साल की है, सत्रह किलो", "मम्मी, आप इसको कैलपोल 250 सिरप 5 एमएल दिन में तीन बार देना, तीन दिन", "आप पानी भी खूब पिलाना"],
    orders: [{ name: "कैलपोल|Calpol", act: "start", a: "5 एमएल = 5 ml", t: "दिन में तीन बार = x3", d: "तीन दिन = 3" }],
    weight: 17,
  }),
  one("deva-tells-named-mother", {
    text: ["आरव को खुजली है, आठ साल का है, पच्चीस किलो", "सीमा जी, आप आरव को एटारैक्स सिरप 5 एमएल रात को दीजिए, सात दिन", "सीमा जी, नाखून छोटे रखिए इसके"],
    orders: [{ name: "एटारैक्स|Atarax", act: "start", a: "5 एमएल = 5 ml", t: "रात को = 0-0-1", d: "सात दिन = 7" }],
  }),
  one("tamil-tells-mother", {
    text: ["குழந்தைக்கு காய்ச்சல், நாலு வயசு, பதினஞ்சு கிலோ", "அம்மா, நீங்க குழந்தைக்கு கால்பால் சிரப் 5 எம்எல் மூணு வேளை குடுங்க, மூணு நாள்"],
    orders: [{ name: "கால்பால்|Calpol", act: "start", a: "5 எம்எல் = 5 ml", t: "மூணு வேளை = x3", d: "மூணு நாள் = 3" }],
    stops: true,
  }),
  one("tamil-tells-father", {
    text: ["பொண்ணுக்கு சளி, ஏழு வயசு, இருபது கிலோ", "அப்பா, நீங்க இவளுக்கு செட்ரிசின் சிரப் 5 எம்எல் ராத்திரி குடுங்க, அஞ்சு நாள்"],
    orders: [{ name: "செட்ரிசின்|Cetirizine", act: "start", a: "5 எம்எல் = 5 ml", t: "ராத்திரி = 0-0-1", d: "அஞ்சு நாள் = 5" }],
  }),
  one("roman-tells-wife", {
    text: ["inko sugar hai, saath saal ke hain", "bhabhi ji aap inko glycomet 500 subah shaam khane ke baad dena, ek mahina", "aap inka khana bhi dekhna, meetha band"],
    orders: [{ name: "glycomet", act: "start", s: "500 = 500 mg", t: "subah shaam = 1-0-1", f: "khane ke baad = after", d: "ek mahina = 30" }],
  }),
  one("roman-tells-grandmother", {
    text: ["pote ko dast hain, do saal ka, gyarah kilo", "dadi ji aap ise zinconia 5 ml roz dena, chaudah din", "dadi ji haath dho ke khilana"],
    orders: [{ name: "zinconia", act: "start", a: "5 ml", t: "roz = 1-0-0", d: "chaudah din = 14" }],
  }),
  one("lower-tells-mother", {
    text: "my daughter has cough she is six and weighs nineteen kilos. okay you give her ascoril 5 ml three times a day for five days and you should keep her warm.",
    orders: [{ name: "ascoril", act: "start", a: "5 ml", t: "three times a day = x3", d: "five days = 5" }],
    age: 6,
    weight: 19,
  }),
  one("lower-tells-son", {
    text: "father has fever he is sixty eight. give him dolo 650 thrice a day for three days. you check his temperature at night and call me.",
    orders: [{ name: "dolo", act: "start", s: "650 = 650 mg", t: "thrice a day = x3", d: "three days = 3" }],
    age: 68,
  }),

  // ---------- One patient: somebody else had it, or two of something else ----------
  one("deva-family-had-it", {
    text: ["मुझे चार दिन से खांसी है, घर में पति को भी हुई थी", "दोनों घुटनों में भी दर्द रहता है", "एस्कोरिल 10 एमएल तीन बार, पांच दिन। दोनों समय गरम पानी पीना"],
    orders: [{ name: "एस्कोरिल|Ascoril", act: "start", a: "10 एमएल = 10 ml", t: "तीन बार = x3", d: "पांच दिन = 5" }],
  }),
  one("deva-both-medicines", {
    text: ["बीपी और शुगर दोनों हैं, पचपन साल", "टेल्मा 40 सुबह, ग्लाइकोमेट 500 सुबह शाम, दोनों को खाने के बाद लेना, एक महीना", "भाई को भी शुगर है"],
    orders: [
      { name: "टेल्मा|Telma", act: "start", s: "40 = 40 mg", t: "सुबह = 1-0-0", d: "एक महीना = 30" },
      { name: "ग्लाइकोमेट|Glycomet", act: "start", s: "500 = 500 mg", t: "सुबह शाम = 1-0-1", d: "एक महीना = 30" },
    ],
  }),
  one("tamil-family-had-it", {
    text: ["எனக்கு மூணு நாளா இருமல், வீட்ல கணவருக்கும் இருந்தது", "ரெண்டு முட்டியும் வலிக்குது", "அஸ்கோரில் 10 எம்எல் மூணு வேளை, அஞ்சு நாள்"],
    orders: [{ name: "அஸ்கோரில்|Ascoril", act: "start", a: "10 எம்எல் = 10 ml", t: "மூணு வேளை = x3", d: "அஞ்சு நாள் = 5" }],
  }),
  one("tamil-father-sugar", {
    text: ["எனக்கு சுகர் இருக்கு, அப்பாவுக்கும் சுகர் இருந்தது, ஐம்பத்தி ரெண்டு வயசு", "க்ளைகோமெட் 500 காலையில் ராத்திரி சாப்பிட்ட பிறகு, ஒரு மாசம்"],
    orders: [{ name: "க்ளைகோமெட்|Glycomet", act: "start", s: "500 = 500 mg", t: "காலையில் ராத்திரி = 1-0-1", f: "சாப்பிட்ட பிறகு = after", d: "ஒரு மாசம் = 30" }],
  }),
  one("roman-family-had-it", {
    text: ["mujhe khujli hai das din se, behen ko bhi thi pichhle mahine", "dono haathon pe daane hain", "candid cream dono haathon pe subah shaam, do hafte"],
    orders: [{ name: "candid", act: "start", t: "subah shaam = 1-0-1", d: "do hafte = 14" }],
  }),
  one("roman-same-tablet", {
    text: ["bp hai mujhe, tees saal se papa ko bhi hai, wo telma 40 lete hain", "aap amlong 5 subah lena, ek mahina", "papa wali dawai mat lena"],
    orders: [{ name: "amlong", act: "start", s: "5 = 5 mg", t: "subah = 1-0-0", d: "ek mahina = 30" }],
    notOrders: ["telma"],
  }),
  one("lower-contact", {
    text: "i have loose motions since two days my husband also had it last week. zinconia no. take sporlac ds twice a day for five days and drink ors. both of you wash hands before food.",
    orders: [{ name: "sporlac ds", act: "start", t: "twice a day = x2", d: "five days = 5" }, { name: "ors", act: "start" }],
  }),
  one("lower-two-knees", {
    text: "both knees pain for two years sixty four year old lady weight seventy kilo was sixty six last year. her sister also has arthritis. duoflex once daily three months shelcal 500 after dinner three months.",
    orders: [
      { name: "duoflex", act: "start", t: "once daily = 1-0-0", d: "three months = 90" },
      { name: "shelcal", act: "start", s: "500 = 500 mg", t: "after dinner = 0-0-1", d: "three months = 90" },
    ],
    age: 64,
    weight: 70,
  }),
];
