import { describe, expect, test } from "vitest";
import { parseDuration, parseFood, parseQuantity, parseReview, parseStrength, parseTiming, timingText, timingWords } from "./parse";
import { alike, locate, plain, sound, tokens } from "./text";

const T = (s: string, o = {}) => parseTiming(s, o).value;
const d = (morning: number, noon: number, evening: number, night: number) => ({ kind: "daily", morning, noon, evening, night });
const x = (perDay: number) => ({ kind: "times", perDay });

describe("numbers", () => {
  test.each([
    ["six fifty", 650], ["chhe sau pachas", 650], ["छह सौ पचास", 650], ["six hundred and fifty", 650], ["six five zero", 650], ["six twenty five", 625], ["paanch sau", 500],
    ["dhai sau", 250], ["dedh sau", 150], ["saadhe saat", 7.5], ["sawa do", 2.25], ["paune teen", 2.75], ["dedh", 1.5], ["ढाई", 2.5], ["आधी", 0.5], ["½", 0.5], ["1/2", 0.5], ["one and a half", 1.5],
    ["point five", 0.5], ["zero point two five", 0.25], ["twelve point five", 12.5], ["0.5", 0.5], ["1,000", 1000], ["60 thousand", 60000], ["sixty thousand", 60000], ["60k", 60000],
    ["ainooru", 500], ["arunoothi ambadhu", 650], ["arai", 0.5], ["onnarai", 1.5], ["மூன்று", 3], ["௫", 5], ["५", 5], ["twenty five", 25], ["pachees", 25], ["one twenty five", 125],
  ])("%s is %d", (said, n) => expect(tokens(said).map((t) => t.n)).toEqual([n]));
  test("'kar do' and 'do not' are not two", () => {
    expect(plain("band kar do")).not.toContain("2");
    expect(plain("do not give")).not.toContain("2");
    expect(plain("do goli")).toContain(" 2 goli ");
  });
  test("'eighty one month' is 80 and one month", () => {
    expect(tokens("Telma eighty one month").flatMap((t) => t.n ?? [])).toEqual([80, 1]);
    expect(tokens("twenty one days").flatMap((t) => t.n ?? [])).toEqual([21]);
    expect(tokens("six twenty five one tablet").flatMap((t) => t.n ?? [])).toEqual([625, 1]);
  });
  test("neighbouring small numbers stay apart", () => expect(plain("ek teen baar")).toBe(" 1 3 baar "));
});

