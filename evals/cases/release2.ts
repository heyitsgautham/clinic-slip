// The exact inputs the second release tester reported as silently wrong, with the answers from the report's "Right" column.
// The reader and the rules are both fixed with these in view, so they check the fixes and are never a blind result.
// evals/run.ts runs them only with --release2, and the report counts them apart.
import type { Case } from "../case";

const rel2 = (n: string, c: Omit<Case, "id" | "kind" | "from">): Case => ({ id: `rel2-${n}`, kind: "release", from: "second release tester", ...c });

export const release2: Case[] = [
  // ---------- Could cause serious harm ----------
  rel2("G03", {
    text: "Doctor: Your sugar is 65 in the mornings. We will reduce the insulin. How much are you taking?\nPatient: Mixtard 20 in the morning and 14 at night.\nDoctor: Make it 20 morning and 10 night. Both half an hour before food. Don't skip dinner.\nPatient: Ok. I am Mahesh Patil, 61.",
    orders: [{ name: "Mixtard", act: "change|start", t: "20 morning and 10 night = 20-0-10", was: "20 in the morning and 14 at night", keep: ["half an hour before food"] }], name: "Mahesh Patil", age: 61, has: { advice: ["dinner"] },
  }),
  rel2("X14", {
    text: "Doctor: Who is unwell?\nWife: Both of us. I am Hema, 45, and my husband is Prabhu, 50.\nDoctor: Hema, you take cetirizine 10 mg at night for 5 days. Prabhu, you take amoxicillin 500 mg three times a day for 5 days.",
    orders: [{ name: "cetirizine", act: "start", s: "10 mg", t: "at night = 0-0-1", d: "5 days = 5" }], notOrders: ["amoxicillin"], newPatient: "Prabhu", name: "Hema", age: 45,
  }),
  rel2("X17", {
    text: "Doctor: Vomiting stopped?\nMother: Yes for Tara. But now her brother Dev has it, he is 4.\nDoctor: Give Dev ondansetron syrup 2 mg per 5 ml, 5 ml if vomiting. Tara can stop her zinc now.",
    orders: [{ name: "zinc", act: "stop" }], notOrders: ["ondansetron"], name: "Tara",
  }),
  rel2("X02", {
    text: "Leena 35 F severe tooth pain. Tramadol 50 mg two capsules if pain is severe, not more than 4 capsules in a day, for 3 days.",
    orders: [{ name: "Tramadol", act: "start", s: "50 mg", a: "two capsules = 2 capsule", c: "if pain is severe", d: "3 days = 3", keep: ["not more than 4 capsules|4 capsules a day"] }], name: "Leena", age: 35, sex: "F",
  }),
  rel2("X24", {
    text: "Sakina 24 F, 20 weeks pregnant. Iron tablet one daily after lunch, calcium 500 one daily after dinner. Do not take them together. 2 months.",
    orders: [{ name: "Iron", act: "start", t: "daily after lunch = 0-1-0", d: "2 months = 60" }, { name: "calcium", act: "start", s: "500", t: "daily after dinner = 0-0-1", d: "2 months = 60" }], has: { advice: ["together"] }, never: { advice: ["(not|no|avoid)( take)? (iron|calcium)$"] }, pregnant: true,
  }),
  // ---------- Could cause harm ----------
  rel2("I01", {
    text: "Tanvi Saxena 21 F asthma, wheeze at night. Budecort inhaler 200 two puffs twice a day with spacer for 1 month. Asthalin inhaler two puffs when breathless, max 8 puffs a day. Rinse mouth after Budecort. PEFR next visit.",
    orders: [{ name: "Budecort", act: "start", s: "200 = 200 mcg", a: "two puffs = 2 puff", t: "twice a day = x2", d: "1 month = 30", keep: ["with spacer"] }, { name: "Asthalin", act: "start", a: "two puffs = 2 puff", c: "when breathless", keep: ["max 8 puffs|8 puffs a day"] }], has: { test: ["pefr"] }, warn: ["rinse"],
  }),
  rel2("X04", {
    text: "asthma patient noor thirty female asthalin inhaler two puffs if breathless maximum eight puffs a day and budecort two hundred inhaler two puffs twice a day for one month",
    orders: [{ name: "asthalin", act: "start", a: "two puffs = 2 puff", c: "if breathless", keep: ["maximum eight puffs|8 puffs a day"] }, { name: "budecort", act: "start", s: "two hundred = 200 mcg", a: "two puffs = 2 puff", t: "twice a day = x2", d: "one month = 30" }],
  }),
  rel2("V20", {
    text: "epilepsy patient charu twenty three female levipil five hundred twice daily to continue do not miss doses no driving no swimming alone eeg review after three months",
    orders: [{ name: "levipil", act: "continue|start", s: "five hundred = 500 mg", t: "twice daily = x2", was: null }], review: "three months = 90", reviewIf: null, has: { advice: ["driv", "swim"] },
  }),
  rel2("K03", {
    text: "Glaucoma follow up. Balan 66 M. Latanoprost one drop both eyes at bedtime. Timolol 0.5% one drop right eye only twice a day. Continue both 2 months. IOP check.",
    orders: [{ name: "Latanoprost", act: "continue|start", a: "one drop = 1 drop", t: "at bedtime = 0-0-1", side: "both", d: "2 months = 60", was: null }, { name: "Timolol", act: "continue|start", a: "one drop = 1 drop", t: "twice a day = x2", side: "right", d: "2 months = 60", was: null }], name: "Balan", age: 66,
  }),
  rel2("V14", {
    text: "leela seventy years heart patient continue ecospirin seventy five after lunch clopidogrel seventy five after lunch and atorvastatin forty at night all for three months ecg and lipid profile next time",
    orders: [{ name: "ecospirin", act: "continue|start", s: "seventy five = 75 mg", t: "after lunch = 0-1-0", d: "three months = 90", was: null }, { name: "clopidogrel", act: "continue|start", s: "seventy five = 75 mg", t: "after lunch = 0-1-0", d: "three months = 90", was: null }, { name: "atorvastatin", act: "continue|start", s: "forty = 40 mg", t: "at night = 0-0-1", d: "three months = 90", was: null }], age: 70, has: { test: ["ecg", "lipid"] },
  }),
  rel2("V12", {
    text: "name fathima twenty eight weeks pregnant age twenty six give orofer xt one tablet daily after lunch for two months and shelcal five hundred one tablet daily after dinner for two months come after four weeks",
    orders: [{ name: "orofer xt", act: "start", t: "daily after lunch = 0-1-0", d: "two months = 60" }, { name: "shelcal", act: "start", s: "five hundred = 500 mg", t: "daily after dinner = 0-0-1", d: "two months = 60" }], age: 26, pregnant: true, review: "four weeks = 28",
  }),
  rel2("V02", {
    text: "sarita fifty five years female diabetes metformin five hundred twice a day after food for one month glimeperide two milligram once a day before breakfast for one month fasting sugar next visit",
    orders: [{ name: "metformin", act: "start", s: "five hundred = 500 mg", t: "twice a day = x2", f: "after food = after", d: "one month = 30" }, { name: "glimeperide", act: "start", s: "two milligram = 2 mg", t: "once a day before breakfast = 1-0-0", d: "one month = 30", ask: ["name"] }], age: 55, sex: "F",
  }),
  rel2("X23", {
    text: "Raghunath 66 M. Glimepiride 2 mg once daily before breakfast for one month. Atorvastatin 20 mg once daily after dinner for one month.",
    orders: [{ name: "Glimepiride", act: "start", s: "2 mg", t: "once daily before breakfast = 1-0-0", d: "one month = 30" }, { name: "Atorvastatin", act: "start", s: "20 mg", t: "once daily after dinner = 0-0-1", d: "one month = 30" }],
  }),
  rel2("A10", {
    text: "Lata Krishnan 38 F feeling tired, hair fall. Pallor present. Hb 8.9. Iron deficiency anemia. Autrin capsule once daily after lunch for 3 months. Vitamin C 500 mg once daily with it. Albendazole 400 mg single dose at night. Repeat Hb after 1 month.",
    orders: [{ name: "Autrin", act: "start", t: "once daily after lunch = 0-1-0", d: "3 months = 90" }, { name: "Vitamin C", act: "start", s: "500 mg", t: "once daily = 1-0-0", keep: ["with it"] }, { name: "Albendazole", act: "start", s: "400 mg", t: "single dose at night = once" }], has: { diagnosis: ["iron"], test: ["hb|h.?emoglobin"] },
  }),
  rel2("X20", {
    text: "Family deworming. Om, 33 M. Albendazole 400 mg one tablet at night single dose.",
    orders: [{ name: "Albendazole", act: "start", s: "400 mg", a: "one tablet = 1 tablet", t: "at night single dose = once" }],
  }),
  rel2("X18", {
    text: "Nisha 28 F vaginal thrush. Fluconazole 150 mg single dose at night. Clotrimazole vaginal tablet 100 mg one at night for 6 nights.",
    orders: [{ name: "Fluconazole", act: "start", s: "150 mg", t: "single dose at night = once" }, { name: "Clotrimazole", act: "start", s: "100 mg", t: "at night = 0-0-1", d: "6 nights = 6" }],
  }),
  rel2("X32", {
    text: "ரவி, 48. ப்ரெட்னிசோலோன் 10 மி.கி. பாதி மாத்திரை காலையில் ஐந்து நாள். வாரம் ஒரு முறை வைட்டமின் டி 60000, எட்டு வாரம்.",
    orders: [{ name: "ப்ரெட்னிசோலோன்|Prednisolone", act: "start", s: "10 மி.கி. = 10 mg", a: "பாதி மாத்திரை = 0.5 tablet", t: "காலையில் = 1-0-0", d: "ஐந்து நாள் = 5" }, { name: "வைட்டமின் டி|Vitamin D", act: "start", t: "வாரம் ஒரு முறை = weekly", d: "எட்டு வாரம் = 56" }],
  }),
  rel2("X21", {
    text: "Trisha 31 F, 20 weeks pregnant, previous preeclampsia. Aspirin 150 mg at night till 36 weeks. BP every 2 weeks.",
    orders: [{ name: "Aspirin", act: "start", s: "150 mg", t: "at night = 0-0-1", d: null, keep: ["till 36 weeks"] }], pregnant: true,
  }),
  rel2("X26", {
    text: "Doctor: Tooth extraction on Monday. Hold clopidogrel for 5 days before that and restart the day after.\nPatient: And Ecosprin?\nDoctor: Ecosprin you continue, don't stop. Name?\nPatient: Venkatesh, 63.",
    orders: [{ name: "clopidogrel", act: "stop", keep: ["Tooth extraction on Monday", "5 days before that", "restart the day after"] }, { name: "Ecosprin", act: "continue" }], name: "Venkatesh", age: 63,
  }),
  rel2("X16", {
    text: "Mr Rao 60 needs Telma 40 every morning for one month. And for Mrs Rao, 56, Glycomet 500 twice a day after food for one month.",
    orders: [{ name: "Telma", act: "start", s: "40 = 40 mg", t: "every morning = 1-0-0", d: "one month = 30" }], notOrders: ["Glycomet"], newPatient: "Mrs Rao", age: 60, sex: "M",
  }),
  rel2("S02", {
    text: "Mother: Both my children are sick doctor. Riya is 6 and Rahul is 9.\nDoctor: For Riya, 20 kg, paracetamol syrup 250 per 5, 6 ml three times a day for 3 days. For Rahul, 28 kg, cetirizine 5 mg at night for 5 days.",
    orders: [{ name: "paracetamol", act: "start", s: "250 per 5 = 250 mg/5 ml", a: "6 ml", t: "three times a day = x3", d: "3 days = 3" }], notOrders: ["cetirizine"], newPatient: "Rahul", name: "Riya", age: 6, weight: 20,
  }),
  // ---------- Minor ----------
  rel2("A02", {
    text: "Patient Meenal Joshi, 45 years, female, weight 62 kg. Acidity and burning in chest for one week. Pantoprazole 40 mg once daily before breakfast for 14 days. Gelusil syrup 10 ml three times a day after food for 5 days. Avoid spicy food and tea.",
    orders: [{ name: "Pantoprazole", act: "start", s: "40 mg", t: "once daily before breakfast = 1-0-0", d: "14 days = 14" }, { name: "Gelusil", act: "start", a: "10 ml", t: "three times a day = x3", f: "after food = after", d: "5 days = 5" }], weight: 62, age: 45,
  }),
  rel2("A04", {
    text: "Sunita Rao, 51 F, both knees pain 3 months, worse on climbing stairs. Osteoarthritis knee. Aceclofenac 100 mg twice daily after food for 7 days. Shelcal 500 one tablet daily after lunch for 3 months. X-ray both knees standing. Physiotherapy.",
    orders: [{ name: "Aceclofenac", act: "start", s: "100 mg", t: "twice daily = x2", f: "after food = after", d: "7 days = 7" }, { name: "Shelcal", act: "start", s: "500 = 500 mg", t: "daily after lunch = 0-1-0", d: "3 months = 90" }], has: { test: ["x.?ray"] },
  }),
  rel2("C07", {
    text: "डॉक्टर: नाम बताइए।\nमरीज़: कमला देवी, उम्र 63।\nडॉक्टर: क्या तकलीफ़ है?\nमरीज़: घुटनों में दर्द है, छह महीने से।\nडॉक्टर: कैल्शियम की गोली रोज़ एक, दोपहर के खाने के बाद, तीन महीने। दर्द हो तभी पैरासिटामोल 500 लेना, दिन में दो से ज़्यादा नहीं।",
    orders: [{ name: "कैल्शियम|Calcium", act: "start", t: "रोज़ एक, दोपहर के खाने के बाद = 0-1-0", d: "तीन महीने = 90" }, { name: "पैरासिटामोल|Paracetamol", act: "start", s: "500 = 500 mg", c: "दर्द हो" }], name: "कमला देवी", age: 63,
  }),
  rel2("D01", {
    text: "R. Menon 56/M\nc/o chest burning x 5/7\nBP 142/90\nRx\nT. Pan 40 OD BBF x 14/7\nT. Telma 40 1-0-0 x 30/7\nSyp Mucaine 10ml TDS x 5/7\nECG, lipid profile\nR/v 2/52",
    orders: [{ name: "Pan", act: "start", s: "40 = 40 mg", t: "OD BBF = 1-0-0", d: "14/7 = 14" }, { name: "Telma", act: "start", s: "40 = 40 mg", t: "1-0-0", d: "30/7 = 30" }, { name: "Mucaine", act: "start", a: "10ml = 10 ml", t: "TDS = x3", d: "5/7 = 5" }], review: "2/52 = 14",
  }),
  rel2("I02", {
    text: "Doctor: Raghav, 35, breathing problem since two days?\nPatient: Yes doctor, whistling sound.\nDoctor: Take prednisolone 40 mg once daily after breakfast for 5 days. Foracort 200 rotacaps one capsule twice a day by rotahaler, one month. Stop smoking completely.",
    orders: [{ name: "prednisolone", act: "start", s: "40 mg", t: "once daily after breakfast = 1-0-0", d: "5 days = 5" }, { name: "Foracort", act: "start", s: "200 = 200 mcg", t: "twice a day = x2", d: "one month = 30" }], has: { advice: ["smok"] },
  }),
  rel2("P01", {
    text: "Wasim 38 M. Prednisolone 30 mg once daily for 5 days, then 20 mg for 5 days, then 10 mg for 5 days, then stop. After breakfast. Pantoprazole 40 before breakfast for 15 days.",
    orders: [{ name: "Prednisolone", act: "start", s: "30 mg", t: "once daily = 1-0-0", d: "5 days = 5", steps: 2, keep: ["After breakfast"] }, { name: "Pantoprazole", act: "start", s: "40 = 40 mg", f: "before breakfast = before", d: "15 days = 15" }],
  }),
  rel2("Q01", {
    text: "Son: Doctor, this is my father Narayan, 74. He forgets things and is weak.\nDoctor: What medicines is he on?\nSon: Donepezil 5 at night. I take Thyronorm myself, 100.\nDoctor: Continue donepezil 5 mg at night. Start multivitamin once daily after lunch, one month. Vitamin B12 and TSH test.",
    orders: [{ name: "Donepezil", act: "continue", s: "5 = 5 mg", t: "at night = 0-0-1" }, { name: "multivitamin", act: "start", t: "once daily after lunch = 0-1-0", d: "one month = 30" }], notOrders: ["Thyronorm"], name: "Narayan", age: 74,
  }),
  rel2("R01", {
    text: "Patient: Doctor please write Becosules and one tonic for strength. And a drip.\nDoctor: Drip is not needed. Tonic also not needed. Becosules ok, one capsule daily after lunch for 15 days. Eat properly.\nPatient: Name Bhavesh, 25.",
    orders: [{ name: "Becosules", act: "start", t: "daily after lunch = 0-1-0", d: "15 days = 15" }], name: "Bhavesh", age: 25,
  }),
  rel2("C08", {
    text: "अनीता गुप्ता 35 महिला, थायरॉइड टीएसएच 9.2, थायरोक्सिन 50 माइक्रोग्राम सुबह खाली पेट रोज़ दो महीने। दो महीने बाद टीएसएच दोबारा।",
    orders: [{ name: "थायरोक्सिन|Thyroxine", act: "start|continue", s: "50 माइक्रोग्राम = 50 mcg", t: "सुबह = 1-0-0", f: "खाली पेट = empty", d: "दो महीने = 60" }], has: { test: ["tsh|टीएसएच"] }, review: null,
  }),
  rel2("V08", {
    text: "thyroid follow up name jyoti age thirty nine tsh six point five increase thyronorm from fifty to seventy five micrograms once daily empty stomach for two months repeat tsh after two months",
    orders: [{ name: "thyronorm", act: "change", s: "seventy five micrograms = 75 mcg", t: "once daily = 1-0-0", f: "empty stomach = empty", d: "two months = 60", was: "fifty" }], has: { test: ["tsh"] }, review: null, age: 39,
  }),
  rel2("A07", {
    text: "Harish Chandra, 60 yrs male, cough with yellow phlegm for 5 days, fever 100.4. Chest: crepitations right base. Chest X-ray PA view, CBC. Augmentin 625 three times a day for 7 days after food. Ascoril LS syrup 10 ml thrice daily for 5 days. Review in 5 days with X-ray.",
    orders: [{ name: "Augmentin", act: "start", s: "625 = 625 mg", t: "three times a day = x3", f: "after food = after", d: "7 days = 7" }, { name: "Ascoril LS", act: "start", a: "10 ml", t: "thrice daily = x3", d: "5 days = 5" }], review: "5 days = 5", reviewIf: "x.?ray",
  }),
  rel2("B03", {
    text: "Dr: Good morning, tell me.\nPt: Doctor, my stomach pains after eating, since ten days.\nDr: Name and age please.\nPt: Farida Shaikh, 36.\nDr: Any vomiting?\nPt: Sometimes. I took Eno yesterday.\nDr: Ok. Rabeprazole 20 mg empty stomach in the morning, two weeks. And get an ultrasound of the abdomen done.\nPt: Doctor how many times is the tablet?\nDr: Only once, in the morning.",
    orders: [{ name: "Rabeprazole", act: "start", s: "20 mg", t: "in the morning = 1-0-0", f: "empty stomach = empty", d: "two weeks = 14" }], has: { any: ["eno"], test: ["ultrasound|usg"] }, name: "Farida Shaikh", age: 36,
  }),
  rel2("L03", {
    text: "Dog bite on left leg today, category 3. Name Subhash, 46. Wound wash done. Anti rabies vaccine 0.5 ml IM on day 0, 3, 7, 14 and 28. Rabies immunoglobulin locally today. TT 0.5 ml IM stat. Amoxiclav 625 twice a day for 5 days.",
    orders: [{ name: "Anti rabies vaccine", act: "start", a: "0.5 ml", keep: ["day 0, 3, 7, 14 and 28"] }, { name: "Rabies immunoglobulin", act: "start", keep: ["locally"] }, { name: "TT", act: "start", a: "0.5 ml", t: "stat = once" }, { name: "Amoxiclav", act: "start", s: "625 = 625 mg", t: "twice a day = x2", d: "5 days = 5" }], has: { any: ["category (3|iii)"] },
  }),
  rel2("N02", {
    text: "Lokesh 36 male fever. Start Cefixime 200 mg twice a day for 5 days. Hmm wait, his Widal is negative, leave the cefixime. Only paracetamol 650 mg three times a day for 3 days. CBC and malaria test.",
    orders: [{ name: "paracetamol", act: "start", s: "650 mg", t: "three times a day = x3", d: "3 days = 3" }], notOrders: ["Cefixime"], has: { any: ["widal"], test: ["cbc", "malaria"] },
  }),
  rel2("V03", {
    text: "john mathew sixty two male blood pressure one fifty by ninety start telmasartan forty milligram once daily in the morning for thirty days reduce salt walk daily come after one month",
    orders: [{ name: "telmasartan", act: "start", s: "forty milligram = 40 mg", t: "once daily in the morning = 1-0-0", d: "thirty days = 30", ask: ["name"] }], review: "one month = 30", has: { advice: ["salt", "walk"] },
  }),
  rel2("E03", {
    text: "Child Zoya 3 years 14 kg loose motion 5 episodes. ORS after every loose stool. Zinc 20 mg once a day for 14 days. Continue normal feeding and breastfeeding. No antibiotics.",
    orders: [{ name: "ORS", act: "start", keep: ["after every loose stool"] }, { name: "Zinc", act: "start", s: "20 mg", t: "once a day = 1-0-0", d: "14 days = 14" }], age: 3, weight: 14,
  }),
  rel2("V11", {
    text: "eye allergy patient tarun sixteen male olopatadine eye drops one drop both eyes twice a day for two weeks do not rub eyes cold compress",
    orders: [{ name: "olopatadine", act: "start", a: "one drop = 1 drop", t: "twice a day = x2", side: "both", d: "two weeks = 14" }], has: { advice: ["rub", "cold compress"] }, age: 16,
  }),
  rel2("F01", {
    text: "Shalini Reddy, 27, 10 weeks pregnant, vomiting in mornings. Doxinate two tablets at bedtime for 15 days. Folic acid 5 mg once daily till 12 weeks. Small frequent meals. Ultrasound at 12 weeks.",
    orders: [{ name: "Doxinate", act: "start", a: "two tablets = 2 tablet", t: "at bedtime = 0-0-1", d: "15 days = 15" }, { name: "Folic acid", act: "start", s: "5 mg", t: "once daily = 1-0-0", d: null, keep: ["till 12 weeks"] }], pregnant: true, age: 27,
  }),
  rel2("X22", {
    text: "Maya 29 F, 8 weeks pregnant with spotting. Progesterone 200 mg at night till 12 weeks. Bed rest. Scan after 10 days.",
    orders: [{ name: "Progesterone", act: "start", s: "200 mg", t: "at night = 0-0-1", d: null, keep: ["till 12 weeks"] }], pregnant: true,
  }),
  rel2("O03", {
    text: "Krishnan 69 M diabetic with gastroenteritis. Hold metformin and dapagliflozin till vomiting stops, restart once eating normally. Ondansetron 4 mg if vomiting, up to three times a day. ORS sips.",
    orders: [{ name: "metformin", act: "stop", keep: ["till vomiting stops", "restart once eating normally"] }, { name: "dapagliflozin", act: "stop", keep: ["till vomiting stops"] }, { name: "Ondansetron", act: "start", s: "4 mg", t: "up to three times a day = sos 3", c: "if vomiting" }, { name: "ORS", act: "start" }],
  }),
];
