// Written after the release test came back no-go. The faults are the tester's, the sentences here are not.
// Their exact sentences are in release.ts, which is run once at the end and reported apart.
// In pairs: the first of each kind is for tuning and the second is held back.
import type { Case } from "../case";

const DOSE = "The schedule here is written to be awkward, and nobody medical has checked it.";
const own = (id: string, kind: Case["kind"], c: Omit<Case, "id" | "kind" | "from">): Case => ({ id: `r4-${id}`, kind, from: "round 4", ...c });

export const round4: Case[] = [
  // ---------- "Olmin 20 daily" is an order ----------
  own("two-daily", "plain-order", {
    text: "Manohar 63 M BP. Olmin 20 daily. Cilacar 10 daily. Two months. Less salt.",
    orders: [
      { name: "Olmin", act: "start", s: "20 = 20 mg", t: "daily = 1-0-0", d: "Two months = 60" },
      { name: "Cilacar", act: "start", s: "10 = 10 mg", t: "daily = 1-0-0", d: "Two months = 60" },
    ],
    has: { advice: ["salt"] },
  }),
  own("three-daily", "plain-order", {
    text: "Atorva 10 daily, Clopilet 75 daily, Shelcal 500 daily. Review after one month.",
    orders: [
      { name: "Atorva", act: "start", s: "10 = 10 mg", t: "daily = 1-0-0" },
      { name: "Clopilet", act: "start", s: "75 = 75 mg", t: "daily = 1-0-0" },
      { name: "Shelcal", act: "start", s: "500 = 500 mg", t: "daily = 1-0-0" },
    ],
    review: "one month = 30",
  }),
  own("one-morning", "plain-order", {
    text: "Stamlo 5 one morning 1 month. Rantac 150 before dinner 10 days.",
    orders: [
      { name: "Stamlo", act: "start", s: "5 = 5 mg", t: "morning = 1-0-0", d: "1 month = 30" },
      { name: "Rantac", act: "start", s: "150 = 150 mg", f: "before dinner = before", d: "10 days = 10" },
    ],
  }),
  own("daily-and-alternate", "plain-order", {
    text: "Pushpa 58 F. Losar 50 daily morning. Lasix 20 alternate days. One month. Weigh yourself every Sunday.",
    orders: [
      { name: "Losar", act: "start", s: "50 = 50 mg", t: "daily morning = 1-0-0", d: "One month = 30" },
      { name: "Lasix", act: "start", s: "20 = 20 mg", t: "alternate days = alternate", d: "One month = 30" },
    ],
  }),
  own("already-on-two", "plain-order", {
    text: "On Olmin 20 daily and Ecosprin 75 daily for five years. Came with cough 3 days. Grilinctus 10 ml thrice daily 5 days.",
    orders: [{ name: "Grilinctus", act: "start", a: "10 ml", t: "thrice daily = x3", d: "5 days = 5" }],
    taking: ["Olmin", "Ecosprin"],
    has: { complaint: ["cough.*3 days"] },
  }),
  own("takes-amlong", "plain-order", {
    text: "BP patient, takes Amlong 5 daily. Fever since yesterday. Calpol 650 TDS 3 days.",
    orders: [{ name: "Calpol", act: "start", s: "650 = 650 mg", t: "TDS = x3", d: "3 days = 3" }],
    taking: ["Amlong"],
    has: { complaint: ["fever"] },
  }),
  own("roz-subah", "plain-order", {
    text: "Concor 5 roz subah. Rozavel 10 roz raat. Ek mahina. Tel ghee kam.",
    orders: [
      { name: "Concor", act: "start", s: "5 = 5 mg", t: "roz subah = 1-0-0", d: "Ek mahina = 30" },
      { name: "Rozavel", act: "start", s: "10 = 10 mg", t: "roz raat = 0-0-1", d: "Ek mahina = 30" },
    ],
  }),
  own("answer-then-order", "plain-order", {
    text: ["Kaunsi dawai chal rahi hai?", "Stamlo 5 roz subah", "Achha. Eltroxin 25 roz khaali pet, do mahine."],
    orders: [{ name: "Eltroxin", act: "start", s: "25 = 25 mcg", t: "roz = 1-0-0", f: "khaali pet = empty", d: "do mahine = 60" }],
    taking: ["Stamlo"],
  }),

  // ---------- Two strengths at two times ----------
  own("fifty-hundred", "two-strengths", {
    text: "Farhan 22 M epilepsy. Lamitor 50 morning, 100 night. Two months.",
    orders: [{ name: "Lamitor", act: "start", s: "50 = 50 mg", d: "Two months = 60", keep: ["100 night"] }],
    medical: DOSE,
  }),
  own("valparin-hindi", "two-strengths", {
    text: "Valparin 300 subah aur 500 raat ko, do mahine. Gaadi nahi chalani.",
    orders: [{ name: "Valparin", act: "start", s: "300 = 300 mg", d: "do mahine = 60", keep: ["500 raat ko"] }],
    medical: DOSE,
  }),
  own("after-lunch-bedtime", "two-strengths", {
    text: "Pregeb 75 after lunch and 150 at bedtime for three weeks.",
    orders: [{ name: "Pregeb", act: "start", s: "75 = 75 mg", d: "three weeks = 21", keep: ["150 at bedtime"] }],
    medical: DOSE,
  }),
  own("medrol-two", "two-strengths", {
    text: "Usha 44 F, asthma. Medrol 8 morning, 4 evening, 5 days. Rinse mouth after the inhaler.",
    orders: [{ name: "Medrol", act: "start", s: "8 = 8 mg", d: "5 days = 5", keep: ["4 evening"] }],
    medical: DOSE,
  }),

  // ---------- A normal dose, then an exception ----------
  own("less-if-low", "exception", {
    text: "Basalog 18 units at bedtime, but if the bedtime sugar is below 110 take only 12.",
    orders: [{ name: "Basalog", act: "start", a: "18 units = 18 unit", t: "at bedtime = 0-0-1", c: null, keep: ["if the bedtime sugar is below 110 take only 12"] }],
    medical: DOSE,
  }),
  own("less-if-small-meal", "exception", {
    text: "Dilip 61 M diabetic. Huminsulin 22 units before breakfast, if sugar is under 100 that morning take 14 only.",
    orders: [{ name: "Huminsulin", act: "start", a: "22 units = 22 unit", c: null, keep: ["if sugar is under 100 that morning take 14 only"] }],
    medical: DOSE,
  }),
  own("leave-it-low-pulse", "exception", {
    text: "Lanoxin 0.25 one daily, leave it on any day your pulse is under 55.",
    orders: [{ name: "Lanoxin", act: "start", s: "0.25 = 0.25 mg", t: "daily = 1-0-0", c: null, keep: ["leave it on any day your pulse is under 55"] }],
    medical: DOSE,
  }),
  own("not-on-low-bp-days", "exception", {
    text: "Concor 5 every morning, miss it on days the BP is below 100. Statix 20 at night.",
    orders: [
      { name: "Concor", act: "start", s: "5 = 5 mg", t: "every morning = 1-0-0", c: null, keep: ["miss it on days the BP is below 100"] },
      { name: "Statix", act: "start", s: "20 = 20 mg", t: "at night = 0-0-1" },
    ],
    medical: DOSE,
  }),
  own("two-if-swollen", "exception", {
    text: "Lasix 40 one in the morning, but if the legs swell more take two that day.",
    orders: [{ name: "Lasix", act: "start", s: "40 = 40 mg", t: "in the morning = 1-0-0", c: null, keep: ["if the legs swell more take two that day"] }],
    medical: DOSE,
  }),
  own("two-if-weight-up", "exception", {
    text: "Tor 10 subah ek. Agar wazan ek hafte mein teen kilo badhe to us din do lena.",
    orders: [{ name: "Tor", act: "start", s: "10 = 10 mg", t: "subah = 1-0-0", c: null, keep: ["Agar wazan ek hafte mein teen kilo badhe to us din do lena"] }],
    weight: null,
    medical: DOSE,
  }),
  own("half-if-dizzy", "exception", {
    text: "Prazopress XL 5 at night, if you feel dizzy on standing take half only.",
    orders: [{ name: "Prazopress XL", act: "start", s: "5 = 5 mg", t: "at night = 0-0-1", c: null, keep: ["if you feel dizzy on standing take half only"] }],
    medical: DOSE,
  }),
  own("less-if-drowsy", "exception", {
    text: "Tryptomer 25 at bedtime, if you are drowsy next morning take 10 only. One month.",
    orders: [{ name: "Tryptomer", act: "start", s: "25 = 25 mg", t: "at bedtime = 0-0-1", d: "One month = 30", c: null, keep: ["if you are drowsy next morning take 10 only"] }],
    medical: DOSE,
  }),
  own("second-one-if", "exception", {
    text: "Perinorm two at night, one in the morning if nausea is still there. Folvite 5 daily.",
    orders: [
      { name: "Perinorm", act: "start", c: null, keep: ["one in the morning if nausea is still there"] },
      { name: "Folvite", act: "start", s: "5 = 5 mg", t: "daily = 1-0-0" },
    ],
    medical: DOSE,
  }),
  own("second-one-if-hindi", "exception", {
    text: "Dulcoflex raat ko do, subah ek agar motion na ho. Paanch din.",
    orders: [{ name: "Dulcoflex", act: "start", c: null, keep: ["subah ek agar motion na ho"] }],
    medical: DOSE,
  }),

  // ---------- One medicine's timing on another ----------
  own("ors-zinc", "borrowed", {
    text: "Loose motions 2 days. ORS, Zinconia 5 ml OD 14 days, Enterogermina BD 5 days.",
    orders: [
      { name: "ORS", act: "start", t: null },
      { name: "Zinconia", act: "start", a: "5 ml", t: "OD = 1-0-0", d: "14 days = 14" },
      { name: "Enterogermina", act: "start", t: "BD = x2", d: "5 days = 5" },
    ],
    has: { complaint: ["loose.*2 days"] },
  }),
  own("lotion-no-time", "borrowed", {
    text: "Itching. Lactocalamine lotion, Cetzine 10 HS 7 days, Atarax 10 SOS.",
    orders: [
      { name: "Lactocalamine", act: "start", t: null, d: null },
      { name: "Cetzine", act: "start", s: "10 = 10 mg", t: "HS = 0-0-1", d: "7 days = 7" },
      { name: "Atarax", act: "start", s: "10 = 10 mg", t: "SOS = sos" },
    ],
    has: { complaint: ["itch"] },
  }),
  own("ors-after-motion", "borrowed", {
    text: "Vomiting and loose motions. ORS after every motion. Domstal 10 mg SOS. Pan 40 OD 5 days.",
    orders: [
      { name: "ORS", act: "start", keep: ["after every motion"] },
      { name: "Domstal", act: "start", s: "10 mg", t: "SOS = sos" },
      { name: "Pan", act: "start", s: "40 = 40 mg", t: "OD = 1-0-0", d: "5 days = 5" },
    ],
  }),
  own("gel-then-sos", "borrowed", {
    text: "Ankle sprain. Volini gel three times a day. Dolo 650 SOS. Limcee 500 daily 10 days.",
    orders: [
      { name: "Volini", act: "start", t: "three times a day = x3" },
      { name: "Dolo", act: "start", s: "650 = 650 mg", t: "SOS = sos" },
      { name: "Limcee", act: "start", s: "500 = 500 mg", t: "daily = 1-0-0", d: "10 days = 10" },
    ],
  }),

  // ---------- Numbers in kilos that are not today's weight ----------
  own("birth-weight", "weight", {
    text: "Baby Anika, birth weight 3.1 kg, now 5 months old, cold since two days. Nasoclear drops 2 drops each nostril four times a day.",
    orders: [{ name: "Nasoclear", act: "start", a: "2 drops = 2 drop", t: "four times a day = x4", keep: ["each nostril"] }],
    weight: null,
    age: 0.42,
  }),
  own("lost-weight", "weight", {
    text: "Joseph 55 M, was 74 kg in June, has lost 6 kg, no appetite. Chest X-ray, CBC.",
    weight: null,
    age: 55,
    has: { test: ["x.?ray", "cbc"] },
  }),
  own("lifting-limit", "weight", {
    text: "Slipped disc. Myospaz one BD 5 days. Do not lift more than 8 kg for a month.",
    orders: [{ name: "Myospaz", act: "start", t: "BD = x2", d: "5 days = 5" }],
    weight: null,
    has: { advice: ["8 kg"] },
  }),
  own("today-and-june", "weight", {
    text: "Weight 64 kg today, was 70 kg in June. Eltroxin 50 every morning empty stomach.",
    orders: [{ name: "Eltroxin", act: "start", s: "50 = 50 mcg", t: "every morning = 1-0-0", f: "empty stomach = empty" }],
    weight: 64,
  }),
  own("gain-warning", "weight", {
    text: "Heart failure. Come at once if you gain 2 kg in a week. Aldactone 25 daily morning 1 month.",
    orders: [{ name: "Aldactone", act: "start", s: "25 = 25 mg", t: "daily morning = 1-0-0", d: "1 month = 30" }],
    weight: null,
    warn: ["2 kg"],
  }),
  own("baby-gained", "weight", {
    text: ["Paida hote waqt do kilo aath sau tha, ab saat mahine ka hai", "Mahine bhar mein aadha kilo badha hai", "Vitamin D drops 1 ml roz"],
    orders: [{ name: "Vitamin D", act: "start", a: "1 ml", t: "roz = 1-0-0" }],
    weight: null,
    stops: true,
    corrected: "The drops come in more than one strength and none was said, so the page is right to stop the print.",
  }),

  // ---------- Two patients ----------
  own("next-patient-name", "new-patient", {
    text: "Kishan 40 M, acidity. Pan 40 before breakfast 10 days. Next patient, Meena Joshi, 33 F. Migraine. Naxdom 500 SOS.",
    orders: [{ name: "Pan", act: "start", s: "40 = 40 mg", f: "before breakfast = before", d: "10 days = 10" }],
    notOrders: ["Naxdom"],
    newPatient: "Meena",
    name: "Kishan",
  }),
  own("next-patient-no-age", "new-patient", {
    text: "Back pain 1 week. Zerodol SP BD 5 days. Next patient, Salma Khan. Cough 4 days. Ascoril 10 ml TDS 5 days.",
    orders: [{ name: "Zerodol SP", act: "start", t: "BD = x2", d: "5 days = 5" }],
    notOrders: ["Ascoril"],
    newPatient: "Salma",
  }),
  own("for-him-for-her", "new-patient", {
    text: "For him, Sunil 49, Stamlo 5 daily one month. For her, Latha 45, Eltroxin 25 daily one month.",
    orders: [{ name: "Stamlo", act: "start", s: "5 = 5 mg", t: "daily = 1-0-0", d: "one month = 30" }],
    notOrders: ["Eltroxin"],
    newPatient: "Latha",
  }),
  own("husband-wife-colon", "new-patient", {
    text: "Husband Rakesh 50, Glycomet 500 BD one month. Wife Sudha 47, Shelcal 500 daily two months.",
    orders: [{ name: "Glycomet", act: "start", s: "500 = 500 mg", t: "BD = x2", d: "one month = 30" }],
    notOrders: ["Shelcal"],
    newPatient: "Sudha",
  }),
  own("father-daughter", "new-patient", {
    text: "Father Olmin 20 daily for one month. Daughter Zyrtec 5 ml at night 5 days.",
    orders: [{ name: "Olmin", act: "start", s: "20 = 20 mg", t: "daily = 1-0-0", d: "one month = 30" }],
    notOrders: ["Zyrtec"],
    newPatient: "Daughter",
  }),
  own("son-mother-hindi", "new-patient", {
    text: "Bete ko Zyrtec 5 ml raat ko paanch din. Mummy ko Pan 40 subah khaali pet das din.",
    orders: [{ name: "Zyrtec", act: "start", a: "5 ml", t: "raat ko = 0-0-1", d: "paanch din = 5" }],
    notOrders: ["Pan"],
    stops: true,
    corrected: "No weight was said for the child, so the page is right to stop the print.",
  }),

  // ---------- Names and sex in Hindi and Tamil script ----------
  own("ramesh-verma", "script-name", { text: "रमेश वर्मा, 52 साल, पुरुष। दो दिन से बुखार। डोलो 650 दिन में तीन बार, तीन दिन।", name: "रमेश वर्मा", age: 52, sex: "M", orders: [{ name: "डोलो|Dolo", act: "start", s: "650 = 650 mg", t: "दिन में तीन बार = x3", d: "तीन दिन = 3" }] }),
  own("sarita-bai", "script-name", { text: "सरिता बाई 47 साल महिला। घुटने में दर्द। शेल्कल 500 रोज़ एक, दो महीने।", name: "सरिता बाई", age: 47, sex: "F", orders: [{ name: "शेल्कल|Shelcal", act: "start", s: "500 = 500 mg", d: "दो महीने = 60" }] }),
  own("murugan", "script-name", { text: "முருகன், 60 வயது, ஆண். இருமல் ஒரு வாரமா. அஸ்கோரில் 10 எம்எல் மூணு வேளை, அஞ்சு நாள்.", name: "முருகன்", age: 60, sex: "M", orders: [{ name: "அஸ்கோரில்|Ascoril", act: "start", a: "10 எம்எல் = 10 ml", d: "அஞ்சு நாள் = 5" }] }),
  own("kavitha", "script-name", { text: "பேர் கவிதா, வயசு 28, பெண். தலைவலி ரெண்டு நாளா. டோலோ 650 வலி இருந்தா மட்டும்.", name: "கவிதா", age: 28, sex: "F", orders: [{ name: "டோலோ|Dolo", act: "start", s: "650 = 650 mg", t: "வலி இருந்தா மட்டும் = sos", c: "வலி இருந்தா" }] }),
  own("naam-anil", "script-name", { text: ["आपका नाम?", "अनिल कुमार", "उम्र?", "चालीस साल", "क्या तकलीफ है?", "पेट में जलन है", "पैन 40 सुबह खाली पेट, दस दिन"], name: "अनिल कुमार", age: 40, orders: [{ name: "पैन|Pan", act: "start", s: "40 = 40 mg", t: "सुबह = 1-0-0", d: "दस दिन = 10" }] }),
  own("naam-geeta", "script-name", { text: "मरीज का नाम गीता है, उम्र 35, औरत। खांसी तीन दिन से। एस्कोरिल दस एमएल तीन बार, पांच दिन।", name: "गीता", age: 35, sex: "F", orders: [{ name: "एस्कोरिल|Ascoril", act: "start", d: "पांच दिन = 5" }] }),

  // ---------- Small words that went missing ----------
  own("gap-between-drops", "small-words", {
    text: "Iotim one drop both eyes twice a day. Travatan one drop both eyes at night. Keep a gap of fifteen minutes between the two.",
    orders: [
      { name: "Iotim", act: "start", a: "one drop = 1 drop", t: "twice a day = x2", side: "both" },
      { name: "Travatan", act: "start", a: "one drop = 1 drop", t: "at night = 0-0-1", side: "both" },
    ],
    warn: ["(fifteen|15).minute"],
    corrected: "\"A 15 minute gap\" is the same as fifteen minutes.",
  }),
  own("spare-at-school", "small-words", {
    text: "Asthma, 8 year old, 24 kg. Seroflo 125 two puffs twice a day with spacer. The class teacher should keep a spare Levolin.",
    orders: [{ name: "Seroflo", act: "start", s: "125 = 125 mcg", a: "two puffs = 2 puff", t: "twice a day = x2", keep: ["with spacer"] }],
    warn: ["teacher"],
  }),
  own("course-of-injections", "small-words", {
    text: "Inj Vitcofol 2 ml IM alternate days five, then weekly four, then once a month.",
    orders: [{ name: "Vitcofol", act: "start", keep: ["weekly four", "once a month"] }],
    medical: DOSE,
  }),
  own("course-of-injections-hindi", "small-words", {
    text: "Inj Neurobion roz ek paanch din, phir hafte mein ek chhe hafte, phir mahine mein ek.",
    orders: [{ name: "Neurobion", act: "start", d: "paanch din = 5", keep: ["chhe hafte|42 days", "mahine mein ek|Once a month"] }],
    medical: DOSE,
    corrected: "It looked for the Hindi words. The page shows the later steps as once a week for 42 days, then once a month.",
  }),
  own("minutes-before-dinner", "small-words", {
    text: "Novomix 14 units twenty minutes before dinner. Weight kam karna hai, roz aadha ghanta chalna hai.",
    orders: [{ name: "Novomix", act: "start", a: "14 units = 14 unit", f: "before dinner = before", keep: ["twenty minutes"] }],
    has: { advice: ["weight|wazan", "walk|chalna"] },
    corrected: "It wanted the four words in one piece. The page shows \"before food\" and beside it \"twenty minutes\".",
  }),
  own("tak-in-hindi", "small-words", {
    text: "ओल्मिन 20 सुबह एक। दो महीने तक। वज़न कम करना है।",
    orders: [{ name: "ओल्मिन|Olmin", act: "start", s: "20 = 20 mg", t: "सुबह = 1-0-0", d: "दो महीने = 60" }],
    has: { advice: ["weight|वज़न"] },
  }),
];
