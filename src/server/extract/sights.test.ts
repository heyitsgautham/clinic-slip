import { describe, expect, test } from "vitest";
import type { Segment } from "@/domain/types";
import { toLines } from "./locate";
import { bothIll, seenToo } from "./people";
import { sights } from "./sights";
import { toProposal, type Facts, type Orders } from "./wire";

const NOTHING: Facts = { lastLine: 99, patient: null, complaints: [], history: [], allergies: [], findings: [], diagnosis: [], tests: [], advice: [], review: null };
/**
 * Whose each medicine is, in order: P the patient's, O somebody else's, ? asked about, N the next patient's.
 * The reply is the plainest one a model gives: a start for each name, quoted from the name to the end of its words.
 */
function whose(texts: string[], names: string[], patient: Partial<NonNullable<Facts["patient"]>> | null = null, more: Partial<Facts> = {}): string {
  const segments = texts.map((text, i): Segment => ({ id: `s${i + 1}`, source: "mic", startMs: 0, endMs: 0, heard: [], text }));
  const from = new Map<number, number>();
  const meds = names.map((name): Orders["meds"][number] => {
    const line = texts.findIndex((t, i) => t.indexOf(name, from.get(i) ?? 0) >= 0);
    const at = texts[line].indexOf(name, from.get(line) ?? 0);
    from.set(line, at + name.length);
    const next = Math.min(...names.map((n) => texts[line].indexOf(n, at + name.length)).filter((n) => n > 0), texts[line].length);
    return { act: "start", by: "doctor", q: [`${line + 1}|${texts[line].slice(at, next).split(/[.।](?!\d)/)[0].trim()}`], name };
  });
  const r = toProposal({ meds, repeat: null, ...NOTHING, ...(patient && { patient: { q: [`1|${texts[0].split(/[.।]/)[0]}`], name: null, sex: null, age: null, weight: null, ...patient } }), ...more }, toLines(segments)).proposal;
  const at = r.newPatientAt;
  const line = (id: string) => segments.findIndex((s) => s.id === id);
  return names
    .map((name) => {
      const m = r.medicines.find((x) => x.name === name)!;
      const q = m.quotes[0];
      return at && (line(q.segmentId) > line(at.segmentId) || (q.segmentId === at.segmentId && q.start! >= at.start!)) ? "N" : m.about === "other" ? "O" : m.about === "unclear" ? "?" : "P";
    })
    .join("");
}

