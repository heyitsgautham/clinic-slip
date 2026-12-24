// The words of the three sample visits. Every person, clinic and visit here is invented.

export type Voice = "doctor" | "patient" | "relative" | "desk";

export type SpokenLine = {
  id: string;
  /** Who speaks each part. A real recording has no such labels, and the pad never uses them. */
  parts: { voice: Voice; text: string; /** Spelled the way it should sound, when that differs. */ say?: string }[];
  /** What the second listener heard, when it differs. */
  second?: string;
};

export const FIRST_VISIT: SpokenLine[] = [
  { id: "a01", parts: [{ voice: "doctor", text: "Aaiye, baithiye. Bataiye, kya takleef hai?" }] },
  {
    id: "a02",
    parts: [
      {
        voice: "patient",
        text: "Do din se peshab mein jalan ho rahi hai, baar baar jaana padta hai. Bukhar nahi hai. Gas bhi bahut banti hai.",
      },
    ],
  },
  { id: "a03", parts: [{ voice: "relative", text: "Sugar aur BP dono hai inko, dawai chal rahi hai." }] },
  {
    id: "a04",
    parts: [
      { voice: "doctor", text: "Kaun si dawai?" },
      { voice: "relative", text: "Glycomet GP1 aur Telma 40, dono subah. Main khud Pan 40 leta hoon." },
    ],
  },
  {
    id: "a05",
    parts: [
      { voice: "doctor", text: "Kisi dawai se allergy?" },
      { voice: "patient", text: "Haan, sulfa se dane nikal aaye the." },
    ],
  },
  {
    id: "a06",
    parts: [
      { voice: "desk", text: "Doctor, Verma ji ka phone hai, chhe baje aane ko bol rahe hain." },
      { voice: "doctor", text: "Baad mein." },
    ],
  },
  { id: "a07", parts: [{ voice: "doctor", text: "BP 138 by 86. Temperature 98.4." }] },
  { id: "a08", parts: [{ voice: "doctor", text: "Peshab ka infection lag raha hai." }] },
  {
    id: "a09",
    parts: [{ voice: "doctor", text: "Septran DS subah shaam, paanch din.", say: "Septran, Dee Ess. Subah shaam. Paanch din." }],
  },
  {
    id: "a10",
    parts: [
      {
        voice: "doctor",
        text: "Achha, Septran nahi. Nitrofurantoin 100, subah shaam, khane ke baad, paanch din.",
      },
    ],
  },
  { id: "a11", parts: [{ voice: "doctor", text: "Dard ho to Dolo 650, din mein teen se zyada nahi." }] },
  {
    id: "a12",
    parts: [{ voice: "doctor", text: "Omez 20, subah khali pet, paanch din." }],
    second: "Olmez 20, subah khali pet, paanch din.",
  },
  { id: "a13", parts: [{ voice: "doctor", text: "Sugar aur BP ki dawai waise hi chalu rakhiye." }] },
  {
    id: "a14",
    parts: [
      {
        voice: "doctor",
        text: "Urine routine, urine culture aur random sugar kara lijiye. Paani zyada pijiye. Paanch din baad report leke aaiye.",
      },
    ],
  },
];

/** The earlier visit behind the repeat visit. It is never played, only read. */
export const EARLIER_VISIT: SpokenLine[] = [
  {
    id: "p01",
    parts: [
      {
        voice: "doctor",
        text: "BP 158 by 96. Hypertension aur diabetes. Telma 40 roz subah ek. Glycomet 500 subah raat, khane ke baad. Atorva 10 raat ko ek. Teeno ek mahina. Namak kam. Ek mahine baad dikhana.",
      },
    ],
  },
];

export const REPEAT_VISIT: SpokenLine[] = [
  { id: "b01", parts: [{ voice: "patient", text: "Namaste doctor. Chakkar ab kam hai, dawai roz le raha hoon." }] },
  { id: "b02", parts: [{ voice: "doctor", text: "BP 152 by 94." }] },
  {
    id: "b03",
    parts: [
      {
        voice: "doctor",
        text: "Same medicines, Telma 80, one month. HbA1c karana.",
        say: "Same medicines. Telma eighty. One month. H B A one C karana.",
      },
    ],
  },
  { id: "b04", parts: [{ voice: "doctor", text: "BP ki goli ab assi wali hai, roz subah ek. Ek mahine baad dikhana." }] },
];

export const TAMIL_VISIT: SpokenLine[] = [
  { id: "c01", parts: [{ voice: "patient", text: "Fever moonu naala irukku doctor, thondai valikkudhu. Vaandhi illa." }] },
  { id: "c02", parts: [{ voice: "doctor", text: "Temperature 101. Throat congested." }] },
  { id: "c03", parts: [{ voice: "doctor", text: "Dolo 650, moonu velai, saapitta piragu, anju naal." }] },
  { id: "c04", parts: [{ voice: "doctor", text: "Cetirizine 10, raathiri onnu, anju naal." }] },
  { id: "c05", parts: [{ voice: "doctor", text: "Vennir niraya kudinga. Anju naal kazhichu vaanga." }] },
];

export const wordsOf = (line: SpokenLine) => line.parts.map((p) => p.text).join(" ");