describe("timing", () => {
  test.each<[string, object]>([
    ["OD", x(1)], ["BD", x(2)], ["b.d.", x(2)], ["TDS", x(3)], ["T.D.S", x(3)], ["QID", x(4)], ["HS", d(0, 0, 0, 1)], ["SOS", { kind: "asNeeded" }], ["stat", { kind: "once" }],
    ["1-0-1", d(1, 0, 0, 1)], ["1 - 0 - 1", d(1, 0, 0, 1)], ["1+1+1", d(1, 1, 0, 1)], ["½-0-½", d(0.5, 0, 0, 0.5)], ["1-1-1-1", d(1, 1, 1, 1)], ["20-0-10 units", d(20, 0, 0, 10)], ["one zero one", d(1, 0, 0, 1)], ["one oh one", d(1, 0, 0, 1)],
    ["thrice a day", x(3)], ["three times a day", x(3)], ["din mein teen baar", x(3)], ["दिन में तीन बार", x(3)], ["teen time", x(3)], ["moonu velai", x(3)], ["மூணு வேளை", x(3)], ["oru naalaikku rendu velai", x(2)], ["do baar", x(2)],
    ["subah shaam", d(1, 0, 1, 0)], ["सुबह शाम", d(1, 0, 1, 0)], ["subah dopahar raat", d(1, 1, 0, 1)], ["raat ko sote waqt", d(0, 0, 0, 1)], ["ek subah ek raat", d(1, 0, 0, 1)], ["subah do raat ek", d(2, 0, 0, 1)], ["do goli subah, ek raat ko", d(2, 0, 0, 1)],
    ["aadhi goli subah", d(0.5, 0, 0, 0)], ["kaalai iravu", d(1, 0, 0, 1)], ["காலை இரவு", d(1, 0, 0, 1)],
    ["ek din chhod ke", { kind: "alternate" }], ["एक दिन छोड़ के", { kind: "alternate" }], ["alternate days", { kind: "alternate" }], ["oru naal vittu oru naal", { kind: "alternate" }],
    ["hafte mein ek baar", { kind: "weekly" }], ["हफ्ते में एक बार", { kind: "weekly" }], ["once a week", { kind: "weekly" }], ["once weekly on Sunday", { kind: "weekly", day: "Sunday" }], ["har itwar", { kind: "weekly", day: "Sunday" }], ["vaarathukku oru murai", { kind: "weekly" }],
    ["har chhe ghante", { kind: "every", hours: 6 }], ["every 8 hours", { kind: "every", hours: 8 }], ["q6h", { kind: "every", hours: 6 }], ["6 hourly", { kind: "every", hours: 6 }], ["har 6 ghante mein", { kind: "every", hours: 6 }], ["aaru mani nerathukku", { kind: "every", hours: 6 }],
    ["roz", x(1)], ["roz ek", x(1)], ["daily at night", d(0, 0, 0, 1)], ["OD subah", d(1, 0, 0, 0)], ["TDS SOS", { kind: "asNeeded", maxPerDay: 3 }], ["zarurat pade to", { kind: "asNeeded" }],
  ])("%s", (said, want) => expect(T(said)).toEqual(want));

  test("twice a week never reads as twice a day", () => {
    const r = parseTiming("hafte mein do baar");
    expect(r.value).toBeNull();
    expect(r.question).toContain("a week");
  });
  test.each<[string, object | null]>([
    ["1-0-1 x 5 days", d(1, 0, 0, 1)], ["1-0-1x5d", d(1, 0, 0, 1)], ["1-1-1-5 days", d(1, 1, 0, 1)], ["TDS x 5 days", x(3)],
    ["do din mein ek baar", { kind: "alternate" }], ["teen din mein ek baar", null], ["once in 3 days", null], ["har teen din", null],
    ["hafte mein teen din", null], ["Monday Wednesday Friday", null], ["mahine mein ek baar", null], ["4-6 hourly", null], ["har 4 se 6 ghante", null],
    ["din mein teen se zyada nahi", { kind: "asNeeded", maxPerDay: 3 }], ["not more than 3 times a day", { kind: "asNeeded", maxPerDay: 3 }], ["saat din tak din mein 3 baar", x(3)], ["10 din tak subah shaam", d(1, 0, 1, 0)], ["morning 10 units night 8 units", d(10, 0, 0, 8)],
  ])("trap: %s", (said, want) => expect(T(said)).toEqual(want));
  test("a strength beside a time of day is not a count", () => {
    expect(T("40 subah ek")).toEqual(d(1, 0, 0, 0));
    expect(T("650 raat ko")).toEqual(d(0, 0, 0, 1));
    expect(T("subah 10 raat 8", { insulin: true })).toEqual(d(10, 0, 0, 8));
  });
  test("a pattern is not an amount", () => {
    for (const s of ["0-0-1", "0-1-0", "4-6 hourly", "1-0-1"]) expect(parseQuantity(s, "tablet").value, s).toBeNull();
  });
  test("a week's worth of days is not a length", () => {
    expect(parseDuration("hafte mein teen din").value).toBeNull();
    expect(parseDuration("3 days a week").value).toBeNull();
  });
  test("half an hour before food is before food", () => expect(parseFood("khane se aadha ghanta pehle").value).toBe("before"));
  test("653 times a day is not a timing", () => expect(T("653 times a day")).toBeNull());
  test("'ek baar' alone asks", () => expect(parseTiming("ek baar").choices).toHaveLength(2));
  test("two timings that disagree ask", () => {
    const r = parseTiming("BD, din mein teen baar");
    expect(r.value).toBeNull();
    expect(r.choices).toHaveLength(2);
  });
  test("OD in an eye order is not once a day", () => {
    const r = parseTiming("OD", { eye: true });
    expect(r.value).toBeNull();
    expect(r.choices?.map((c) => c.label)).toContain("Right eye");
    expect(T("OD four times a day", { eye: true })).toEqual(x(4));
  });
  test("a duration is not a timing", () => expect(T("teen din")).toBeNull());
  test("choice words parse back", () => {
    for (const t of [d(1, 0, 0, 1), x(3), { kind: "every", hours: 6 }, { kind: "weekly", day: "Sunday" }, { kind: "alternate" }, { kind: "once" }, { kind: "asNeeded", maxPerDay: 3 }] as const) expect(T(timingWords(t as never))).toEqual(t);
    expect(timingText({ kind: "daily", morning: 0.5, noon: 0, evening: 0, night: 0 })).toBe("½-0-0");
  });
});