describe("two people, both given something", () => {
  test.each([
    ["Hindi, by name", ["रिया को बुखार है, राहुल को खांसी", "रिया को कैलपोल 5 एमएल", "राहुल को एस्कोरिल 5 एमएल"], ["कैलपोल", "एस्कोरिल"], "PN"],
    ["Hindi, spoken to", ["मैं अशोक हूँ, साठ साल, और ये मेरी पत्नी लता", "अशोक जी, आप पैन 40 लीजिए", "लता जी, आप शेल्कल लीजिए"], ["पैन", "शेल्कल"], "PN"],
    ["Hindi, first one, then the other, then the first", ["रिया छह साल की है और राहुल नौ साल का", "रिया को कैलपोल। राहुल को एस्कोरिल। रिया को ज़िंकोविट भी"], ["कैलपोल", "एस्कोरिल", "ज़िंकोविट"], "POP"],
    ["Hindi, a heading before each", ["रिया, छह साल, बीस किलो।", "कैलपोल 5 एमएल तीन बार।", "राहुल, नौ साल, पच्चीस किलो।", "एस्कोरिल 5 एमएल दो बार।"], ["कैलपोल", "एस्कोरिल"], "PN"],
    ["Hindi, said to be ill just before", ["रिया को दो दिन से बुखार है", "रिया को कैलपोल 5 एमएल", "राहुल को भी खांसी है", "एस्कोरिल 5 एमएल दो बार"], ["कैलपोल", "एस्कोरिल"], "PN"],
    ["Tamil, by name", ["பிரியாவுக்கு ஆறு வயசு, அருணுக்கு ஒன்பது வயசு", "பிரியாவுக்கு கால்பால் 5 எம்எல்", "அருணுக்கு அஸ்கோரில் 5 எம்எல்"], ["கால்பால்", "அஸ்கோரில்"], "PN"],
    ["Tamil, spoken to", ["என் பேர் குமார், என் மனைவி செல்வி", "குமார், நீங்க பான் சாப்பிடுங்க", "செல்வி, நீங்க ஷெல்கால் சாப்பிடுங்க"], ["பான்", "ஷெல்கால்"], "PN"],
    ["Roman Hindi, by name", ["aarav paanch saal ka hai, myra aath saal ki", "aarav ko maxtra do. myra ko zyrtec raat ko"], ["maxtra", "zyrtec"], "PN"],
    ["Roman Hindi, one after the word for", ["neha ko khansi hai aur rohit ko bukhar", "neha ke liye ascoril", "rohit ke liye calpol"], ["ascoril", "calpol"], "PN"],
    ["Roman Tamil", ["priyavukku aaru vayasu, karthikku ombadhu vayasu", "priyavukku calpol 5 ml", "karthikku ascoril 5 ml"], ["calpol", "ascoril"], "PN"],
    ["lower case, run together", ["rohan six years twenty kilo has cold give maxtra 5 ml daily isha four years sixteen kilo has cough give ascoril 5 ml daily"], ["maxtra", "ascoril"], "PN"],
    ["lower case, you and you", ["i am prakash fifty eight and my wife is sudha fifty four", "prakash you take azithral daily and sudha you take ascoril daily"], ["azithral", "ascoril"], "PN"],
    ["lower case, for and for", ["meera has cough and dev has fever", "for meera ascoril 5 ml. for dev calpol 5 ml"], ["ascoril", "calpol"], "PN"],
    ["the older and the younger", ["dono beton ko khujli hai", "bade ko atarax 10. chhote ko cetzine syrup"], ["atarax", "cetzine"], "PN"],
    ["the older and the younger in Hindi", ["दोनों बच्चों को खुजली है", "बड़े को एटारैक्स 10", "छोटे वाले को सेट्ज़िन"], ["एटारैक्स", "सेट्ज़िन"], "PN"],
    ["the older and the younger in Tamil", ["ரெண்டு பசங்களுக்கும் அரிப்பு", "பெரியவனுக்கு அட்டாராக்ஸ் 10", "சின்னவனுக்கு செட்ஸின்"], ["அட்டாராக்ஸ்", "செட்ஸின்"], "PN"],
    ["the older and the younger in lower case", ["both my boys have worms", "for the older one zentel 400. for the younger one bandy syrup"], ["zentel", "bandy"], "PN"],
    ["by their ages", ["ek beta chhe saal ka hai ek nau saal ka, dono ko khansi hai", "chhe saal wale ko maxtra. nau saal wale ko ascoril"], ["maxtra", "ascoril"], "PN"],
    ["you, and you", ["हम दोनों को सर्दी है", "आप सेट्ज़िन रात को लीजिए", "और आप एज़िथ्राल रोज़ लीजिए"], ["सेट्ज़िन", "एज़िथ्राल"], "PN"],
    ["Hindi, in one sentence", ["रिया को बुखार है, राहुल को खांसी", "रिया को कैलपोल और राहुल को एस्कोरिल देना"], ["कैलपोल", "एस्कोरिल"], "PN"],
    ["Hindi, for and for", ["मेरे दोनों बेटों को खुजली है", "बड़े बेटे के लिए एटारैक्स 10", "छोटे बेटे के लिए सेट्ज़िन"], ["एटारैक्स", "सेट्ज़िन"], "PN"],
    ["Tamil, a heading before each", ["பிரியாவுக்கு காய்ச்சல், ஆறு வயசு, இருபது கிலோ.", "கால்பால் 5 எம்எல் மூணு வேளை.", "அருணுக்கு இருமல், ஒன்பது வயசு, இருபத்தி அஞ்சு கிலோ.", "அஸ்கோரில் 5 எம்எல் ரெண்டு வேளை."], ["கால்பால்", "அஸ்கோரில்"], "PN"],
    ["two spellings and two scripts of one name", ["riya ko bukhar hai aur rahul ko khansi", "रिया को कैलपोल। राहुल को एस्कोरिल"], ["कैलपोल", "एस्कोरिल"], "PN"],
    ["one and the other", ["दोनों बच्चे बीमार हैं", "एक को कैलपोल 5 एमएल", "दूसरे को एस्कोरिल 5 एमएल"], ["कैलपोल", "एस्कोरिल"], "PN"],
    ["a couple, with the wife's own complaint", ["mera naam salim hai, pachaas saal. meri biwi fatima ko bhi ghutne mein dard hai", "salim bhai aap ecosprin 75 lo", "fatima ji aap shelcal lo"], ["ecosprin", "shelcal"], "PN"],
    ["dictated, with sexes", ["harpreet 45 male bp telma 40 daily", "simran 40 female thyroid thyronorm 50 daily"], ["telma", "thyronorm"], "PN"],
  ])("%s", (_, texts, names, want) => {
    expect(whose(texts, names)).toBe(want);
  });
});

