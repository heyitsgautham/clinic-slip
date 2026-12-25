import { describe, expect, it } from "vitest";
import { facts, markName, overlap, sameName, sound, withDigits, wordErrors } from "./score";

describe("names by sound", () => {
  it.each([
    ["ग्लाइकोमेट", "Glycomet"], ["डोलो", "Dolo"], ["टेल्मा", "Telma"], ["जिंक", "Zinc"], ["पैन डी", "Pan D"], ["ग्लाइकोमेट जीपी", "Glycomet GP"],
    ["ज़ीफि", "Zifi"], ["क्लोर्थलिडोन", "Chlorthalidone"], ["रोज़ुवास", "Rosuvas"], ["Azithral", "azithral"], ["फेनरगन", "Phenergan"], ["Augmentin", "ऑगमेंटिन"], ["டோலோ", "Dolo"], ["டெல்மா", "Telma"], ["ஆக்மென்டின்", "Augmentin"], ["பான் டி", "Pan D"], ["ஷெல்கால்", "Shelcal"],
  ])("%s is %s", (a, b) => expect(sameName(sound(a), sound(b))).toBe(true));

  it.each([
    ["Omez", "Olmez"], ["Dolo", "duro"], ["Prednisone", "Prednisolone"], ["Azithral", "Azithro"], ["Dolo", "दोनों"], ["Pan D", "Pan L"], ["Calpol", "Carpool"], ["தோலு", "Telma"], ["ஓமெஸ்", "Olmez"],
  ])("%s is not %s", (a, b) => expect(sameName(sound(a), sound(b))).toBe(false));

  it("finds the name inside a sentence and reports what was heard instead", () => {
    expect(markName("डोलो", "and take Dolo 500 mg tablet").result).toBe("right");
    expect(markName("Dolo", "and take duro 500 mg tablet")).toMatchObject({ result: "changed", heard: "duro" });
    expect(markName("Folitrax", "सुबह शाम खाने के बाद").result).toBe("missed");
  });
});

describe("numbers", () => {
  it.each([
    ["फाइव हंड्रेड", "500"], ["six fifty", "650"], ["सिक्स ट्वेंटी फाइव", "625"], ["साठ हज़ार", "60000"], ["60,000", "60000"], ["60K", "60000"], ["साढ़े सात", "7.5"],
    ["आधी", "0.5"], ["ढाई", "2.5"], ["५००", "500"], ["twenty five", "25"], ["forty", "40"], ["चौदह", "14"], ["सौ", "100"], ["hundred", "100"], ["हज़ार", "1000"], ["सौ पच्चीस", "125"],
    ["அறுநூத்தி ஐம்பது", "650"], ["ஆறு நூறு இருபத்து ஐந்து", "625"], ["நூத்தி முப்பது", "130"], ["எண்பத்தி நாலு", "84"], ["அரை", "0.5"],
  ])("%s is %s", (said, digits) => expect(withDigits(said)).toEqual([digits]));

  it("keeps separate numbers separate", () => {
    expect(withDigits("75 by 10")).toEqual(["75", "by", "10"]);
    expect(withDigits("500 दो बार")).toEqual(["500", "2", "बार"]);
    expect(withDigits("Telma forty, one at night")).toEqual(["Telma", "40", "1", "at", "night"]);
  });
});

describe("facts", () => {
  it("reads the same facts from either script", () => {
    const a = facts("डोलो 500 एमजी टैबलेट दिन में दो बार, खाने के बाद, फॉर थ्री डेज");
    const b = facts("Dolo 500 mg tablet दिन में 2 बार, after food, for 3 days");
    expect(a).toEqual(b);
    expect(a).toEqual({ numbers: ["500", "2", "3"], strengths: ["500 mg"], timing: ["after food", "2 times", "3 days"], noes: 0 });
  });
  it("reads Tamil timing and refusals", () => {
    expect(facts("டோலோ 650, ஒரு நாளைக்கு மூணு வேளை, சாப்பாட்டுக்கு அப்புறம், மூணு நாள்")).toEqual({ numbers: ["650", "3", "3"], strengths: [], timing: ["after food", "3 times", "1 days", "3 days"], noes: 0 });
    expect(facts("வாந்தி இல்லை, மாத்திரை வேண்டாம்").noes).toBe(2);
  });
  it("counts every no", () => {
    expect(facts("नहीं नहीं, Augmentin नहीं देना").noes).toBe(3);
    expect(facts("साँस में तकलीफ है").noes).toBe(0);
  });
  it("counts missing and invented items", () => {
    expect(overlap(["500 mg", "5 ml"], ["500 mg", "5 mg"])).toEqual({ said: 2, heard: 1, extra: 1 });
  });
});

it("does not count a change of script as a word error", () => {
  expect(wordErrors("आफ्टर मील्स फॉर फाइव डेज", "after meals for 5 days").errors).toBe(0);
  expect(wordErrors("साँस में तकलीफ नहीं", "साँस में तकलीफ")).toEqual({ errors: 1, words: 4 });
});
