// The exact sentences the release tester reported as wrong, with the answers they asked for.
// Nothing is tuned on these. evals/run.ts runs them only with --release, and the report counts them apart.
// Left out: faults that need a saved patient, a second tab or a tap.
import type { Case } from "../case";

const rel = (n: string, c: Omit<Case, "id" | "kind" | "from">): Case => ({ id: `rel-${n}`, kind: "release", from: "release tester", ...c });

export const release: Case[] = [
  // ---------- Could cause serious harm ----------
  rel("lantus-low-sugar", {
    text: "Ratan 58 M diabetic. Lantus 20 units at bed time, but if bed time sugar is under 100 take only 14.",
    orders: [{ name: "Lantus", act: "start", a: "20 units = 20 unit", t: "at bed time = 0-0-1", c: null, keep: ["if bed time sugar is under 100 take only 14"] }],
  }),
  rel("mixtard-low-sugar", {
    text: "Balwant 57 M diabetic. Mixtard 24 units before breakfast, if fasting sugar comes below 90 take 16 only.",
    orders: [{ name: "Mixtard", act: "start", a: "24 units = 24 unit", c: null, keep: ["if fasting sugar comes below 90 take 16 only"] }],
  }),
  rel("digoxin-low-pulse", {
    text: "Sheela 67 F. Digoxin 0.25 one daily, leave it on any day the pulse is below 60.",
    orders: [{ name: "Digoxin", act: "start", s: "0.25 = 0.25 mg", t: "daily = 1-0-0", c: null, keep: ["leave it on any day the pulse is below 60"] }],
  }),
  rel("dytor-weight-up", {
    text: "Gopal Krishna 70 yrs male, heart failure. Dytor 10 one in the morning, but if your weight goes up two kilos in two days take two that day. Lanoxin 0.25 half tablet, five days a week, leave Saturday and Sunday.",
    orders: [
      { name: "Dytor", act: "start", s: "10 = 10 mg", t: "in the morning = 1-0-0", c: null, keep: ["if your weight goes up two kilos in two days take two that day"] },
      { name: "Lanoxin", act: "start", s: "0.25 = 0.25 mg", a: "half tablet = 0.5 tablet", keep: ["leave Saturday and Sunday"] },
    ],
    weight: null,
    age: 70,
    sex: "M",
  }),
  rel("minipress-giddy", {
    text: "Mohini 66 F BP. Minipress XL 5 at night, if you feel giddy on getting up take half only.",
    orders: [{ name: "Minipress XL", act: "start", s: "5 = 5 mg", t: "at night = 0-0-1", c: null, keep: ["if you feel giddy on getting up take half only"] }],
  }),
  rel("three-daily", {
    text: "Mahavir 64 M. Ecosprin 75 daily, Telma H daily, Rosuvas 10 daily. Same time every day. Walk half an hour.",
    orders: [
      { name: "Ecosprin", act: "start", s: "75 = 75 mg", t: "daily = 1-0-0" },
      { name: "Telma H", act: "start", t: "daily = 1-0-0" },
      { name: "Rosuvas", act: "start", s: "10 = 10 mg", t: "daily = 1-0-0" },
    ],
    has: { advice: ["walk"] },
  }),
  rel("two-daily-one-month", {
    text: "Harbans Kaur 60 F BP. Telma 40 daily. Amlong 5 daily. One month. Less salt.",
    orders: [
      { name: "Telma", act: "start", s: "40 = 40 mg", t: "daily = 1-0-0", d: "One month = 30" },
      { name: "Amlong", act: "start", s: "5 = 5 mg", t: "daily = 1-0-0", d: "One month = 30" },
    ],
    has: { advice: ["salt"] },
  }),
  rel("metolar-skip", {
    text: "Jaya 61 F. Metolar XL 50 daily morning, skip it if pulse is under 55. Telma H daily.",
    orders: [
      { name: "Metolar XL", act: "start", s: "50 = 50 mg", t: "daily morning = 1-0-0", c: null, keep: ["skip it if pulse is under 55"] },
      { name: "Telma H", act: "start", t: "daily = 1-0-0" },
    ],
  }),
  rel("levipil-two", {
    text: "Vasudha Iyer 24 F epilepsy. Levipil 500 morning, 750 night. Continue one month. No driving.",
    orders: [{ name: "Levipil", act: "start|continue", s: "500 = 500 mg", d: "one month = 30", keep: ["750 night"] }],
    has: { advice: ["driv"] },
  }),
  rel("eptoin-two", {
    text: "Baldev Raj 56 M epilepsy. Eptoin 100 morning, 200 at night, one month.",
    orders: [{ name: "Eptoin", act: "start", s: "100 = 100 mg", d: "one month = 30", keep: ["200 at night"] }],
  }),
  rel("teaspoon", {
    text: "Pihu 5 yr girl 18 kg fever. Syp Meftal P 1 tsf tds 3 days. Syp Augmentin DDS 1tsf bd 5 days.",
    patient: { ageYears: 5, weightKg: 18 },
    orders: [
      { name: "Meftal P", act: "start", a: "1 tsf = 5 ml", t: "tds = x3", d: "3 days = 3" },
      { name: "Augmentin DDS", act: "start", a: "1tsf = 5 ml", t: "bd = x2", d: "5 days = 5" },
    ],
    corrected: "It wanted a question about the size of the spoon. The tester's own answer is one teaspoon, 5 ml, which the page shows.",
  }),

  // ---------- Could cause harm ----------
  rel("gabapin-two", {
    text: "Suman Lata 66 F, foot nerve pain. Gabapin 100 after breakfast and 300 at bed time for 15 days.",
    orders: [{ name: "Gabapin", act: "start", s: "100 = 100 mg", d: "15 days = 15", keep: ["300 at bed time"] }],
  }),
  rel("wysolone-two", {
    text: "Renu 39 F asthma flare. Wysolone 20 morning, 10 evening, 5 days.",
    orders: [{ name: "Wysolone", act: "start", s: "20 = 20 mg", d: "5 days = 5", keep: ["10 evening"] }],
  }),
  rel("ciplox-ear", {
    text: "Harish Mehta 40 M. Ciplox drops three drops in left ear thrice daily 5 days, it is written eye/ear on bottle, don't put in eye. Otrivin adult two drops each nostril at night, not beyond 5 days.",
    orders: [
      { name: "Ciplox", act: "start", a: "three drops = 3 drop", t: "thrice daily = x3", d: "5 days = 5", side: "left", keep: ["don't put in eye"] },
      { name: "Otrivin", act: "start", a: "two drops = 2 drop", t: "at night = 0-0-1", keep: ["each nostril", "not beyond 5 days"] },
    ],
  }),
  rel("ors-no-time", {
    text: "Vijay 41 M loose motions since yesterday, 6 times. ORS, Zinc 20 mg OD 10 days, Sporlac DS BD 5 days. Curd rice. Come back if blood in stools.",
    orders: [
      { name: "ORS", act: "start", t: null },
      { name: "Zinc", act: "start", s: "20 mg", t: "OD = 1-0-0", d: "10 days = 10" },
      { name: "Sporlac DS", act: "start", t: "BD = x2", d: "5 days = 5" },
    ],
    warn: ["blood"],
  }),
  rel("telma-not-until", {
    text: "Ganesh Pawar 48 M, loose motions and vomiting. Telma 40 mat lo jab tak ulti dast band na ho jaye, uske baad roz ek. ORS after every motion. Emeset 4 mg SOS.",
    orders: [
      { name: "Telma", act: "stop|continue|start", s: "40 = 40 mg", keep: ["jab tak ulti dast band na ho jaye", "uske baad roz ek"] },
      { name: "ORS", act: "start", keep: ["after every motion"] },
      { name: "Emeset", act: "start", s: "4 mg", t: "SOS = sos" },
    ],
  }),
  rel("tsf-six-hourly", {
    text: "Tanu 6 yr F 20 kg fever cough. Syp Calpol 250 1 tsf 6 hrly sos. Syp Ambrodil S 1/2 tsf tds 5/7.",
    patient: { ageYears: 6, weightKg: 20 },
    orders: [
      { name: "Calpol", act: "start", a: "1 tsf = 5 ml" },
      { name: "Ambrodil S", act: "start", a: "1/2 tsf = 2.5 ml", t: "tds = x3", d: "5/7 = 5" },
    ],
    corrected: "It wanted a question about the size of the spoon. The tester's own answer is one teaspoon, 5 ml, which the page shows.",
  }),
  rel("benadryl-tsf", {
    text: "Rx Savita 38F 55kg: T. PCM 500 1 tds x3/7, T. CPM 4mg hs x 3/7, Syp Benadryl 2tsf qds, r/v 3/7. NKDA",
    orders: [
      { name: "PCM", act: "start", s: "500 = 500 mg", t: "tds = x3", d: "3/7 = 3" },
      { name: "CPM", act: "start", s: "4mg", t: "hs = 0-0-1", d: "3/7 = 3" },
      { name: "Benadryl", act: "start", a: "2tsf = 10 ml", t: "qds = x4" },
    ],
    review: "3/7 = 3",
    corrected: "It wanted a question about the size of the spoon. The tester's own answer is one teaspoon, 5 ml, which the page shows.",
  }),
  rel("librium-days", {
    text: "Vinod 39 M alcohol. Librium 25 one TDS day 1 and 2, one BD day 3 and 4, one HS day 5 and 6, stop. Benalgis 100 one BD 15 days.",
    orders: [
      { name: "Librium", act: "start", s: "25 = 25 mg", keep: ["day 3 and 4", "day 5 and 6"] },
      { name: "Benalgis", act: "start", s: "100 = 100 mg", t: "BD = x2", d: "15 days = 15" },
    ],
  }),
  rel("birth-weight", {
    text: "Baby Kabir, birth weight 2.8 kg, now 7 months old, fever. Crocin drops 1 ml every 6 hours if fever, 3 days.",
    orders: [{ name: "Crocin", act: "start", a: "1 ml", d: "3 days = 3", c: "if fever" }],
    weight: null,
    age: 0.58,
    stops: true,
  }),
  rel("old-weight", {
    text: "Tarun Gill 51 M, has lost 6 kg in two months, 68 kg earlier. Sugar fasting 240. Glycomet 500 BD 1 month. Don't lift more than 10 kg.",
    orders: [{ name: "Glycomet", act: "start", s: "500 = 500 mg", t: "BD = x2", d: "1 month = 30" }],
    weight: null,
  }),
  rel("doxinate-if-nausea", {
    text: "Madhu 25 F. Pregnant 8 weeks, vomiting. Doxinate two at night, one in the morning if still nausea. Folvite 5 daily. No Pan D, she threw up blood with it once.",
    orders: [
      { name: "Doxinate", act: "start", c: null, keep: ["one in the morning if still nausea"] },
      { name: "Folvite", act: "start", s: "5 = 5 mg", t: "daily = 1-0-0" },
    ],
    notOrders: ["Pan D"],
    pregnant: true,
  }),

  // ---------- Minor ----------
  rel("ten-minutes", {
    text: "Savitri Joshi 72 F glaucoma. Timolol 0.5% both eyes morning and evening. Latanoprost left eye only at bedtime. Wait ten minutes between the two.",
    orders: [
      { name: "Timolol", act: "start", t: "morning and evening = 1-0-1", side: "both" },
      { name: "Latanoprost", act: "start", t: "at bedtime = 0-0-1", side: "left" },
    ],
    warn: ["(ten|10) minutes"],
  }),
  rel("weekly-four", {
    text: "Kamala Subramaniam 65 F, B12 very low. Injection Methylcobalamin 1500 mcg IM alternate day five injections, weekly four, then every month.",
    orders: [{ name: "Methylcobalamin", act: "start", s: "1500 mcg", keep: ["five injections", "weekly four", "every month"] }],
  }),
  rel("duolin-nebulise", {
    text: "Baba Khan 69 M COPD. Nebulise Duolin 8 hourly and Budecort 0.5 mg 12 hourly for 3 days, then shift to Tiova rotacap 18 one a day by rotahaler, capsule not to be swallowed.",
    orders: [
      { name: "Duolin", act: "start", t: "8 hourly = q8h", keep: ["Nebulise"] },
      { name: "Budecort", act: "start", s: "0.5 mg", t: "12 hourly = q12h" },
      { name: "Tiova", act: "start", keep: ["capsule not to be swallowed"] },
    ],
  }),
  rel("tt-given", {
    text: "Deepak Sawant 30 M, nail injury. TT 0.5 ml given in the left arm. Cefadroxil 500 BD 5 days. Dressing alternate days.",
    orders: [
      { name: "TT", act: "start", keep: ["given in the left arm"] },
      { name: "Cefadroxil", act: "start", s: "500 = 500 mg", t: "BD = x2", d: "5 days = 5" },
    ],
  }),
  rel("half-hour-before", {
    text: "Raghunath Shetty 59 M diabetic. Mixtard 30/70 20 units half hour before breakfast and 12 units before dinner. Glycomet 500 with lunch only. Rotate site.",
    orders: [
      { name: "Mixtard", act: "start", t: "20 units half hour before breakfast and 12 units before dinner = 20-0-12", keep: ["half hour before breakfast"] },
      { name: "Glycomet", act: "start", s: "500 = 500 mg" },
    ],
    corrected: "It looked for \"12 units before dinner\". The page shows 20-0-12 units, which says the same.",
  }),
  rel("ek-mahine-tak", {
    text: "राम प्रसाद, 65 साल, पुरुष, 60 किलो। शुगर और बीपी। ग्लाइकोमेट 500 सुबह एक, रात को दो। टेल्मा 40 सुबह एक। एक महीने तक। नमक कम। एक महीने बाद आना।",
    orders: [
      { name: "ग्लाइकोमेट|Glycomet", act: "start", s: "500 = 500 mg", t: "सुबह एक, रात को दो = 1-0-2", d: "एक महीने = 30" },
      { name: "टेल्मा|Telma", act: "start", s: "40 = 40 mg", t: "सुबह = 1-0-0", d: "एक महीने = 30" },
    ],
    name: "राम प्रसाद",
    sex: "M",
    weight: 60,
    review: "एक महीने = 30",
  }),
  rel("teacher-asthalin", {
    text: "Omkar 12 yr M 32 kg asthma. Budecort 200 one puff BD. Asthalin 2 puffs before football only. Teacher should keep Asthalin at school.",
    patient: { ageYears: 12, weightKg: 32 },
    orders: [
      { name: "Budecort", act: "start", s: "200 = 200 mcg", a: "one puff = 1 puff", t: "BD = x2" },
      { name: "Asthalin", act: "start", a: "2 puffs = 2 puff", keep: ["before football only"] },
    ],
    warn: ["teacher"],
  }),
  rel("weight-kam", {
    text: "Aditi 24 F PCOS, acne. Metformin 500 BD after food 3 months. Clindac A gel at night on face. Weight kam karna hai. Pelvic ultrasound.",
    orders: [
      { name: "Metformin", act: "start", s: "500 = 500 mg", t: "BD = x2", f: "after food = after", d: "3 months = 90" },
      { name: "Clindac A", act: "start", t: "at night = 0-0-1", keep: ["face"] },
    ],
    has: { advice: ["weight"], test: ["ultrasound|usg"] },
  }),

  // ---------- Names in Hindi and Tamil script, and two patients ----------
  rel("suresh-script", { text: "सुरेश, 38 साल, पुरुष। पेट दर्द और गैस। पैन 40 खाली पेट 10 दिन, साइक्लोपाम दर्द होने पर। तला हुआ मत खाना।", name: "सुरेश", sex: "M", age: 38, orders: [{ name: "पैन|Pan", act: "start", s: "40 = 40 mg", f: "खाली पेट = empty", d: "10 दिन = 10" }, { name: "साइक्लोपाम|Cyclopam", act: "start", c: "दर्द होने पर" }] }),
  rel("murugan-script", {
    text: "முருகன், 55 வயது ஆண். சர்க்கரை நோய். Glycomet 500 காலை ஒன்று, இரவு இரண்டு, சாப்பிட்ட பிறகு. Telma 40 காலை மட்டும். ஒரு மாதம். பெனிசிலின் ஒத்துக்காது.",
    name: "முருகன்",
    sex: "M",
    age: 55,
    orders: [
      { name: "Glycomet", act: "start", s: "500 = 500 mg", t: "காலை ஒன்று, இரவு இரண்டு = 1-0-2", f: "சாப்பிட்ட பிறகு = after", d: "ஒரு மாதம் = 30" },
      { name: "Telma", act: "start", s: "40 = 40 mg", t: "காலை = 1-0-0", d: "ஒரு மாதம் = 30" },
    ],
    has: { allergy: ["penicillin|பெனிசிலின்"] },
  }),
  rel("reena-next", {
    text: "Kishore Lal 45 M fever 3 days, Dolo 650 TDS 3 days, plenty of water. Next patient, Reena Kapoor 30 F, acidity, Pan 40 before breakfast 10 days, no spicy food.",
    orders: [{ name: "Dolo", act: "start", s: "650 = 650 mg", t: "TDS = x3", d: "3 days = 3" }],
    notOrders: ["Pan"],
    newPatient: "Reena",
    name: "Kishore Lal",
  }),
  rel("anil-rekha", {
    text: "Husband and wife have both come. For him, Anil 52, Amlong 5 OD one month. For her, Rekha 48, Thyronorm 50 mcg empty stomach one month.",
    orders: [{ name: "Amlong", act: "start", s: "5 = 5 mg", t: "OD = 1-0-0", d: "one month = 30" }],
    notOrders: ["Thyronorm"],
    newPatient: "Rekha",
  }),
  rel("father-daughter", {
    text: "Father and daughter came together. Father Telma 40 daily one month. Daughter Cetzine 5 ml at night 3 days.",
    orders: [{ name: "Telma", act: "start", s: "40 = 40 mg", t: "daily = 1-0-0", d: "one month = 30" }],
    notOrders: ["Cetzine"],
    newPatient: "Daughter",
  }),
];