describe("amount, food, duration, strength", () => {
  test.each<[string, string | null, object | null]>([
    ["ek goli", null, { value: 1, unit: "tablet" }], ["aadhi goli", null, { value: 0.5, unit: "tablet" }], ["dedh goli", null, { value: 1.5, unit: "tablet" }], ["5 ml", null, { value: 5, unit: "ml" }], ["dhai ml", null, { value: 2.5, unit: "ml" }],
    ["do puff", null, { value: 2, unit: "puff" }], ["do boond", null, { value: 2, unit: "drop" }], ["20 units", null, { value: 20, unit: "unit" }], ["oru maathirai", null, { value: 1, unit: "tablet" }], ["அரை மாத்திரை", null, { value: 0.5, unit: "tablet" }],
    ["ek", "tablet", { value: 1, unit: "tablet" }], ["ek", null, null], ["650 mg", "tablet", null], ["raat ko lagana", null, { value: 1, unit: "application" }],
  ])("amount %s", (said, form, want) => expect(parseQuantity(said, form).value).toEqual(want));
  test("two spoons asks how many ml", () => {
    const r = parseQuantity("do chammach");
    expect(r.value).toEqual({ value: 2, unit: "spoon" });
    expect(r.choices?.[0].label).toBe("10 ml");
  });
  test.each<[string, string | null]>([
    ["khane ke baad", "after"], ["khaane se pehle", "before"], ["खाने के बाद", "after"], ["khali pet", "empty"], ["AC", "before"], ["PC", "after"], ["BBF", "before"], ["saapitta piragu", "after"], ["saapadu munnadi", "before"], ["சாப்பிட்ட பிறகு", "after"], ["உணவுக்கு முன்", "before"], ["with food", "with"], ["doodh ke saath", null], ["raat ko", null],
  ])("food %s", (said, want) => expect(parseFood(said).value).toBe(want));
  test.each<[string, object | null]>([
    ["paanch din", { days: 5 }], ["x5d", { days: 5 }], ["x 5 days", { days: 5 }], ["ek hafta", { days: 7 }], ["do hafte", { days: 14 }], ["ek mahina", { days: 30 }], ["anju naal", { days: 5 }], ["ஐந்து நாள்", { days: 5 }], ["a week", { days: 7 }], ["पांच दिन", { days: 5 }],
    ["paanch din baad", null], ["teen din se", null], ["continue", { ongoing: true }], ["ek din chhod ke", null], ["teen baar", null], ["din mein 3 baar", null],
  ])("duration %s", (said, want) => expect(parseDuration(said).value).toEqual(want));
  test.each<[string, object | null]>([
    ["650", { amounts: [650], unit: "", per: null }], ["fifty micrograms", { amounts: [50], unit: "mcg", per: null }], ["50 mg", { amounts: [50], unit: "mg", per: null }], ["1 gm", { amounts: [1000], unit: "mg", per: null }], ["250 mg per 5 mL", { amounts: [250], unit: "mg", per: 5 }], ["120/5", { amounts: [120], unit: "mg", per: 5 }], ["40/12.5", { amounts: [40, 12.5], unit: "", per: null }], ["60k", { amounts: [60000], unit: "", per: null }], ["point five mg", { amounts: [0.5], unit: "mg", per: null }], ["5 days", null],
  ])("strength %s", (said, want) => expect(parseStrength(said)).toEqual(want));
});

describe("review", () => {
  const today = "2026-04-20";
  test.each<[string, string | null]>([
    ["ek mahine baad", "2026-05-20"], ["after 7 days", "2026-04-27"], ["Come with reports on 31st sorry 7th on May okay", "2026-05-07"], ["kal aana", "2026-04-21"], ["in two weeks. Actually review in seven days", "2026-04-27"], ["next Monday", "2026-04-27"], ["2 March", "2027-03-02"], ["theek hai", null],
  ])("%s", (said, want) => expect(parseReview(said, today).value?.date ?? null).toBe(want));
});

describe("words", () => {
  test("a quote is found only as whole words", () => {
    expect(locate("Dolo 650 teen baar", "50")).toEqual([]);
    expect(locate("give 0.5 mg", "5 mg")).toEqual([]);
    expect(locate("Dolo 650, teen baar", "dolo 650 teen")).toEqual([{ start: 0, end: 14 }]);
    expect(locate("Dolo 650mg", "650")).toHaveLength(1);
    expect(locate("डोलो 650 तीन बार", "डोलो 650")).toHaveLength(1);
  });
  test("sound", () => {
    expect(alike(sound("tell me"), sound("Telma"))).toBeGreaterThan(0.85);
    expect(alike(sound("डोलो"), sound("Dolo"))).toBe(1);
    expect(alike(sound("டெல்மா"), sound("Telma"))).toBe(1);
    expect(alike(sound("Omez"), sound("Olmez"))).toBeLessThan(0.85);
    expect(alike(sound("Dolo"), sound("Folvite"))).toBeLessThan(0.6);
  });
});