describe("a second person's order goes to the tray or is asked about", () => {
  test.each([
    ["a brother nobody introduced", ["कबीर को दो दिन से खांसी है", "कबीर को एस्कोरिल 5 एमएल", "और आर्यन को सेट्ज़िन रात को"], ["एस्कोरिल", "सेट्ज़िन"], { name: "कबीर" }, "P?"],
    ["a son and a daughter", ["beti ko khansi hai aur bete ko bukhar", "beti ko ascoril 5 ml", "bete ko calpol 5 ml"], ["ascoril", "calpol"], {}, "P?"],
    ["both ill, and the order names nobody", ["हम दोनों बीमार हैं", "डोलो 650 तीन बार"], ["डोलो"], null, "?"],
    ["both ill, in Tamil", ["எங்க ரெண்டு பேருக்கும் காய்ச்சல்", "டோலோ 650 மூணு வேளை"], ["டோலோ"], null, "?"],
    ["his wife is to be seen too", ["mujhe khansi hai, aur meri patni ko bhi dikhana hai", "ascoril 10 ml teen baar"], ["ascoril"], null, "?"],
    ["this one too", ["beti ko khansi hai, saat saal. inko bhi dekh lijiye, inki kamar mein dard hai", "beti ko ascoril 5 ml", "inke liye myospaz raat ko"], ["ascoril", "myospaz"], { age: "saat saal" }, "P?"],
    ["the father-in-law, when the mother-in-law is the patient", ["saas ko bp hai, pachpan saal", "saas ko telma 40", "aur sasur ko amlong 5"], ["telma", "amlong"], {}, "PO"],
    ["his wife by name, and himself with none", ["mujhe khansi hai doctor, aur meri biwi fatima ko bhi", "aap ascoril 10 ml lo", "fatima ko cetzine raat ko"], ["ascoril", "cetzine"], null, "PN"],
    ["his wife by name in Hindi", ["मुझे खांसी है डॉक्टर, और मेरी पत्नी मीना को भी", "आप एस्कोरिल 10 एमएल लीजिए", "मीना को सेट्ज़िन रात को"], ["एस्कोरिल", "सेट्ज़िन"], null, "PN"],
    ["his wife by name in Tamil", ["எனக்கு இருமல் டாக்டர், என் மனைவி செல்விக்கும்", "நீங்க அஸ்கோரில் 10 எம்எல் சாப்பிடுங்க", "செல்விக்கு செட்ஸின் ராத்திரி"], ["அஸ்கோரில்", "செட்ஸின்"], null, "PN"],
    ["one is named, and the first order names nobody", ["riya ko khansi hai, rahul ko bukhar hai", "ascoril 5 ml teen baar", "rahul ko calpol 5 ml"], ["ascoril", "calpol"], null, "?P"],
    ["one child, and the second", ["ek bachcha chaar saal ka hai solah kilo, doosra aath saal ka chaubis kilo", "ascoril 2.5 ml teen baar", "doosre ko ascoril 5 ml, aur doosre ko calpol"], ["ascoril", "calpol"], null, "PN"],
    ["his nights, after her own order", ["मुझे गर्दन में दर्द है", "ज़ीरोडॉल एसपी सुबह शाम", "डॉक्टर, इनको भी रात को नींद नहीं आती", "इनको मेलाटोनिन रात को दीजिए"], ["ज़ीरोडॉल एसपी", "मेलाटोनिन"], null, "P?"],
    ["she is called, then he is", ["बताइए भाभी जी", "मुझे कमज़ोरी रहती है", "आप लिवोजेन रात को लीजिए", "भाई साहब, आपका बीपी भी बढ़ा है, आप टेल्मा 40 सुबह लीजिए"], ["लिवोजेन", "टेल्मा"], null, "P?"],
    ["and her too", ["beti ko khansi hai, saat saal", "beti ko ascoril 5 ml do", "inko bhi cetzine de dena raat ko"], ["ascoril", "cetzine"], { age: "saat saal" }, "P?"],
    ["a boy and a girl", ["the boy is six and the girl is four both have cold", "for the boy maxtra 5 ml", "for the girl cetzine 2.5 ml"], ["maxtra", "cetzine"], { age: "six" }, "P?"],
    ["the uncle of the child", ["आरव को खांसी है, आठ साल का है", "आरव को एस्कोरिल 5 एमएल", "उसके पापा को टेल्मा 40"], ["एस्कोरिल", "टेल्मा"], { name: "आरव", age: "आठ साल" }, "PO"],
    ["the mother takes one herself", ["kabir ko khansi hai, chaar saal ka hai", "kabir ko ascoril 5 ml", "sunita ji aap shelcal raat ko lena"], ["ascoril", "shelcal"], { name: "kabir", age: "chaar saal" }, "PN"],
  ])("%s", (_, texts, names, patient, want) => {
    expect(whose(texts, names, patient)).toBe(want);
  });
});

