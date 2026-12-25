// Every number from 0 to 100 as it is spoken in Hindi and in Tamil. A 70-year-old's age once went missing because nobody had written எழுபது down.

import { describe, expect, test } from "vitest";
import { parseStrength } from "./parse";
import { find, plain, tokens } from "./text";

const HINDI = `शून्य एक दो तीन चार पांच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस बीस
इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस चालीस
इकतालीस बयालीस तैंतालीस चवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास इक्यावन बावन तिरपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ साठ
इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उनासी अस्सी
इक्यासी बयासी तिरासी चौरासी पचासी छियासी सतासी अट्ठासी नवासी नब्बे इक्यानवे बानवे तिरानवे चौरानवे पचानवे छियानवे सत्तानवे अट्ठानवे निन्यानवे सौ`;
const HINDI_ROMAN = `zero ek do teen chaar paanch chhe saat aath nau das gyarah barah terah chaudah pandrah solah satrah atharah unnis bees
ikkis bais teis chaubis pachees chhabbis sattais atthais untis tees iktis battis taintis chauntis paintis chhattis saintis adtis untalis chalis
iktalis bayalis taintalis chavalis paintalis chhiyalis saintalis adtalis unchas pachas ikyavan bavan tirpan chauvan pachpan chhappan sattavan atthavan unsath -
iksath basath tirsath chausath painsath chhiyasath sadsath adsath unhattar sattar ikhattar bahattar tihattar chauhattar pachattar chhihattar satattar athattar unasi assi
ikyasi bayasi tirasi chaurasi pachasi chhiyasi sattasi atthasi navasi nabbe ikyanve banve tiranve chauranve pachanve chhiyanve sattanve atthanve ninyanve sau`;
const TAMIL = `சைபர் ஒன்று இரண்டு மூன்று நான்கு ஐந்து ஆறு ஏழு எட்டு ஒன்பது பத்து பதினொன்று பன்னிரண்டு பதிமூன்று பதினான்கு பதினைந்து பதினாறு பதினேழு பதினெட்டு பத்தொன்பது இருபது
இருபத்தொன்று இருபத்திரண்டு இருபத்துமூன்று இருபத்துநான்கு இருபத்தைந்து இருபத்தாறு இருபத்தேழு இருபத்தெட்டு இருபத்தொன்பது முப்பது முப்பத்தொன்று முப்பத்திரண்டு முப்பத்துமூன்று முப்பத்துநான்கு முப்பத்தைந்து முப்பத்தாறு முப்பத்தேழு முப்பத்தெட்டு முப்பத்தொன்பது நாற்பது
நாற்பத்தொன்று நாற்பத்திரண்டு நாற்பத்துமூன்று நாற்பத்துநான்கு நாற்பத்தைந்து நாற்பத்தாறு நாற்பத்தேழு நாற்பத்தெட்டு நாற்பத்தொன்பது ஐம்பது ஐம்பத்தொன்று ஐம்பத்திரண்டு ஐம்பத்துமூன்று ஐம்பத்துநான்கு ஐம்பத்தைந்து ஐம்பத்தாறு ஐம்பத்தேழு ஐம்பத்தெட்டு ஐம்பத்தொன்பது அறுபது
அறுபத்தொன்று அறுபத்திரண்டு அறுபத்துமூன்று அறுபத்துநான்கு அறுபத்தைந்து அறுபத்தாறு அறுபத்தேழு அறுபத்தெட்டு அறுபத்தொன்பது எழுபது எழுபத்தொன்று எழுபத்திரண்டு எழுபத்துமூன்று எழுபத்துநான்கு எழுபத்தைந்து எழுபத்தாறு எழுபத்தேழு எழுபத்தெட்டு எழுபத்தொன்பது எண்பது
எண்பத்தொன்று எண்பத்திரண்டு எண்பத்துமூன்று எண்பத்துநான்கு எண்பத்தைந்து எண்பத்தாறு எண்பத்தேழு எண்பத்தெட்டு எண்பத்தொன்பது தொண்ணூறு தொண்ணூற்றொன்று தொண்ணூற்றிரண்டு தொண்ணூற்றுமூன்று தொண்ணூற்றுநான்கு தொண்ணூற்றைந்து தொண்ணூற்றாறு தொண்ணூற்றேழு தொண்ணூற்றெட்டு தொண்ணூற்றொன்பது நூறு`;
/** The same numbers the way they are said, from 21 to 99. */
const TENS: [number, string, string][] = [[20, "இருபத்", "irubath"], [30, "முப்பத்", "muppath"], [40, "நாப்பத்", "naappath"], [50, "அம்பத்", "ambath"], [60, "அறுபத்", "arubath"], [70, "எழுபத்", "ezhubath"], [80, "எண்பத்", "enbath"], [90, "தொண்ணூத்", "thonnooth"]];
const ONES: [string, string][] = [["ஒண்ணு", "onnu"], ["ரெண்டு", "rendu"], ["மூணு", "moonu"], ["நாலு", "naalu"], ["அஞ்சு", "anju"], ["ஆறு", "aaru"], ["ஏழு", "ezhu"], ["எட்டு", "ettu"], ["ஒம்பது", "ombadhu"]];

