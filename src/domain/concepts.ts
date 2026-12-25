// The complaints, conditions, tests and signs doctors and patients name most, in English, Hindi and Tamil.
// Used only to notice that something was said and is nowhere on the pad, or that its "no" was lost.
// It never writes a finding or a diagnosis.

import { find, plain } from "./text";

type Kind = "condition" | "symptom" | "test" | "sign";
export type Concept = { id: string; kind: Kind; words: string };

const group = (kind: Kind, rows: Record<string, string>): Concept[] => Object.entries(rows).map(([id, words]) => ({ id, kind, words }));

export const CONCEPTS: Concept[] = [
  ...group("condition", {
    pregnancy: "pregnant|pregnancy|garbhvati|garbhavati|गर्भवती|प्रेगनेंट|प्रेग्नेंट|pet se hai|mahine ka pet|mahine ki pregnant|garbh se|karpam|karppam|karppini|கர்ப்பம்|கர்ப்பமா|கர்ப்பிணி|conceived",
    breastfeeding: "breastfeeding|breast feeding|breast feed|doodh pilati|doodh pila rahi|दूध पिलाती|दूध पिला रही|thaai paal|தாய்ப்பால்",
    kidney: "kidney|kidneys|kidni|gurda|gurde|किडनी|गुर्दा|गुर्दे|சிறுநீரகம்|dialysis",
    liver: "liver|jaundice|peeliya|piliya|hepatitis|लिवर|पीलिया|manjal kaamaalai|மஞ்சள் காமாலை",
    heart: "heart attack|heart problem|heart disease|stent|bypass|angioplasty|pacemaker|हार्ट अटैक|स्टेंट|மாரடைப்பு",
    asthma: "asthma|asthmatic|dama|अस्थमा|दमा|ஆஸ்துமா",
    ulcer: "ulcer|ulcers|अल्सर|அல்சர்",
    fits: "epilepsy|epileptic|mirgi|seizure|seizures|fits|मिर्गी|வலிப்பு",
    stroke: "stroke|lakwa|paralysis|लकवा|பக்கவாதம்",
    diabetes: "diabetes|diabetic|sugar ki bimari|sugar hai|sugar ka patient|डायबिटीज|मधुमेह|sugar patient|சர்க்கரை நோய்",
    pressure: "hypertension|high bp|bp ki bimari|bp hai|high blood pressure|हाई बीपी|ரத்த அழுத்தம்",
    thyroid: "thyroid|थायराइड|थायरॉयड|தைராய்டு|hypothyroid|hypothyroidism",
  }),
  ...group("symptom", {
    fever: "fever|bukhar|bukhaar|tez bukhar|बुखार|फीवर|kaichal|kaaichal|juram|காய்ச்சல்|febrile",
    cough: "cough|coughing|khansi|khaansi|khasi|खांसी|खाँसी|irumal|இருமல்",
    vomiting: "vomit|vomits|vomiting|vomited|ulti|ultiyan|ultee|उल्टी|उल्टियां|vaanthi|வாந்தி|nausea|jee machlana|ji machlana",
    loose: "loose motion|loose motions|loose stool|loose stools|diarrhoea|diarrhea|dast|दस्त|लूज मोशन|bedhi|பேதி",
    breathless: "breathless|breathlessness|shortness of breath|saans phool|saans phoolti|saans phulti|saans lene mein|सांस फूल|सांस फूलती|moochu thinaral|மூச்சு",
    dizzy: "dizzy|dizziness|giddiness|chakkar|चक्कर|thalai suthudhu|தலை சுத்து",
    itching: "itch|itching|itchy|khujli|खुजली|arippu|அரிப்பு",
    headache: "headache|headaches|sar dard|sir dard|sar mein dard|sir mein dard|सर दर्द|सिर दर्द|सर में दर्द|सिर में दर्द|thalai vali|தலைவலி|தலை வலி",
    chest: "chest pain|chhaati mein dard|chhati mein dard|seene mein dard|छाती में दर्द|सीने में दर्द|nenju vali|நெஞ்சு வலி",
    stomach: "stomach pain|stomach ache|abdominal pain|abdomen pain|pet dard|pet mein dard|पेट दर्द|पेट में दर्द|vayiru vali|vayithu vali|வயிற்று வலி",
    throat: "sore throat|throat pain|gala kharab|gale mein dard|gale mein kharash|गला खराब|गले में दर्द|thondai vali|தொண்டை வலி",
    swelling: "swelling|swollen|sujan|soojan|सूजन|veekkam|வீக்கம்",
    weak: "weakness|kamzori|kamjori|कमजोरी|thakaan|thakan|थकान|tiredness|fatigue|sorvu|சோர்வு",
    acidity: "acidity|heartburn|acid reflux|seene mein jalan|एसिडिटी|जलन",
    constipation: "constipation|kabz|qabz|कब्ज|malachikkal|மலச்சிக்கல்",
    burn: "burning|jalan|जलन|erichal|எரிச்சல்",
    sleep: "neend nahi|nind nahi|sleepless|sleeplessness|insomnia|not sleeping|can't sleep|नींद नहीं|thookam illa|தூக்கம் இல்ல",
    nose: "runny nose|blocked nose|naak bah|naak band|naak beh|नाक बह|नाक बंद|sardi|zukam|jukam|jukham|सर्दी|जुकाम|mookku ozhugudhu|சளி|sali",
    body: "body ache|bodyache|body pain|badan dard|badan toot|बदन दर्द|बदन टूट|udambu vali|உடம்பு வலி",
    skin: "pimple|pimples|acne|muhase|मुंहासे|ringworm|daad|दाद",
    numb: "numb|numbness|tingling|sunn|jhanjhanahat|सुन्न|झुनझुनी|marathu|மரத்து",
    wound: "wound|ghaav|ghav|chhala|blister|pus|घाव|छाला|मवाद|punn|புண்",
    joint: "knee pain|back pain|neck pain|shoulder pain|joint pain|leg pain|ghutne mein dard|ghutno mein dard|kamar dard|kamar mein dard|gardan mein dard|kandhe mein dard|pair mein dard|घुटने में दर्द|घुटनों में दर्द|कमर दर्द|कमर में दर्द|muttu vali|mootu vali|idhuppu vali|முட்டு வலி|மூட்டு வலி|இடுப்பு வலி",
    periods: "period pain|painful periods|irregular periods|periods mein dard|heavy bleeding|पीरियड्स में दर्द",
    urine: "burning urine|burning urination|peshab mein jalan|पेशाब में जलन",
  }),
  ...group("test", {
    cbc: "cbc|complete blood count|hemogram|सीबीसी|சிபிசி", hba1c: "hba1c|hb a1c|एचबीए1सी", lipid: "lipid|lipid profile|cholesterol test|लिपिड", tsh: "tsh|thyroid test|thyroid profile|t3 t4",
    ecg: "ecg|ekg|ईसीजी|இசிஜி", xray: "x - ray|xray|x ray|एक्स रे|एक्सरे|எக்ஸ்ரே", scan: "ultrasound|usg|sonography|अल्ट्रासाउंड|सोनोग्राफी|mri|ct scan|echo|doppler|endoscopy|ஸ்கேன்",
    chestxray: "cxr|chest x - ray|chest xray", haemoglobin: "hb|haemoglobin|hemoglobin|हीमोग्लोबिन", eyecheck: "eye check|eye test|aankh check|aankhon ki jaanch", sugarchart: "sugar chart|sugar diary|sugar reading", salts: "potassium|sodium|electrolytes|uric acid|calcium test", vitamins: "vitamin d level|vitamin d test|b12 level|ferritin|iron studies", other: "biopsy|mantoux|sputum|pft|spirometry|tmt|stress test|eeg|dexa|pap smear|stool test|stool routine",
    kidneytest: "kft|rft|creatinine|kidney function|renal function|क्रिएटिनिन", livertest: "lft|liver function|sgpt|sgot", urinetest: "urine test|urine routine|urine culture|peshab ki jaanch|यूरिन टेस्ट|यूरिन",
    bloodtest: "blood test|blood tests|khoon ki jaanch|blood culture|खून की जांच|ரத்த பரிசோதனை|ratha parisodhanai", infection: "ns1|dengue|malaria|widal|typhoid|crp|esr|डेंगू|मलेरिया|டெங்கு|மலேரியா", psa: "psa",
    sugartest: "fasting sugar|sugar test|pp sugar|ppbs|fbs|rbs|शुगर टेस्ट",
  }),
  ...group("sign", {
    bp: "bp \\d+|blood pressure \\d+|बीपी \\d+", pulse: "pulse \\d+|heart rate \\d+|पल्स \\d+", oxygen: "spo2 \\d+|spo 2 \\d+|saturation \\d+|oxygen \\d+", temperature: "temperature \\d+|temp \\d+|temperature is \\d+",
    wheeze: "wheeze|wheezing|crepts|crepitations|rhonchi", chestclear: "chest clear|chest is clear|lungs clear|lungs are clear", tender: "tender|tenderness|guarding",
  }),
];

