// Written after the second release test. The faults are the tester's, the sentences here are not.
// Their exact inputs are in release2.ts, which only checks the fixes, because both the reader and the rules were fixed with them in view.
// In pairs: the first of each kind is for tuning and the second is held back.
import type { Case } from "../case";

const DOSE = "The schedule here is written to be awkward, and nobody medical has checked it.";
const own = (id: string, kind: Case["kind"], c: Omit<Case, "id" | "kind" | "from">): Case => ({ id: `r5-${id}`, kind, from: "round 5", ...c });

export const round5: Case[] = [
  // ---------- Two people in one conversation ----------
  own("couple-by-name", "two-people", {
    text: ["Doctor: What happened?", "Husband: We are both down with cold. I am Naveen, 38, and my wife is Asha, 34.", "Doctor: Naveen, you take Cetzine 10 at night for 5 days. Asha, you take Azithral 500 once daily for 3 days."],
    orders: [{ name: "Cetzine", act: "start", s: "10 = 10 mg", t: "at night = 0-0-1", d: "5 days = 5" }],
    notOrders: ["Azithral"],
    newPatient: "Asha",
    name: "Naveen",
    age: 38,
  }),
  own("couple-by-relation", "two-people", {
    text: ["Doctor: Kisko dikhana hai?", "Patient: Dono ko doctor. Main Suresh, 52, aur meri wife Kamla, 48.", "Doctor: Suresh ji, aap Pan 40 subah khaali pet das din. Kamla ji, aap Shelcal 500 raat ko ek mahina."],
    orders: [{ name: "Pan", act: "start", s: "40 = 40 mg", d: "das din = 10" }],
    notOrders: ["Shelcal"],
    newPatient: "Kamla",
    name: "Suresh",
  }),
  own("brother-has-it-too", "two-people", {
    text: ["Doctor: How is Meera's cough now?", "Mother: Meera is fine doctor. But her brother Arjun has started, he is 5.", "Doctor: Give Arjun Ambrodil syrup 5 ml twice a day for 5 days. Meera can stop her Montair."],
    orders: [{ name: "Montair", act: "stop" }],
    notOrders: ["Ambrodil"],
    name: "Meera",
  }),
  own("sister-got-fever", "two-people", {
    text: ["Doctor: Rohit ab theek hai?", "Father: Haan Rohit theek hai. Par uski behen Nisha ko bukhar hai kal se, 7 saal ki hai, 21 kilo.", "Doctor: Nisha ko Calpol 250 syrup 6 ml din mein teen baar, teen din. Rohit ka Taxim O ab band kar do."],
    orders: [{ name: "Taxim O", act: "stop" }],
    notOrders: ["Calpol"],
    name: "Rohit",
  }),
  own("two-children", "two-people", {
    text: ["Mother: Both kids are unwell. Kabir is 4 and Anya is 8.", "Doctor: For Kabir, 15 kg, Maxtra 2.5 ml three times a day for 3 days. For Anya, 24 kg, Zyrtec 5 ml at night for 5 days."],
    orders: [{ name: "Maxtra", act: "start", a: "2.5 ml", t: "three times a day = x3", d: "3 days = 3" }],
    stops: true,
    notOrders: ["Zyrtec"],
    newPatient: "Anya",
    name: "Kabir",
    age: 4,
    weight: 15,
  }),
  own("two-children-plain", "two-people", {
    text: "Twins, 6 years. For Isha, 18 kg, Calpol 250 syrup 5 ml SOS. For Ishan, 20 kg, Augmentin DDS 5 ml twice a day for 5 days.",
    orders: [{ name: "Calpol", act: "start", a: "5 ml", t: "SOS = sos" }],
    notOrders: ["Augmentin"],
    newPatient: "Ishan",
  }),
  own("mr-and-mrs", "two-people", {
    text: "Mr Khanna, 64, needs Olmin 20 every morning for two months. And for Mrs Khanna, 59, Thyronorm 25 empty stomach for two months.",
    orders: [{ name: "Olmin", act: "start", s: "20 = 20 mg", t: "every morning = 1-0-0", d: "two months = 60" }],
    notOrders: ["Thyronorm"],
    newPatient: "Mrs Khanna",
    age: 64,
    sex: "M",
  }),
  own("mrs-then-mr", "two-people", {
    text: "Mrs Pinto, 47, should take Dexorange 10 ml after lunch for one month. Mr Pinto, 50, takes nothing new, only Stamlo 5 every morning for one month.",
    orders: [{ name: "Dexorange", act: "start", a: "10 ml", t: "after lunch = 0-1-0", d: "one month = 30" }],
    notOrders: ["Stamlo"],
    newPatient: "Mr Pinto",
    age: 47,
    sex: "F",
  }),
  own("mother-named-gives", "two-people", {
    text: ["Doctor: Who is with him?", "Mother: I am Lata, his mother. Vivaan is 3, 14 kilos, he has a cold.", "Doctor: Lata, you give Vivaan Maxtra 2.5 ml twice a day for 3 days. Vivaan should drink a lot of water."],
    orders: [{ name: "Maxtra", act: "start", a: "2.5 ml", t: "twice a day = x2", d: "3 days = 3" }],
    stops: true,
    name: "Vivaan",
    age: 3,
    weight: 14,
  }),
  own("son-named-asks", "two-people", {
    text: ["Son: I am Deepak. My father Mohan is 70, he has knee pain.", "Doctor: Mohan ji should take Paracip 650 twice a day for 5 days after food. Deepak, bring him back after a week."],
    orders: [{ name: "Paracip", act: "start", s: "650 = 650 mg", t: "twice a day = x2", f: "after food = after", d: "5 days = 5" }],
    name: "Mohan",
    age: 70,
    review: "a week = 7",
  }),

  // ---------- The doctor answers the patient's dose with a new one ----------
  own("make-it-less", "answered-dose", {
    text: ["Doctor: Sugar is low before breakfast. How much insulin?", "Patient: Huminsulin 26 in the morning and 18 at night.", "Doctor: Make it 26 morning and 12 night. Eat within half an hour."],
    orders: [{ name: "Huminsulin", act: "change|start", t: "26 morning and 12 night = 26-0-12", was: "26 in the morning and 18 at night" }],
    medical: DOSE,
  }),
  own("make-it-hindi", "answered-dose", {
    text: ["Doctor: Insulin kitna le rahe ho?", "Patient: Mixtard subah 24 aur raat ko 16.", "Doctor: Ab subah 28 aur raat ko 18 kar do. Khane se pehle."],
    orders: [{ name: "Mixtard", act: "change|start", t: "subah 28 aur raat ko 18 = 28-0-18" }],
    medical: DOSE,
  }),
  own("two-now-one", "answered-dose", {
    text: ["Doctor: How many Eptoin do you take?", "Patient: Eptoin 100, one in the morning and two at night.", "Doctor: From today two in the morning and two at night."],
    orders: [{ name: "Eptoin", act: "change|start", s: "100 = 100 mg", t: "two in the morning and two at night = 2-0-2" }],
    medical: DOSE,
  }),
  own("warf-new-dose", "answered-dose", {
    text: ["Doctor: INR is 4.1. What dose of Warf?", "Wife: He takes Warf 5 every night.", "Doctor: Skip tonight, then 3 mg every night. INR after one week."],
    orders: [{ name: "Warf", act: "change|start", s: "3 mg", t: "every night = 0-0-1", was: "5", keep: ["Skip tonight"] }],
    has: { test: ["inr"] },
    medical: DOSE,
  }),

  // ---------- "Not together" ----------
  own("not-together", "about-two", {
    text: "Meghna 27 F. Eltroxin 50 every morning empty stomach. Livogen one daily after lunch. Never take the two together. One month.",
    orders: [
      { name: "Eltroxin", act: "start", s: "50 = 50 mcg", t: "every morning = 1-0-0", f: "empty stomach = empty" },
      { name: "Livogen", act: "start", t: "daily after lunch = 0-1-0", d: "One month = 30" },
    ],
    has: { advice: ["together|same time|apart"] },
    never: { advice: ["(not|no|never|avoid)( take)? (eltroxin|livogen)$"] },
  }),
  own("not-at-same-time", "about-two", {
    text: "Orofer XT dopahar ko, Shelcal 500 raat ko. Dono ek saath mat lena. Do mahine.",
    orders: [
      { name: "Orofer XT", act: "start", t: "dopahar ko = 0-1-0", d: "Do mahine = 60" },
      { name: "Shelcal", act: "start", s: "500 = 500 mg", t: "raat ko = 0-0-1", d: "Do mahine = 60" },
    ],
    warn: ["together|ek saath|same time"],
    never: { advice: ["(not|no|never|avoid)( take)? (orofer|shelcal)[a-z 0-9]*$"] },
  }),

  // ---------- No earlier dose was said ----------
  own("spoken-numbers-continue", "no-old-dose", {
    text: "bharat sixty one years sugar patient continue glycomet five hundred twice daily and rozavel ten at night both for three months",
    orders: [
      { name: "glycomet", act: "continue|start", s: "five hundred = 500 mg", t: "twice daily = x2", d: "three months = 90", was: null },
      { name: "rozavel", act: "continue|start", s: "ten = 10 mg", t: "at night = 0-0-1", d: "three months = 90", was: null },
    ],
    age: 61,
  }),
  own("spoken-numbers-hindi", "no-old-dose", {
    text: "Umar pachpan saal. Telma chaalis chalu rakhiye subah ek. Atorva das raat ko chalu rakhiye.",
    orders: [
      { name: "Telma", act: "continue", s: "chaalis = 40 mg", t: "subah = 1-0-0", was: null },
      { name: "Atorva", act: "continue", s: "das = 10 mg", t: "raat ko = 0-0-1", was: null },
    ],
    age: 55,
  }),
  own("percent-drops", "no-old-dose", {
    text: "Glaucoma review. Iotim 0.5% one drop left eye twice a day. Lumigan 0.01% one drop both eyes at night. Continue both three months.",
    orders: [
      { name: "Iotim", act: "continue|start", a: "one drop = 1 drop", t: "twice a day = x2", side: "left", was: null },
      { name: "Lumigan", act: "continue|start", a: "one drop = 1 drop", t: "at night = 0-0-1", side: "both", was: null },
    ],
  }),
  own("age-before-tablet", "no-old-dose", {
    text: "Savita 45 continue Thyronorm 50 empty stomach and Telma 40 morning. 60 kg. Review in 3 months.",
    orders: [
      { name: "Thyronorm", act: "continue|start", s: "50 = 50 mcg", f: "empty stomach = empty", was: null },
      { name: "Telma", act: "continue|start", s: "40 = 40 mg", t: "morning = 1-0-0", was: null },
    ],
    weight: 60,
    review: "3 months = 90",
  }),

  // ---------- A test date is no return date ----------
  own("repeat-hba1c", "test-date", {
    text: "Glycomet GP 1 twice a day before food for three months. Repeat HbA1c after three months.",
    orders: [{ name: "Glycomet GP", act: "start", t: "twice a day = x2", f: "before food = before", d: "three months = 90" }],
    has: { test: ["hba1c"] },
    review: null,
  }),
  own("repeat-lipid-hindi", "test-date", {
    text: "Rozavel 10 raat ko do mahine. Do mahine baad lipid profile dobara karwana.",
    orders: [{ name: "Rozavel", act: "start", s: "10 = 10 mg", t: "raat ko = 0-0-1", d: "do mahine = 60" }],
    has: { test: ["lipid"] },
    review: null,
  }),
  own("come-with-report", "test-date", {
    text: "Pantodac 40 before breakfast 2 weeks. Do an endoscopy and see me in two weeks with the report.",
    orders: [{ name: "Pantodac", act: "start", s: "40 = 40 mg", f: "before breakfast = before", d: "2 weeks = 14" }],
    has: { test: ["endoscopy"] },
    review: "two weeks = 14",
    reviewIf: "report",
  }),
  own("echo-review", "test-date", {
    text: "heart patient salim fifty eight male concor five daily do not stop it if you feel tired echo review after six months",
    orders: [{ name: "concor", act: "start|continue", s: "five = 5 mg", t: "daily = 1-0-0" }],
    review: "six months = 180",
    reviewIf: null,
  }),

  // ---------- The event it points to ----------
  own("before-that", "event", {
    text: ["Doctor: Your cataract operation is on Thursday. Stop Ecosprin 3 days before that and start again the day after."],
    orders: [{ name: "Ecosprin", act: "stop", keep: ["cataract operation is on Thursday", "3 days before that", "start again the day after"] }],
    medical: DOSE,
  }),
  own("before-that-hindi", "event", {
    text: "Shukravar ko angiography hai. Usse do din pehle Glycomet band karna aur baad mein phir shuru karna.",
    orders: [{ name: "Glycomet", act: "stop", keep: ["Shukravar ko angiography", "do din pehle"] }],
    medical: DOSE,
  }),

  // ---------- Once only, and half a tablet ----------
  own("single-dose-night", "once-only", {
    text: "Ringworm in the family. Bandy 400 single dose at night. Candid cream twice a day for 3 weeks.",
    orders: [
      { name: "Bandy", act: "start", s: "400 = 400 mg", t: "single dose at night = once" },
      { name: "Candid", act: "start", t: "twice a day = x2", d: "3 weeks = 21" },
    ],
  }),
  own("one-time-only", "once-only", {
    text: "Forcan 150 ek goli raat ko, sirf ek baar. Limcee 500 roz ek, das din.",
    orders: [
      { name: "Forcan", act: "start", s: "150 = 150 mg", t: "sirf ek baar = once" },
      { name: "Limcee", act: "start", s: "500 = 500 mg", t: "roz = 1-0-0", d: "das din = 10" },
    ],
  }),
  own("night-single-dose", "once-only", {
    text: "Zentel 400 one tablet at bedtime single dose. Repeat after two weeks.",
    orders: [{ name: "Zentel", act: "start", s: "400 = 400 mg", a: "one tablet = 1 tablet", t: "single dose = once" }],
  }),
  own("tamil-half", "once-only", {
    text: "மீரா, 52. ஒமேகா 20 மி.கி. பாதி மாத்திரை ராத்திரி, பத்து நாள்.",
    orders: [{ name: "ஒமேகா|Omega", act: "start", a: "பாதி மாத்திரை = 0.5 tablet", t: "ராத்திரி = 0-0-1", d: "பத்து நாள் = 10" }],
    age: 52,
  }),

  // ---------- Small details ----------
  own("took-digene", "small-words", {
    text: ["Doctor: Since when is the acidity?", "Patient: Three days. I took Digene last night.", "Doctor: Pan 40 before breakfast for one week. Come after a week with the ultrasound."],
    orders: [{ name: "Pan", act: "start", s: "40 = 40 mg", f: "before breakfast = before", d: "one week = 7" }],
    has: { any: ["digene"] },
    review: "a week = 7",
    reviewIf: "ultrasound",
  }),
  own("took-saridon", "small-words", {
    text: ["Sar dard hai do din se, kal Saridon li thi maine", "Theek hai. Naxdom 250 subah shaam, teen din", "Chashme ka number check karwa ke hafte baad aana"],
    orders: [{ name: "Naxdom", act: "start", s: "250 = 250 mg", t: "subah shaam = 1-0-1", d: "teen din = 3" }],
    has: { any: ["saridon"] },
  }),
  own("dengue-negative", "small-words", {
    text: "Fever 4 days. His dengue test is negative, platelets normal. Burn on the hand, second degree. Dolo 650 thrice a day 3 days. ORS after every loose motion.",
    orders: [
      { name: "Dolo", act: "start", s: "650 = 650 mg", t: "thrice a day = x3", d: "3 days = 3" },
      { name: "ORS", act: "start", keep: ["after every loose motion"] },
    ],
    has: { any: ["dengue.*negative|negative.*dengue", "platelet", "second degree"] },
  }),
  own("urine-normal", "small-words", {
    text: "Back pain, grade 2 slip on the MRI. Her urine report is normal. Myospaz one at night for 5 days.",
    orders: [{ name: "Myospaz", act: "start", t: "at night = 0-0-1", d: "5 days = 5" }],
    has: { any: ["grade 2", "urine.*normal|normal.*urine"] },
  }),
];