const read = (words: string) => tokens(words).map((t) => t.n);

describe("0 to 100", () => {
  test.each([["Hindi", HINDI], ["Hindi in English letters", HINDI_ROMAN], ["Tamil", TAMIL]])("%s", (_, all) => {
    const words = all.split(/\s+/);
    expect(words.length).toBe(101);
    expect(words.flatMap((w, n) => (w === "-" || JSON.stringify(read(w)) === `[${n}]` ? [] : [`${n} ${w}: ${read(w)}`]))).toEqual([]);
    // The same word before "years" and before "mg", as an age and as a strength.
    for (const tail of ["years", "mg"]) expect(words.flatMap((w, n) => (w === "-" || n === 0 || read(`${w} ${tail}`)[0] === n ? [] : [`${n} ${w} ${tail}`]))).toEqual([]);
  });
  test("Tamil as it is said, in two words", () => {
    for (const [tens, ta, roman] of TENS) ONES.forEach(([one, said], i) => expect([read(`${ta}தி ${one}`), read(`${roman}i ${said}`)], `${tens + i + 1}`).toEqual([[tens + i + 1], [tens + i + 1]]));
  });
  test("other spellings", () => {
    for (const [w, n] of [["ஒம்பது", 9], ["பதினோரு", 11], ["இருபத்தோரு", 21], ["இருபத்தஞ்சு", 25], ["நாப்பது", 40], ["அம்பது", 50], ["எழுபத்தஞ்சு", 75], ["irubathanju", 25], ["ezhubadhu", 70], ["उन्यासी", 79], ["सत्तासी", 87], ["paintees", 35], ["bawan", 52]] as const) expect(read(w), w).toEqual([n]);
  });
});

test("hundreds and common strengths", () => {
  for (const [words, n] of [
    ["डेढ़ सौ", 150], ["ढाई सौ", 250], ["सवा सौ", 125], ["पौने दो सौ", 175], ["साढ़े तीन सौ", 350], ["पांच सौ", 500], ["छह सौ पच्चीस", 625], ["छह सौ पचास", 650], ["एक सौ पच्चीस", 125], ["एक हज़ार", 1000], ["तीन सौ पचहत्तर", 375], ["साढ़े सात", 7.5], ["ढाई", 2.5],
    ["dedh sau", 150], ["dhai sau", 250], ["sawa sau", 125], ["paanch sau", 500], ["chhe sau pachees", 625], ["chhe sau pachas", 650], ["do sau", 200], ["chaar sau", 400], ["ek hazaar", 1000], ["saadhe saat", 7.5],
    ["ஐநூறு", 500], ["அறுநூத்தி ஐம்பது", 650], ["அறுநூற்றி இருபத்தைந்து", 625], ["இருநூத்தி ஐம்பது", 250], ["நூத்தி இருபத்தஞ்சு", 125], ["முன்னூத்தி எழுபத்தஞ்சு", 375], ["நானூறு", 400], ["ஆயிரம்", 1000], ["இரண்டரை", 2.5],
    ["ainooru", 500], ["arunoothi ambadhu", 650], ["irunoothi ambadhu", 250],
  ] as const) {
    expect(read(words), words).toEqual([n]);
    expect(parseStrength(`${words} mg`)?.amounts, words).toEqual([n]);
  }
});

test("near misses: 'saath' is 'with' until years or a unit follow", () => {
  expect(read("khane ke saath").filter((n) => n !== undefined)).toEqual([]);
  expect(plain("paani ke saath lena")).toContain("saath");
  expect(read("saath saal")[0]).toBe(60);
  expect(find(plain("7 din ke saath"), "60")).toBeNull();
  // A dose pattern stays three numbers.
  expect(read("ek zero ek")).toEqual([1, 0, 1]);
});