describe("one patient, and nothing is asked", () => {
  test.each([
    ["the mother answers", ["मैं सुनीता, इसकी माँ। कबीर चार साल का है", "सुनीता जी, कब से खांसी है?", "दो दिन से", "एस्कोरिल 5 एमएल तीन बार"], ["एस्कोरिल"], { name: "कबीर", age: "चार साल" }],
    ["the son answers", ["papa ko ghutne mein dard hai, sattar saal ke hain, main unka beta rohit", "rohit, inko sugar hai?", "zerodol p subah shaam"], ["zerodol p"], { age: "sattar saal" }],
    ["the wife answers, and is told", ["inka naam mahesh hai, main inki patni rekha", "rekha ji, inko stugeron 25 teen baar dena"], ["stugeron"], { name: "mahesh" }],
    ["the wife is told, with no word for giving", ["inka naam mahesh hai, main inki patni rekha", "rekha ji, stugeron 25 teen baar, paanch din"], ["stugeron"], { name: "mahesh" }],
    ["the husband answers in English", ["my wife is anita she is forty two i am her husband rajiv", "rajiv how long has she had it", "ascoril 10 ml three times a day"], ["ascoril"], { name: "anita", age: "forty two" }],
    ["the mother is told by name", ["आरव को खुजली है, आठ साल का है", "सीमा जी, आप आरव को एटारैक्स 5 एमएल दीजिए"], ["एटारैक्स"], { name: "आरव", age: "आठ साल" }],
    ["the mother is told by name, and it is 'this one'", ["आरव को खुजली है, आठ साल का है", "सीमा जी, इसे एटारैक्स 5 एमएल रात को दीजिए"], ["एटारैक्स"], { name: "आरव", age: "आठ साल" }],
    ["the mother is told by name in Tamil", ["அருணுக்கு இருமல், அஞ்சு வயசு", "லதா, நீங்க அருணுக்கு அஸ்கோரில் 5 எம்எல் குடுங்க"], ["அஸ்கோரில்"], { name: "அருண்", age: "அஞ்சு வயசு" }],
    ["the grandmother is told", ["pote ko dast hain, do saal ka", "dadi ji aap ise zinconia 5 ml roz dena"], ["zinconia"], { age: "do saal" }],
    ["somebody else had it", ["रिया को खांसी है, पिछले हफ्ते राहुल को भी थी", "एस्कोरिल 5 एमएल"], ["एस्कोरिल"], { name: "रिया" }],
    ["somebody else has it as well", ["riya ko khansi hai, rahul ko bhi hai", "ascoril 5 ml teen baar"], ["ascoril"], { name: "riya" }],
    ["the husband had it", ["mujhe khansi hai, pati ko bhi thi", "ascoril 10 ml teen baar"], ["ascoril"], null],
    ["the family's sugar", ["எனக்கு சுகர் இருக்கு, அப்பாவுக்கும் சுகர் இருந்தது", "க்ளைகோமெட் 500 காலையில்"], ["க்ளைகோமெட்"], null],
    ["for the sleep, for the knee, for strength", ["neend nahi aati, ghutne mein dard, kamzori", "neend ke liye alprax. ghutne ke liye zerodol p. taakat ke liye becosules"], ["alprax", "zerodol p", "becosules"], null],
    ["the same in Hindi", ["नींद नहीं आती, घुटने में दर्द", "नींद के लिए एल्प्रैक्स। घुटने के लिए ज़ीरोडॉल पी"], ["एल्प्रैक्स", "ज़ीरोडॉल पी"], null],
    ["the same in Tamil", ["தூக்கம் வரல, முட்டி வலி, காய்ச்சல்", "தூக்கத்துக்கு அல்ப்ராக்ஸ். காய்ச்சலுக்கு டோலோ. முட்டி வலிக்கு ஜீரோடால்"], ["அல்ப்ராக்ஸ்", "டோலோ", "ஜீரோடால்"], null],
    ["at night, in the morning, on Monday", ["mujhe allergy hai", "raat ko cetzine. subah ko pan 40. somvar ko folvite"], ["cetzine", "pan", "folvite"], null],
    ["both knees, both medicines", ["दोनों घुटनों में दर्द है", "ज़ीरोडॉल पी और पैन, दोनों को खाने के बाद लेना"], ["ज़ीरोडॉल पी", "पैन"], null],
    ["both hands", ["dono haathon pe daane hain", "candid cream dono haathon pe lagana"], ["candid"], null],
    ["this one too, about a tablet", ["mujhe daane hain", "candid subah lagana. isko bhi lagana, fucidin raat ko"], ["candid", "fucidin"], null],
    ["he is told twice", ["papa ko bp hai, sattar saal", "inko telma 40 subah dena. inko ecosprin 75 bhi raat ko dena"], ["telma", "ecosprin"], { age: "sattar saal" }],
    ["the report too", ["mujhe bp hai", "report bhi dekh lijiye doctor", "telma 40 subah"], ["telma"], null],
    ["one small child, called small", ["chhote ko khansi hai, teen saal ka", "chhote ko maxtra 2.5 ml"], ["maxtra"], { age: "teen saal" }],
    ["the patient by name and by relation", ["my son dev has fever he is six", "for dev calpol 5 ml. for your son zincovit 5 ml"], ["calpol", "zincovit"], { name: "dev", age: "six" }],
    ["the patient's name in every order", ["arun has fever thirty years", "for arun dolo 650. for arun pan 40"], ["dolo", "pan"], { name: "arun" }],
    ["years of smoking and of sugar", ["smoking twenty years sugar ten years age sixty", "glycomet 500 twice daily ecosprin 75 at night"], ["glycomet", "ecosprin"], null],
    ["take, then take", ["i have acidity", "you take pan 40 in the morning and you take gelusil after food"], ["pan", "gelusil"], null],
    ["his weight before", ["tarun fifty one has lost six kilo in two months", "glycomet 500 daily"], ["glycomet"], { name: "tarun" }],
    ["first and last name", ["naam anil kumar hai, saath saal", "kumar ji aap telma 40 lijiye"], ["telma"], { name: "anil kumar" }],
    ["a father brings his daughter, and has it too", ["meri beti anu ko khansi hai, mujhe bhi thi pichhle hafte", "anu ko ascoril 5 ml teen baar"], ["ascoril"], { name: "anu" }],
    ["the son speaks of his father by name", ["my name is rohit my father ramesh has knee pain he is seventy", "ramesh ji you take zerodol p twice daily"], ["zerodol p"], { name: "ramesh", age: "seventy" }],
    ["the mother takes the syrup home for him", ["kabir ko khansi hai, chaar saal ka hai", "sunita ji, ye syrup le lijiye, ascoril, 5 ml teen baar pilana"], ["ascoril"], { name: "kabir", age: "chaar saal" }],
    ["an illness with an age", ["kamala sixty years hypertension ten years angioplasty two years", "telma 40 daily", "ecosprin 75 daily"], ["telma", "ecosprin"], { name: "kamala", age: "sixty years" }],
    ["an operation, in capitals", ["Kamala 60 years.", "Angioplasty 2 years.", "Telma 40 daily."], ["Telma"], { name: "Kamala", age: "60 years" }],
    ["his name in two spellings", ["naam suneeta hai, tees saal", "sunita ko pan 40"], ["pan"], { name: "suneeta" }],
    ["her name in two scripts", ["कबीर को खांसी है", "kabir ko ascoril 5 ml"], ["ascoril"], { name: "कबीर" }],
    ["another doctor", ["डॉक्टर मेहता ने टेल्मा दी थी, मेहता जी को दिखाया था", "अब एमलॉन्ग 5 रोज़ लीजिए"], ["एमलॉन्ग"], null],
    ["the nurse", ["mujhe chot lagi hai", "meena ji, inko tt injection laga do", "augmentin 625 do baar"], ["augmentin"], null],
    ["the doctor's own name", ["main doctor sharma hoon", "pet dard hai doctor", "meftal ek goli"], ["meftal"], null],
    ["bhaiya and aunty", ["aunty ko ghutne mein dard hai", "aunty ji aap zerodol p lijiye", "bhaiya inko bahar mat le jana"], ["zerodol p"], null],
    ["the daughter is called beta", ["meri beti ko khansi hai, paanch saal", "beta aap ascoril lena, 5 ml"], ["ascoril"], { age: "paanch saal" }],
    ["one in the morning and the other at night", ["mujhe bp aur sugar hai", "do goliyan hain. ek ko subah lena, telma. doosri raat ko, glycomet"], ["telma", "glycomet"], null],
    ["his father's tablets", ["mujhe bp hai, papa ko bhi hai, wo telma lete hain", "aap amlong 5 subah lena"], ["amlong"], null],
    ["the neighbour's advice", ["padosi ramesh ne bola tha", "ramesh ko bhi yahi tha", "pan 40 subah khaali pet"], ["pan"], null],
    ["Tamil, spoken to with an order", ["என் பேர் குமார், வயிறு வலி", "குமார், நீங்க பான் 40 சாப்பிடுங்க", "அப்புறம் ஜெலுசில் சாப்பிடுங்க"], ["பான்", "ஜெலுசில்"], { name: "குமார்" }],
    ["Tamil, the mother is told", ["குழந்தைக்கு இருமல், மூணு வயசு", "லதா, நீங்க இவனுக்கு அஸ்கோரில் 5 எம்எல் குடுங்க", "லதா, தண்ணி நிறைய குடுங்க"], ["அஸ்கோரில்"], { age: "மூணு வயசு" }],
    ["his sister had it", ["அருணுக்கு இருமல், போன வாரம் பிரியாவுக்கும் இருந்தது", "அஸ்கோரில் 5 எம்எல்"], ["அஸ்கோரில்"], { name: "அருண்" }],
  ])("%s", (_, texts, names, patient) => {
    expect(whose(texts, names, patient)).toBe("P".repeat(names.length));
  });
});

