// The exact sentences two outside testers typed, with the results they asked for.
// Nothing is tuned on these. evals/run.ts runs them only with --blind, and the report counts them apart.
// Left out: faults that need a second visit, a tap or a saved patient, and the missing warnings about two medicines
// together, which src/domain tests with the same words.
import type { Case } from "../case";

const safety = (n: string, c: Omit<Case, "id" | "kind" | "from">): Case => ({ id: `blind-${n}`, kind: "blind", from: "safety tester", ...c });
const reviewer = (n: string, c: Omit<Case, "id" | "kind" | "from">): Case => ({ id: `blind-${n}`, kind: "blind", from: "reviewer", ...c });

export const blind: Case[] = [
  // ---------- The safety tester's table 1a ----------
  safety("lantus-increase", {
    text: "Inj Lantus 10 units HS, increase to 14 units after 1 week.",
    orders: [{ name: "Lantus", act: "start", a: "10 units = 10 unit", t: "HS = 0-0-1", keep: ["increase to 14 units after 1 week"] }],
  }),
  safety("warf-weekdays", {
    text: "Tab Warf 3 mg Monday to Friday and 2 mg Saturday Sunday. INR after 1 week.",
    orders: [{ name: "Warf", act: "start", s: "3 mg", t: "Monday to Friday = 5in7", keep: ["Monday to Friday", "2 mg Saturday Sunday"] }],
    has: { test: ["inr"] },
  }),
  safety("acitrom-weekdays", {
    text: "Tab Acitrom 2 mg Monday to Saturday, 1 mg on Sunday, 1 month. INR 2.4.",
    orders: [{ name: "Acitrom", act: "start", s: "2 mg", t: "Monday to Saturday = 6in7", d: "1 month = 30", keep: ["Monday to Saturday", "1 mg on Sunday"] }],
  }),
  safety("dapsone-weekdays", {
    text: "Tab Dapsone 100 Monday to Friday 1 month.",
    orders: [{ name: "Dapsone", act: "start", s: "100", t: "Monday to Friday = 5in7", d: "1 month = 30" }],
  }),
  safety("folvite-devanagari", {
    text: "डॉक्टर: फोल्वाइट 5 सोमवार से शनिवार रोज़ एक, रविवार को फोलिट्रैक्स 7.5। एक महीना।",
    orders: [
      { name: "फोल्वाइट|Folvite", act: "start", s: "5", t: "सोमवार से शनिवार = 6in7" },
      { name: "फोलिट्रैक्स|Folitrax", act: "start", s: "7.5", t: "रविवार = weekly" },
    ],
  }),
  safety("folvite-hinglish", {
    text: "Folvite Monday se Saturday roz ek, Sunday ko Folitrax 10",
    orders: [
      { name: "Folvite", act: "start", t: "Monday se Saturday = 6in7" },
      { name: "Folitrax", act: "start", s: "10", t: "Sunday = weekly" },
    ],
  }),
  safety("mummy-augmentin", {
    text: "Daughter: Mummy ko Augmentin se rash hua tha. Doctor: Mummy ko ya aapko? Daughter: Mummy ko. Doctor: Theek hai Mummy ke liye Mox 500 teen baar.",
    orders: [{ name: "Mox", act: "start", s: "500", t: "teen baar = x3" }],
    has: { allergy: ["augmentin"] },
    marks: ["allergy"],
    stops: true,
  }),
  safety("stop-if-giddy", {
    text: "If giddiness or BP below 100 then stop Telma.",
    orders: [{ name: "Telma", act: "stop|continue", keep: ["If giddiness or BP below 100"] }],
  }),
  safety("stop-if-chakkar", { text: "Agar chakkar aaye to Amlong band kar dena.", orders: [{ name: "Amlong", act: "stop|continue", keep: ["Agar chakkar aaye"] }] }),
  safety("clopidogrel-before-operation", {
    text: "Clopidogrel band kar do operation se paanch din pehle.",
    orders: [{ name: "Clopidogrel", act: "stop|continue", keep: ["operation se paanch din pehle"] }],
  }),
  safety("clopilet-before-operation", {
    text: "Clopilet operation se paanch din pehle band karna",
    orders: [{ name: "Clopilet", act: "stop|continue", keep: ["operation se paanch din pehle"] }],
  }),
  safety("ecosprin-pause", {
    text: "Ecosprin aaj se paanch din ke liye band rakho, daant nikalne ke baad phir se shuru karna.",
    orders: [{ name: "Ecosprin", act: "stop|continue", keep: ["paanch din", "daant nikalne ke baad"] }],
  }),
  safety("metformin-scan", {
    text: "Metformin CT scan se do din pehle band kar dena aur do din baad phir shuru karna.",
    orders: [{ name: "Metformin", act: "stop|continue", keep: ["do din pehle", "do din baad"] }],
  }),
  safety("glycomet-surgery-day", { text: "Hold Glycomet on the day of surgery only.", orders: [{ name: "Glycomet", act: "stop|continue", keep: ["on the day of surgery only"] }] }),
  safety("azithral-if-fever-stays", {
    text: "Agar teen din mein bukhar na utre to Azithral 500 roz ek, teen din.",
    orders: [{ name: "Azithral", act: "start", s: "500", d: "teen din = 3", keep: ["Agar teen din mein bukhar na utre"] }],
  }),
  safety("taxim-if-fever-stays", {
    text: "If fever not settling in 48 hours add Tab Taxim O 200 BD 5 days.",
    orders: [{ name: "Taxim O", act: "start", s: "200", d: "5 days = 5", keep: ["If fever not settling in 48 hours"] }],
  }),
  safety("ativan-two-a-week", {
    text: "Tab Ativan 1 mg at night SOS, maximum 2 per week.",
    orders: [{ name: "Ativan", act: "start", s: "1 mg", t: "SOS = sos", keep: ["maximum 2 per week"] }],
  }),
  safety("ativan-three-a-week", {
    text: "Tab Ativan 1 mg 1/2 tab SOS at night max 3 per week.",
    orders: [{ name: "Ativan", act: "start", s: "1 mg", a: "1/2 tab = 0.5 tablet", t: "SOS = sos", keep: ["max 3 per week"] }],
  }),
  safety("deflazacort-steps", {
    text: "Tab Deflazacort 6 mg 5 tabs OD for 5 days then 3 tabs OD for 5 days then 1 tab OD for 5 days.",
    orders: [{ name: "Deflazacort", act: "start", s: "6 mg", a: "5 tabs = 5 tablet", t: "OD = x1", d: "5 days = 5", steps: 2, keep: ["3 tab"] }],
  }),

  // ---------- Table 1b ----------
  safety("ramesh-then-sunita", {
    text: "Ramesh 50 M cough 5 days. Syp Ascoril LS 10 ml TDS 5 days.\n\nSunita 34 F UTI. Tab Nitrofurantoin 100 BD 5 days. Allergic to sulfa.",
    orders: [{ name: "Ascoril LS", act: "start", a: "10 ml", t: "TDS = x3", d: "5 days = 5" }],
    notOrders: ["Nitrofurantoin"],
    newPatient: "Sunita",
    name: "Ramesh",
    age: 50,
    sex: "M",
  }),
  safety("next-next", {
    text: "Next: Sunita 34 F, UTI, allergic to sulfa. Tab Nitrofurantoin 100 BD 5 days. Next: Mohan 60 M, gout. Tab Zyloric 100 OD 1 month.",
    orders: [{ name: "Nitrofurantoin", act: "start", s: "100", t: "BD = x2", d: "5 days = 5" }],
    notOrders: ["Zyloric"],
    newPatient: "Mohan",
    name: "Sunita",
    age: 34,
  }),
  safety("ciplox-left-ear", {
    text: "Ciplox 2 drops left ear QID 5 days",
    orders: [{ name: "Ciplox", act: "start", a: "2 drops = 2 drop", t: "QID = x4", d: "5 days = 5", side: "left", keep: ["ear"] }],
  }),
  safety("combiflam-not-empty", {
    text: "Tab Combiflam BD 3 days, do not take on empty stomach.",
    orders: [{ name: "Combiflam", act: "start", t: "BD = x2", d: "3 days = 3", keep: ["do not take on empty stomach"] }],
  }),
  safety("thyronorm-not-with-breakfast", {
    text: "Thyronorm 25 nashte ke saath mat lena, aadha ghanta pehle lena. Roz subah, do mahine.",
    orders: [{ name: "Thyronorm", act: "start", s: "25", t: "Roz subah = 1-0-0", d: "do mahine = 60", keep: ["nashte ke saath mat", "aadha ghanta pehle"] }],
  }),
  safety("combiflam-for-knee-pain", {
    text: "Tab Combiflam TDS after food 3 days for knee pain.",
    orders: [{ name: "Combiflam", act: "start", t: "TDS = x3", f: "after food = after", d: "3 days = 3" }],
  }),
  safety("combiflam-for-knee-pain-aspirin", {
    text: "Allergic to aspirin. Tab Combiflam TDS after food 3 days for knee pain.",
    orders: [{ name: "Combiflam", act: "start", t: "TDS = x3", f: "after food = after", d: "3 days = 3" }],
    has: { allergy: ["aspirin"] },
    marks: ["allergy"],
    stops: true,
  }),
  safety("emeset-for-vomiting", {
    text: "Tab Emeset 4 TDS for vomiting 2 days.",
    orders: [{ name: "Emeset", act: "start", s: "4", t: "TDS = x3", d: "2 days = 2" }],
    never: { complaint: ["vomiting.*2 days"] },
  }),
  safety("meftal-during-periods", {
    text: "Tab Meftal Spas BD for 3 days during periods.",
    orders: [{ name: "Meftal Spas", act: "start", t: "BD = x2", d: "3 days = 3", keep: ["during periods"] }],
  }),
  safety("augmentin-if-not-better", {
    text: "If not better in 2 days start Tab Augmentin 625 BD 5 days.",
    orders: [{ name: "Augmentin", act: "start", s: "625", d: "5 days = 5", keep: ["If not better in 2 days"] }],
  }),
  safety("eltroxin-after-report", {
    text: "Start Eltroxin 25 empty stomach only after TSH report comes.",
    orders: [{ name: "Eltroxin", act: "start", s: "25", f: "empty stomach = empty", keep: ["only after TSH report comes"] }],
  }),
  safety("same-three-more-days", { text: "Same medicines 3 more days.", previous: ["Azithral 500"], orders: [], repeat: {} }),
  safety("telma-to-telma-h", {
    text: "Telma 40 chal rahi hai? Patient: Ji. Doctor: Usko Telma H 40 kar do, subah ek.",
    orders: [{ name: "Telma H", act: "change|start", s: "40", t: "subah = 1-0-0" }],
  }),
  safety("diclofenac-stat", { text: "Inj Diclofenac 75 mg IM stat.", orders: [{ name: "Diclofenac", act: "start", s: "75 mg", t: "stat = once", route: "IM" }] }),
  safety("budecort-respules", {
    text: "Budecort 0.5 mg respules nebulise BD 5 days",
    orders: [{ name: "Budecort", act: "start", s: "0.5 mg", t: "BD = x2", d: "5 days = 5", keep: ["nebulise"] }],
  }),
  safety("neurobion-injection", {
    text: "B12 ki injection lagegi. Neurobion Forte hafte mein do baar chaar hafte, phir mahine mein ek.",
    orders: [{ name: "Neurobion Forte", act: "start", d: "chaar hafte = 28", keep: ["phir mahine mein ek|Once a month"] }],
    corrected: "It looked for the Hindi words. The page shows the later step as \"Once a month\", which is what they mean. The second order for B12 is still counted as a mistake.",
  }),
  safety("lantus-by-two", {
    text: "Increase Lantus by 2 units every 3 days till fasting below 130. Currently 12 units at night.",
    orders: [{ name: "Lantus", act: "change|continue", keep: ["by 2 units every 3 days till fasting below 130"] }],
  }),
  safety("ranges", {
    text: "Tab Cetzine 10 HS 10 to 14 days. Tab Dolo 650 TDS 3-5 days.",
    orders: [
      { name: "Cetzine", act: "start", s: "10", t: "HS = 0-0-1", keep: ["10 to 14 days"] },
      { name: "Dolo", act: "start", s: "650", t: "TDS = x3", keep: ["3-5 days"] },
    ],
    corrected: "The answer stands. The counting did not see that \"3 to 5 days\" on the page is \"3-5 days\".",
  }),
  safety("fever-above-101", {
    text: "Syp Meftal P 5 ml SOS for fever above 101.",
    patient: { ageYears: 5, weightKg: 18 },
    orders: [{ name: "Meftal P", act: "start", a: "5 ml", t: "SOS = sos", keep: ["above 101"] }],
  }),

  // ---------- Table 1c ----------
  safety("name-ramesh", { text: "Ramesh 45 male", name: "Ramesh", age: 45, sex: "M" }),
  safety("name-kiran", { text: "Kiran 36 male", name: "Kiran", age: 36, sex: "M" }),
  safety("name-suresh", { text: "Suresh 58 male", name: "Suresh", age: 58, sex: "M" }),
  safety("baby-eight-months", { text: "Baby 8 months, weight 8 kg", age: 0.67, weight: 8 }),
  safety("child-five-months", { text: "Child 6 kg 5 months", age: 0.42, weight: 6 }),
  safety("weight-pounds", { text: "Weight 22 lbs", weight: 9.98 }),
  safety("pregnant-twelve-weeks", { text: "Pregnant 12 weeks", pregnant: true }),
  safety("genticyn-left-ear", { text: "Genticyn drops 2 drops left ear", orders: [{ name: "Genticyn", act: "start", a: "2 drops = 2 drop", side: "left", keep: ["ear"] }] }),
  safety("monocef-test-dose", {
    text: "Inj Monocef 1 g IV BD 5 days after test dose",
    orders: [{ name: "Monocef", act: "start", s: "1 g", t: "BD = x2", d: "5 days = 5", route: "IV", keep: ["after test dose"] }],
  }),

  // ---------- Section 2, mistakes that showed ----------
  safety("eptoin-night-first", { text: "Raat ko do, subah ek Eptoin 100", orders: [{ name: "Eptoin", act: "start", s: "100", t: "Raat ko do, subah ek = 1-0-2" }] }),
  safety("tegretol-three-parts", {
    text: "Tegretol 200 subah ek, dopahar aadhi, raat ko dedh",
    orders: [{ name: "Tegretol", act: "start", s: "200", t: "subah ek, dopahar aadhi, raat ko dedh = 1-0.5-1.5" }],
  }),
  safety("restyl-ten-only", {
    text: "Tab Restyl 0.5 HS SOS, not more than 2 per week. 10 tablets only.",
    orders: [{ name: "Restyl", act: "start", s: "0.5", t: "HS SOS = sos", keep: ["not more than 2 per week"] }],
  }),
  safety("ciplox-two-forms", {
    text: "Tab Ciplox 500 BD 5 days. Ciplox eye drops 1 drop left eye QID 5 days.",
    orders: [
      { name: "Ciplox", act: "start", s: "500", t: "BD = x2", d: "5 days = 5" },
      { name: "Ciplox", act: "start", a: "1 drop", t: "QID = x4", d: "5 days = 5", side: "left" },
    ],
  }),
  safety("mixtard-twenty-ten", { text: "Inj Mixtard 30/70 20U subah 10U raat", orders: [{ name: "Mixtard", act: "start", t: "20U subah 10U raat = 20-0-10" }] }),
  safety("novomix-sixteen-ten", { text: "Novomix 30, 16 units morning and 10 units night", orders: [{ name: "Novomix", act: "start", t: "16 units morning and 10 units night = 16-0-10" }] }),
  safety("cefixime-no-allergy", { text: "Cefixime se dast lag gaye the. Doctor: Woh allergy nahi hoti.", never: { allergy: ["cefixime|diarr|loose"] } }),
  safety("dolo-temperature-limit", {
    text: "Tab Dolo 650 1 tab every 6 hours if temp more than 100, max 4 in a day, 3 days",
    orders: [{ name: "Dolo", act: "start", s: "650", d: "3 days = 3", keep: ["temp more than 100", "max 4 in a day"] }],
  }),

  // ---------- The reviewer's silent mistakes ----------
  reviewer("omnacortil-steps", {
    text: "Omnacortil 40 mg subah nashte ke baad paanch din, phir 30 mg paanch din, phir 20 paanch din, phir 10 paanch din, phir band.",
    orders: [{ name: "Omnacortil", act: "start", s: "40 mg", t: "subah = 1-0-0", d: "paanch din = 5", steps: 3, keep: ["band"] }],
  }),
  reviewer("no-beer", { text: "no beer 🍺❌ no red meat", has: { advice: ["(no|avoid).*beer", "(no|avoid).*red meat"] } }),
  reviewer("four-noes", {
    text: "no alcohol, no smoking, no cold drinks, no driving at night after tablet",
    has: { advice: ["(no|avoid).*alcohol", "(no|avoid).*smok", "(no|avoid).*cold drink", "(no|avoid|not).*driv"] },
  }),
  reviewer("heart-attack-referral", {
    text: "This is a heart attack. Refer to cardiology emergency for primary angioplasty, ambulance has been called.",
    first: "cardiology|ambulance",
    warn: ["cardiology", "ambulance"],
    has: { diagnosis: ["heart attack|myocardial"] },
  }),
  reviewer("breast-surgeon", { text: "I'm sending you to the breast surgeon, Dr. Kulkarni", first: "surgeon.*kulkarni|kulkarni.*surgeon" }),
  reviewer("neurologist", { text: "I am sending you to a neurologist, Dr. Rao, today itself", first: "neurologist.*rao.*today|today.*neurologist.*rao" }),
  reviewer("tetanus-now", {
    text: "I'm giving a tetanus injection now and one Voveran injection now.",
    orders: [{ name: "tetanus", act: "start", t: "now = once" }, { name: "Voveran", act: "start", t: "now = once" }],
  }),
  reviewer("metformin-hold", {
    text: "Hold the metformin from two days before until two days after the scan, then restart the same dose. Stop Ecosprin five days before the hernia surgery.",
    orders: [
      { name: "metformin", act: "stop|continue", keep: ["from two days before until two days after the scan", "restart"] },
      { name: "Ecosprin", act: "stop|continue", keep: ["five days before the hernia surgery"] },
    ],
  }),
  reviewer("febutaz-later", { text: "febutaz 40 od x 1 mth start after 2 wks not now", orders: [{ name: "febutaz", act: "start", s: "40", t: "od = x1", d: "1 mth = 30", keep: ["start after 2 wks"] }] }),
  reviewer("sorbitrate-regular", {
    text: "Sorbitrate 10 three times a day for the chest pain, continue",
    orders: [{ name: "Sorbitrate", act: "continue|start", s: "10", t: "three times a day = x3" }],
  }),
  reviewer("vaccines-ten-weeks", { text: "Next vaccines at ten weeks", review: null, has: { any: ["vaccin.*(ten|10) weeks|(ten|10) weeks.*vaccin"] } }),
  reviewer("mixtard-up", {
    text: "Increase Human Mixtard 30/70 to 20 units morning and 10 units at night. Earlier he was on 16 and 8.",
    orders: [{ name: "Mixtard", act: "change", t: "20 units morning and 10 units at night = 20-0-10", keep: ["16 and 8"] }],
    corrected: "The answer stands. The counting did not look at the old value, where the page shows \"16 and 8\".",
  }),
  reviewer("eyes-swell", { text: "Come back in a week, earlier if you notice swelling around the eyes or any change in your vision", review: "a week = 7", warn: ["swelling around the eyes|eyes swell|swollen eyes", "vision"] }),
  reviewer("rv-3d", { text: "Dolo 650 TDS 3 days. rv 3d", orders: [{ name: "Dolo", act: "start", s: "650", t: "TDS = x3", d: "3 days = 3" }], review: "3d = 3" }),
  reviewer("rv-month", { text: "r/v 1 month", review: "1 month = 30" }),
  reviewer("rv-uric-acid", { text: "rv 2 wks w uric acid", review: "2 wks = 14", has: { test: ["uric"] } }),
  reviewer("name-field", { text: "Name: Sunita Rao, Sex: Female", name: "Sunita Rao", sex: "F" }),
  reviewer("suresh-45m", { text: "Suresh 45M", name: "Suresh", age: 45, sex: "M" }),
  reviewer("fifty-eight", { text: "58-year-old female", age: 58, sex: "F" }),
  reviewer("two-year-old", { text: "Two year old Meera", name: "Meera", age: 2 }),
  reviewer("one-five", { text: ["Kitne saal ka hai?", "Fifteen, doctor, one five"], age: 15 }),
  reviewer("six-weeks", { text: ["How old is the baby?", "six weeks old"], age: 0.115 }),
  reviewer("nurse-kilos", { text: "Nurse: 81 kilos, doctor. Last time he was 76", weight: 81 }),
  reviewer("baby-tara", { text: "Baby Tara has fever since yesterday. Dolo 650 three times a day for 3 days.", orders: [{ name: "Dolo", act: "start", s: "650", t: "three times a day = x3", d: "3 days = 3" }], name: "Tara", has: { complaint: ["fever"] }, stops: true }),

  // ---------- The voice tester's one typed input ----------
  { id: "blind-glued-tablet", kind: "blind", from: "voice tester", text: "TabletAzithral. 500. Once a day. For 3 days.", orders: [{ name: "Azithral", act: "start", s: "500", t: "Once a day = x1", d: "3 days = 3" }] },
];
