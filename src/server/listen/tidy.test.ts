import { describe, expect, it } from "vitest";
import { matchMedicine } from "@/domain/medicines";
import { numbersIn } from "@/domain/parse";
import { tidy, unglue } from "./tidy";

describe("a form word glued to a name", () => {
  it.each([
    // The two that lost whole orders in the blind test.
    ["TabletTelma. 40.", "Tablet Telma. 40."], ["TabletAzithral", "Tablet Azithral"],
    ["CapsuleOmez 20", "Capsule Omez 20"], ["SyrupCalpol", "Syrup Calpol"], ["InjectionMonocef 1 g", "Injection Monocef 1 g"], ["TabDolo 650", "Tab Dolo 650"],
    ["tablettelma 40", "tablet telma 40"], ["Tabletolo six fifty", "Tablet olo six fifty"], ["Capsulomez twenty", "Capsul omez twenty"], ["Tablet500", "Tablet 500"],
    ["Zerodol PlusTablet दो", "Zerodol Plus Tablet दो"], ["Tabletटेल्मा 40", "Tablet टेल्मा 40"],
    ["टैबलेटडोलो 650", "टैबलेट डोलो 650"], ["टैबलेटटेल्मा", "टैबलेट टेल्मा"], ["टेबलेटपैन 40", "टेबलेट पैन 40"], ["कैप्सूलओमेज़ 20", "कैप्सूल ओमेज़ 20"], ["सिरपकैलपोल", "सिरप कैलपोल"], ["इंजेक्शनमोनोसेफ", "इंजेक्शन मोनोसेफ"],
    ["டேப்லெட்டெல்மா 40", "டேப்லெட் டெல்மா 40"], ["மாத்திரைடோலோ", "மாத்திரை டோலோ"],
  ])("%s becomes %s", (heard, want) => expect(unglue(heard)).toBe(want));

  it.each([
    "2 tablets daily", "Tablets", "a tabletop", "capsules", "capsulitis of the shoulder", "Capsular pain", "Tablet Telma 40", "TABLET", "gelusil syrup", "Dropsy", "Caps lock", "tabs", "Injections",
    "टैबलेट्स", "दो टैबलेटों में", "टैबलेट", "कैप्सूल्स", "इंजेक्शनों", "सिरप के बाद", "मेरी टैबलेट",
    "டேப்லெட்டை", "மாத்திரைகள்", "மாத்திரையை", "மாத்திரைக்கு", "டேப்லெட்டுகள்",
  ])("leaves %s alone", (text) => expect(unglue(text)).toBe(text));

  it("gives each part its own time, and the name can be matched", () => {
    const said = tidy({ text: "TabletTelma. 40.", words: [{ text: "TabletTelma.", startMs: 500, endMs: 1700 }, { text: "40.", startMs: 2300, endMs: 2700 }] });
    expect(said.text).toBe("Tablet Telma. 40.");
    expect(said.words?.map((w) => w.text)).toEqual(["Tablet", "Telma.", "40."]);
    expect(said.words?.[1].startMs).toBe(1100);
    expect(matchMedicine(said.words![1].text.replace(".", ""))).toMatchObject({ status: "ok", name: "Telma" });
  });
});

describe("numbers said apart", () => {
  const word = (text: string, startMs: number, endMs: number) => ({ text, startMs, endMs });
  it("keeps forty and one apart when there was a pause between them", () => {
    const said = tidy({ text: "Telma forty one in the morning", words: [word("Telma", 0, 500), word("forty", 1100, 1500), word("one", 2100, 2300), word("in", 2300, 2400), word("the", 2400, 2500), word("morning", 2500, 3000)] });
    expect(said.text).toBe("Telma forty, one in the morning");
    expect(numbersIn(said.text).map((x) => x.n)).toEqual([40, 1]);
    expect(said.words?.[1].text).toBe("forty,");
  });
  it("leaves one number whole, and words that are not numbers alone", () => {
    expect(tidy({ text: "six twenty five", words: [word("six", 0, 300), word("twenty", 380, 700), word("five", 720, 900)] }).text).toBe("six twenty five");
    expect(tidy({ text: "Tablet Telma 40", words: [word("Tablet", 0, 300), word("Telma", 900, 1200), word("40", 1900, 2200)] }).text).toBe("Tablet Telma 40");
  });
  it("copes with a listener that gives no times", () => {
    expect(tidy({ text: "TabletTelma forty one" })).toEqual({ text: "Tablet Telma forty one" });
  });
});