const NEG = "nahi|nahin|nahee|na|no|not|none|नहीं|नही|न|illa|illai|ille|இல்ல|இல்லை|never|absent|denies|without|clear";
/** Where the words name something in the list. */
export const conceptsIn = (text: string): { concept: Concept; at: RegExpExecArray }[] => {
  const words = plain(text);
  return CONCEPTS.flatMap((concept) => {
    const at = find(words, concept.words);
    return at ? [{ concept, at }] : [];
  });
};

/** Somebody says she is pregnant. A question, an "if" or a "no" doesn't count. */
export function saysPregnant(text: string): boolean {
  return text.split(/(?<=[.?!।\n])\s/).some((s) => {
    const words = plain(s);
    return !/[?？]\s*$/.test(s) && !!find(words, CONCEPTS.find((c) => c.id === "pregnancy")!.words) && !find(words, `${NEG}|agar|if|kya|koi|planning|plan|अगर|क्या|avoid in|not in`);
  });
}

/** "Bukhar nahi hai, khansi hai" says no to the fever and not to the cough. */
export function saidNo(said: string, text: string): boolean {
  const words = plain(said);
  return conceptsIn(text).some(({ concept }) => {
    const at = find(words, concept.words);
    if (!at) return false;
    // Up to three words on, or straight before, and never past the next thing named.
    const after = words.slice(at.index + at[0].length).trim().split(" ").slice(0, 4);
    const next = after.findIndex((_, i) => conceptsIn(after.slice(i).join(" ")).some((x) => x.concept.id !== concept.id && x.at.index <= 1));
    const near = ` ${after.slice(0, next < 0 ? 3 : next).join(" ")} `;
    const before = ` ${words.slice(0, at.index).trim().split(" ").slice(-2).join(" ")} `;
    return !!find(near, NEG) || !!find(before, "no|not|denies|without|never|koi");
  });
}