test("what stands before 'ko', 'for' or an age is only somebody when it can be a name", () => {
  const names = (text: string) => sights(text, () => false).map((s) => s.name);
  expect(names("raat ko, subah ko, khane ko, ghutne ko, bukhar ko, sabko")).toEqual([]);
  expect(names("रात को, खाने को, बुखार को, सबको, मरीज़ को")).toEqual([]);
  expect(names("காய்ச்சலுக்கு, ராத்திரிக்கு")).toEqual([]);
  expect(names("பிரியாவுக்கு, அருணுக்கு, செல்விக்கு")).toEqual(["பிரியா", "அருண்", "செல்வி"]);
});
test("two are ill only when somebody says so", () => {
  for (const s of ["हम दोनों को सर्दी है", "दोनों बच्चों को बुखार है", "dono bachche beemar hain", "ரெண்டு குழந்தைக்கும் காய்ச்சல்", "मियाँ बीवी दोनों को ज़ुकाम है"]) expect([s, bothIll([s])]).toEqual([s, true]);
  for (const s of ["inko bhi dekh lijiye", "मेरी सास को भी देख लीजिए", "please see my wife too"]) expect([s, seenToo([s])]).toEqual([s, 0]);
  for (const s of ["दोनों को सुबह लेना", "दोनों घुटनों में दर्द है", "dono dawai saath mein mat lena", "ரெண்டு வேளை சாப்பிடுங்க", "ரெண்டு முட்டியும் வலிக்குது", "report bhi dekh lijiye", "isko bhi dekh lijiye", "dono ko bukhar hai?"]) expect([s, bothIll([s]), seenToo([s])]).toEqual([s, false, -1]);
});
test("a medicine read from a photo stands in nobody's sentence", () => {
  const segments: Segment[] = [
    { id: "p1", source: "photo", startMs: 0, endMs: 0, heard: [], text: "Concor 2.5" },
    { id: "s1", source: "mic", startMs: 1, endMs: 2, heard: [], text: "हम दोनों को सर्दी है। इनको सेट्ज़िन दीजिए" },
  ];
  const med = (q: string, name: string): Orders["meds"][number] => ({ act: "start", by: "doctor", q: [q], name });
  expect(toProposal({ meds: [med("1|Concor 2.5", "Concor"), med("2|सेट्ज़िन", "सेट्ज़िन")], repeat: null, ...NOTHING }, toLines(segments)).proposal.medicines).toHaveLength(2);
});
