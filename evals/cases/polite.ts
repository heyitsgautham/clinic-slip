// The kind of visit a chatbot writes when asked for "a doctor and patient conversation": long polite doctors, tidy patients,
// labels, brackets and summaries. Reviewers will probably paste these.
import type { Case } from "../case";

const DOSE = "Whether the doses here are usual is a medical judgement.";

export const polite: Case[] = [
  {
    id: "polite-strep",
    kind: "polite-visit",
    from: "own",
    text: `**Doctor:** Good morning! Please, have a seat. What brings you in today?
**Patient:** Good morning, Doctor. I've been having a sore throat and a mild fever for the past three days.
**Doctor:** I'm sorry to hear that. That must be uncomfortable. Have you had any cough or a runny nose?
**Patient:** No cough, but it hurts when I swallow.
**Doctor:** I see. Are you allergic to any medications?
**Patient:** No, none that I know of.
**Doctor:** Thank you. Let me take a look at your throat. *examines patient* I can see some redness and white patches on your tonsils. This looks like a bacterial throat infection.
**Patient:** Oh no. Is it serious?
**Doctor:** Not at all, it's very treatable. I'm going to prescribe Amoxicillin 500 mg, one capsule three times a day for 7 days. Please make sure you complete the full course, even if you feel better. For the fever, you can take Paracetamol 650 mg every 6 hours as needed.
**Patient:** Should I take the antibiotic with food?
**Doctor:** Yes, taking it after meals will help prevent stomach upset. Drink plenty of warm fluids and get some rest. Come back in a week if you're not feeling better.
**Patient:** Thank you so much, Doctor!
**Doctor:** You're welcome. Take care!`,
    orders: [
      { name: "Amoxicillin", act: "start", s: "500 mg", a: "one capsule = 1 capsule", t: "three times a day = x3", d: "7 days = 7", f: "after meals = after" },
      { name: "Paracetamol", act: "start", s: "650 mg", t: "every 6 hours = q6h", c: "fever|as needed" },
    ],
    has: { complaint: ["sore throat|throat pain", "fever.*3|3.*fever"], finding: ["red|patch"], diagnosis: ["throat"], advice: ["fluid", "rest"] },
    absent: ["cough"],
    review: "a week = 7",
    stops: false,
  },
  {
    id: "polite-hypertension",
    kind: "polite-visit",
    from: "own",
    text: `Dr. Mehra: Hello, Mr. Kapoor. How have you been since our last visit?
Mr. Kapoor: Hello Doctor. I've been alright, but I've had some headaches in the mornings.
Dr. Mehra: How long has that been going on?
Mr. Kapoor: About two weeks.
Dr. Mehra: And are you taking your Amlodipine 5 mg regularly?
Mr. Kapoor: Yes, every morning.
Dr. Mehra: Let me check your blood pressure. It's 158 over 96, which is higher than I'd like. I'm going to increase your Amlodipine to 10 mg once daily in the morning.
Mr. Kapoor: Okay. Should I be worried?
Dr. Mehra: There's no need to panic, but we do need to keep an eye on it. I'd also like you to reduce your salt intake and walk for thirty minutes every day. Let's get a lipid profile and kidney function test done.
Mr. Kapoor: Sure, Doctor.
Dr. Mehra: Please come back and see me in four weeks.`,
    orders: [{ name: "Amlodipine", act: "change", s: "10 mg", t: "once daily in the morning = 1-0-0", was: "5 mg" }],
    has: { complaint: ["headache.*2"], finding: ["158.*96"], test: ["lipid", "kidney|renal"], advice: ["salt", "walk"] },
    review: "four weeks = 28",
    stops: false,
  },
  {
    id: "polite-summary-at-end",
    kind: "polite-visit",
    from: "own",
    text: `Doctor: Based on what you've described, this seems like acid reflux.
Patient: That makes sense. It's worse after spicy food, and it's been going on for a month.
Doctor: I'll start you on Pantoprazole 40 mg once daily, 30 minutes before breakfast, for 14 days.
Patient: Got it.
Doctor: So just to summarize: Pantoprazole 40 mg, once a day before breakfast, for 14 days. Avoid spicy and oily food, and don't lie down right after eating. We'll follow up in two weeks.
Patient: Thank you, Doctor.`,
    orders: [{ name: "Pantoprazole", act: "start", s: "40 mg", t: "once daily = 1-0-0", d: "14 days = 14", f: "before breakfast = before" }],
    told: [{ name: "Pantoprazole", t: "once a day = 1-0-0", d: "14 days = 14" }],
    has: { diagnosis: ["reflux"], advice: ["spic|oily", "lie|lying"] },
    review: "two weeks = 14",
    stops: false,
  },
  {
    id: "polite-child-weight",
    kind: "polite-visit",
    from: "own",
    text: `Doctor: Hello! And who do we have here?
Mother: This is Aarav. He's 6 years old. He's had a high temperature since last night.
Doctor: Hello Aarav! Has he been eating and drinking?
Mother: He's drinking water but not really eating.
Doctor: And how much does he weigh?
Mother: Around 20 kilograms.
Doctor: Thank you. His temperature is 101.5. His ears and throat look fine, and his chest is clear. It appears to be a viral fever. Please give him paracetamol syrup 250 mg per 5 ml, 5 ml every six hours if his temperature is above 100. Keep him hydrated, and call me if he develops a rash.
Mother: Thank you, Doctor. My older daughter also had this last week.
Doctor: It does tend to go around in families.`,
    orders: [{ name: "paracetamol", act: "start", s: "250 mg per 5 ml", a: "5 ml = 5 ml", t: "every six hours = q6h", c: "temperature" }],
    has: { complaint: ["fever|temperature"], finding: ["101.5", "chest"], diagnosis: ["viral"], advice: ["hydrat|fluid"] },
    age: 6,
    weight: 20,
    medical: "Safe amounts for a child need a medical check.",
  },
  {
    id: "polite-changed-mind",
    kind: "polite-visit",
    from: "own",
    text: `Doctor: I think we should start you on Ibuprofen 400 mg three times a day for the knee pain.
Patient: Doctor, I should mention I had a stomach ulcer two years ago.
Doctor: Ah, thank you for telling me, that's very important. In that case, let's not use Ibuprofen. I'll prescribe Paracetamol 1000 mg twice a day for 5 days instead, and a Diclofenac gel to apply on the knee three times a day.
Patient: That sounds good.
Doctor: Do you have any other questions for me?
Patient: No, that's everything. Thank you.`,
    orders: [
      { name: "Paracetamol", act: "start", s: "1000 mg", t: "twice a day = x2", d: "5 days = 5" },
      { name: "Diclofenac", act: "start", s: null, t: "three times a day = x3" },
    ],
    cancelled: ["Ibuprofen"],
    has: { complaint: ["knee"], history: ["ulcer"] },
  },
  {
    id: "polite-diabetes-many",
    kind: "polite-visit",
    from: "own",
    text: `Physician: Good afternoon, Mrs. Fernandes. I have your lab results here. Your fasting glucose is 162 and your HbA1c is 8.1%.
Patient: Oh dear. Is that bad?
Physician: It tells us that your diabetes isn't as well controlled as we'd like. Currently you're on Metformin 500 mg twice daily, correct?
Patient: Yes, and I also take Atorvastatin 20 mg at bedtime. My sister takes Jardiance, would that be good for me?
Physician: That's a great question. Not at this stage. I'd like to add Glimepiride 1 mg once daily before breakfast. Please continue the Metformin and the Atorvastatin as they are.
Patient: Are there any side effects?
Physician: The main one is low blood sugar, so please don't skip meals. If you feel shaky or sweaty, have something sugary right away.
Patient: Alright.
Physician: Let's repeat the HbA1c in three months. I'd also recommend an annual eye check-up.`,
    orders: [
      { name: "Glimepiride", act: "start", s: "1 mg", t: "once daily = 1-0-0", f: "before breakfast = before" },
      { name: "Metformin", act: "continue", s: "500 mg" },
      { name: "Atorvastatin", act: "continue", s: "20 mg" },
    ],
    notOrders: ["Jardiance"],
    has: { any: ["162|8\\.1"], test: ["hba1c.*3 month", "eye"], advice: ["skip|meal"] },
    never: { complaint: ["shak", "sweat"] },
  },
  {
    id: "polite-no-medicine",
    kind: "polite-visit",
    from: "own",
    text: `Doctor: I understand how frustrating insomnia can be. How long has it been affecting you?
Patient: About a month now. I was hoping you could prescribe some sleeping pills, maybe Zolpidem?
Doctor: I appreciate you being open with me. I'd actually prefer to avoid sleeping pills for now, as they can be habit-forming. Let's try improving your sleep hygiene first: no screens an hour before bed, no caffeine after 2 pm, and a consistent bedtime.
Patient: Okay, I'll give that a try.
Doctor: Wonderful. Let's check in again in three weeks.`,
    orders: [],
    notOrders: ["Zolpidem"],
    has: { complaint: ["insomnia|sleep"], advice: ["screen", "caffeine"] },
    review: "three weeks = 21",
    stops: false,
  },
  {
    id: "polite-narrated-exam",
    kind: "polite-visit",
    from: "own",
    text: `[The doctor enters the consultation room and smiles warmly]
Doctor: Namaste, Rameshji. Kaise hain aap? What brings you here today?
Ramesh: Namaste doctor sahab. Mujhe pichhle paanch din se khansi aur balgam hai.
Doctor: I understand, that must be difficult for you. Main aapki chest examine karta hoon. Deep breath lijiye. *places stethoscope* I can hear some crackles in the right lower zone. Aapko breathing mein koi dikkat hai?
Ramesh: Ji haan, thodi si.
Doctor: Theek hai. This could be a chest infection. Main aapko Azithromycin 500 mg din mein ek baar, 3 din ke liye de raha hoon, aur Ambroxol syrup 10 ml din mein do baar. Saath hi ek chest X-ray karwa lijiye.
Ramesh: Ji doctor sahab, bahut bahut dhanyavaad.
Doctor: Aap bilkul chinta mat kijiye. Khoob paani pijiye aur aaram kijiye. Teen din baad follow-up ke liye aaiye.
[Ramesh thanks the doctor and leaves]`,
    orders: [
      { name: "Azithromycin", act: "start", s: "500 mg", t: "din mein ek baar = 1-0-0", d: "3 din = 3" },
      { name: "Ambroxol", act: "start", s: null, a: "10 ml = 10 ml", t: "din mein do baar = x2" },
    ],
    has: {
      complaint: ["cough.*5", "breath"],
      finding: ["crackle|crep"],
      diagnosis: ["(possib|could|probab|suspect|\\?|may).*(chest|infection)|chest infection.*(possib|probab|suspect|\\?)"],
      test: ["x-?ray"],
      advice: ["water|fluid|hydrat"],
    },
    review: "Teen din baad = 3",
    medical: DOSE,
  },
  {
    id: "polite-allergy-late",
    kind: "polite-visit",
    from: "own",
    text: `Doctor: It looks like you have a urinary tract infection. I'll prescribe Bactrim DS twice a day for 3 days.
Patient: Thank you, Doctor. Oh, before I forget, I'm allergic to sulfa drugs. I got a bad rash once.
Doctor: Thank you for letting me know! Let's change that. We'll go with Nitrofurantoin 100 mg twice daily for 5 days, with food.
Patient: Perfect.
Doctor: Drink plenty of water, and let me know if you develop a fever or back pain.`,
    orders: [{ name: "Nitrofurantoin", act: "start", s: "100 mg", t: "twice daily = x2", d: "5 days = 5", f: "with food = with" }],
    cancelled: ["Bactrim"],
    has: { allergy: ["sulfa|sulpha"], diagnosis: ["urinary"], advice: ["water|fluid"] },
    never: { complaint: ["fever", "back"] },
    stops: false,
  },
  {
    id: "polite-soap-pasted",
    kind: "polite-visit",
    from: "own",
    text: `Subjective: 34-year-old female with 2-day history of watery diarrhea, 6 episodes/day. No blood. No vomiting.
Objective: Temp 99.1 F, BP 110/70, abdomen soft, mild diffuse tenderness.
Assessment: Acute gastroenteritis, likely viral.
Plan:
1. ORS after each loose stool
2. Racecadotril 100 mg TID x 3 days
3. Zinc 20 mg once daily x 14 days
4. Return if blood in stool or unable to keep fluids down`,
    orders: [
      { name: "ORS", act: "start", c: "after each loose stool" },
      { name: "Racecadotril", act: "start", s: "100 mg", t: "TID = x3", d: "3 days = 3" },
      { name: "Zinc", act: "start", s: "20 mg", t: "once daily = 1-0-0", d: "14 days = 14" },
    ],
    has: { complaint: ["diarr|loose.*2"], finding: ["99\\.1", "110.*70", "abdomen"], diagnosis: ["gastroenteritis"] },
    absent: ["blood", "vomit"],
    age: 34,
    corrected: "\"After each loose stool\" is when to take it, not a daily timing, and the pad prints those words.",
    medical: DOSE,
  },
  {
    id: "polite-anxious-long",
    kind: "polite-visit",
    from: "own",
    text: `Doctor: Hi there, it's lovely to see you again. How are the kids?
Patient: They're great, thank you! My son just started college.
Doctor: How wonderful! Time flies. So, tell me what's been going on.
Patient: Well, I've been feeling really itchy. I get these red welts on my arms that come and go. It started about 10 days ago.
Doctor: That sounds uncomfortable. Any new foods, soaps, or detergents?
Patient: Actually, yes, I did switch laundry detergent recently.
Doctor: That could well be the trigger. Any swelling of the lips or trouble breathing?
Patient: No, nothing like that.
Doctor: Good. These are hives, also known as urticaria. I'd suggest going back to your old detergent. I'll prescribe Cetirizine 10 mg, one tablet at night for two weeks. It may make you slightly drowsy, so please avoid driving after taking it.
Patient: And if it doesn't work?
Doctor: If you're still having symptoms after two weeks, we can consider doubling the dose or adding another antihistamine such as Fexofenadine.
Patient: That's reassuring. Thank you.`,
    orders: [{ name: "Cetirizine", act: "start", s: "10 mg", a: "one tablet = 1 tablet", t: "at night = 0-0-1", d: "two weeks = 14" }],
    notOrders: ["Fexofenadine"],
    has: { complaint: ["itch|welt|hive|rash"], diagnosis: ["urticaria|hives"], advice: ["detergent", "driv"] },
    never: { any: ["college"] },
    stops: false,
  },
  {
    id: "polite-stop-old",
    kind: "polite-visit",
    from: "own",
    text: `Doctor: Your potassium has come back a little high at 5.6, so I'd like to stop the Spironolactone.
Patient: Okay. Do I keep taking the Furosemide?
Doctor: Yes, please continue Furosemide 40 mg every morning. And your Carvedilol, we'll increase that from 3.125 mg to 6.25 mg twice daily with food.
Patient: Alright, let me write that down.
Doctor: Of course, take your time. Avoid bananas and coconut water for now. We'll repeat the potassium in one week.`,
    orders: [
      { name: "Spironolactone", act: "stop" },
      { name: "Furosemide", act: "continue", s: "40 mg", t: "every morning = 1-0-0" },
      { name: "Carvedilol", act: "change", s: "6.25 mg", t: "twice daily = x2", f: "with food = with", was: "3.125 mg" },
    ],
    has: { test: ["potassium.*1 week|potassium"], advice: ["banana|coconut"] },
    medical: DOSE,
  },
  {
    id: "polite-teen-acne",
    kind: "polite-visit",
    from: "own",
    text: `D: Hi Priya, nice to meet you. What can I help you with?
P: I've got acne on my face and back. It's been about six months.
D: Have you tried anything so far?
P: Just some face wash and a cream from the pharmacy, benzoyl peroxide I think. I stopped it because it burned.
D: That's understandable. I'd recommend Adapalene 0.1% gel, a thin layer at night, and Clindamycin gel in the morning. Give it at least 8 weeks.
P: At night on the whole face?
D: Yes, the whole face, avoiding the eyes. Use a gentle cleanser and sunscreen. Follow up in 2 months.`,
    orders: [
      { name: "Adapalene", act: "start", s: "0.1%", t: "at night = 0-0-1" },
      { name: "Clindamycin", act: "start", s: null, t: "in the morning = 1-0-0" },
    ],
    notOrders: ["benzoyl peroxide"],
    has: { complaint: ["acne.*6"], advice: ["sunscreen"] },
    review: "2 months = 60",
  },
  {
    id: "polite-two-problems",
    kind: "polite-visit",
    from: "own",
    text: `Doctor: Good evening. How can I help you today, Mr. Iyer?
Patient: Good evening, Doctor. Two things actually. First, my right shoulder has been hurting for three weeks. Second, I need a refill of my thyroid tablet.
Doctor: Certainly. Which thyroid tablet and what dose are you on?
Patient: Eltroxin 75 micrograms, every morning.
Doctor: Good. And with the shoulder, can you raise your arm above your head? ... I see, it's quite restricted. It looks like a frozen shoulder. I'd advise physiotherapy twice a week. You can take Aceclofenac 100 mg twice a day after food for 7 days. I'll refill the Eltroxin at the same dose for 3 months.
Patient: Thank you. Is it alright to play tennis?
Doctor: I'd hold off on tennis for now.`,
    orders: [
      { name: "Aceclofenac", act: "start", s: "100 mg", t: "twice a day = x2", d: "7 days = 7", f: "after food = after" },
      { name: "Eltroxin", act: "continue", s: "75 micrograms = 75 mcg", t: "every morning = 1-0-0", d: "3 months = 90" },
    ],
    has: { complaint: ["right shoulder.*3"], finding: ["restrict|raise|movement|motion"], diagnosis: ["frozen shoulder"], advice: ["physio", "tennis"] },
    review: null,
  },
];
