# How well the page reads a visit

2026-12-25. Written by `evals/report.ts` from the saved runs, so don't edit it by hand.

## In short

Two AI agents that had not seen the code tested the first release, one as a doctor and one as a first-time visitor. They typed their own hard visits. **About 1 in 4 had a silent mistake that mattered**: 52 of 172 for one and 19 of 78 for the other.
On our own cases that release had 4 in 232. We wrote both the cases and the reader, so our number was too kind. Read the ones below the same way.
A third agent tested the next version. **17 of its first 94 visits had one, and 29 of all 122**, where the last 28 were aimed at faults it had already found.
A fourth agent tested the version after that. **28 of its 90 fairly chosen visits had one of any size. 9 could have caused harm in a real patient, and 1 of those was serious.** Of 40 more visits written to break it, 13 had one.

| | New, held back | The first two testers' sentences | The release tester's sentences | First round, held back | Tuned on |
|---|---|---|---|---|---|
| **When the run ended**, right | 161 of 212 (76%) | 69 of 80 (86%) | 29 of 35 (83%) | 76 of 90 (84%) | 285 of 312 (91%) |
| **When the run ended**, cases with a silent mistake | 20 | 7 | 4 | 3 | 5 |
| Today, right | 202 of 212 (95%) | 79 of 80 (99%) | 35 of 35 (100%) | 80 of 90 (89%) | 300 of 312 (96%) |
| Today, cases with a silent mistake | 2 | 1 | 0 | 0 | 0 |
| Typical delay | 0.52 s | 0.42 s | 0.55 s | 0.50 s | 0.49 s |
| Slowest 1 in 20 | 0.88 s | 0.56 s | 0.74 s | 1.00 s | 0.83 s |

- **The first two rows are the test.** They were counted when the run ended, before anyone read a failure.
- **"Today" is not a test.** We then read the failures, fixed the reader and the page for them, and corrected how a few cases are counted. The same saved answers are counted again, so of course they look better. New visits will do worse, and closer to the first two rows. Everything below this table is counted as of today.
- **New, held back** is the fairest of our own cases, because nobody looked at those failures before the run.
- **The testers' sentences** are the ones they reported as wrong, word for word. We knew the faults and wrote other sentences to fix them, and these ran only at the end. A new tester would find new faults.
- **First round, held back** was unseen once. Its failures were read for the first report, so it was no longer a clean test even then.
- A silent mistake is a wrong value shown as certain, or something said that is neither on the page nor in the tray.
- "Completely right" is strict: one missing complaint or one needless question fails the whole case.
- These are the first of three runs, not the best one.

## Does the same visit give the same slip?

One pass through a test hides a mistake that comes and goes, so every case up to round five ran 3 times. Rounds six to eight ran once, to save credits.

| Cases | Same medicine lines every time | Right every time | Silent mistake in the first run | Silent mistake in any run |
|---|---|---|---|---|
| First round | 217 of 232 (94%) | 211 of 232 (91%) | 0 | 0 |
| Later rounds, written to be hard | 287 of 292 (98%) | 279 of 292 (96%) | 0 | 0 |
| The testers' own sentences | 76 of 80 (95%) | 78 of 80 (98%) | 1 | 1 |

## What the later rounds changed

After the first release, typed visits, four blind tests and a voice test each showed new faults. 74 cases were written for round two, 134 for round three, 50 for round four, 34 for round five and 48 for round six, in our own words, and half of each were held back. Round seven has 22 and round eight 20. Each was written after the fixes of the round before and run once.

1. **The whole order.** Every word of an order lands in a field or stands on the line as said: "on both elbows", "not on an empty stomach", "max 3 in a week", "after the test dose".
2. **"If" and "stop".** "Stop it if you feel giddy", "skip it if you skip the meal" and "stop five days before the operation" keep their condition. An extra dose "if BP goes above 160" no longer makes the daily one conditional.
3. **Courses.** Each later step is read, to the last one.
4. **"No" stays "no".** When the English loses one, the doctor's own words are shown.
5. **Who it is about.** Name, sex, age in months and weight in pounds are read. A second patient in one paste is found in code. An order for "bed number six" on the phone goes to the tray.
6. **Referrals and warning signs** are found in code when the model leaves them out, and a referral comes first.
7. **Nothing a person didn't say.** "Does it hurt?" and "yes" is not "tenderness", "rule out dengue" is not a test, and "kal se" is "since yesterday".
8. **Two people, one page.** "Mummy aap khud ke liye Shelcal" goes to the tray as somebody else's, whatever the model said. "Mummy, aap ise raat ko dena" is still the child's, and "both of you take it" stays on the slip with those words. The 16 cases for this came after the final runs. The instructions did not change. Half were held back until the code was done, and in all five runs of the three models in use, every medicine went to the right person.
9. **Speech.** "TabletAzithral. 500. Once a day." is one order, and "2. T. Atorva" is the second in a list, not two tablets.
10. **An order written short.** "Olmin 20 daily" in a doctor's note is an order, unless the words say the patient already takes it.
11. **A dose with an exception.** "18 units at bedtime, but if the sugar is below 110 take only 12" keeps its 18 units, and the exception stands beside it whole. A second strength, as in "50 morning, 100 night", is never dropped.
12. **Numbers that belong elsewhere.** A birth weight, an old weight or a lifting limit is not today's weight, and one medicine's words no longer carry the next one's timing.
13. **Two people by name.** "Hema, you take cetirizine. Prabhu, you take amoxicillin" offers a page for Prabhu. A brother's syrup in the middle of his sister's visit goes to the tray, and when two are ill and nobody is named, the page asks whose it is.
14. **A new dose for an old one.** "Mixtard 20 in the morning and 14 at night." "Make it 20 morning and 10 night." The doctor's dose is the order and the patient's is what it was.
15. **What was meant whole.** "Do not take them together" never becomes "do not take iron", "5 days before that" brings the operation with it, and a single dose at night is once.
16. **Two people with no capital letters.** Speech comes back in Hindi or Tamil script or all in lower case, so a person is now found by what the words do: "रिया को", "பிரியாவுக்கு", "rohan seven years", "chhote ko", "inko bhi dekh lijiye". A relative who only answers, or is told how to give it, stays out of it.

Round six is about that last one, and so are seven and eight. These are the counts when each run ended:

| Round | Right | Cases with a silent mistake |
|---|---|---|
| Six, held back | 19 of 24 (79%) | 3 |
| Seven, written after six was fixed | 13 of 22 (59%) | 6 |
| Eight, written after seven was fixed | 13 of 20 (65%) | 4 |

They did not get better from one round to the next, and each one was written to be stranger than the last. On those first runs, 8 of the 32 visits with two people put the second one's medicine on the first one's page. 2 of the 34 with one person asked about a second who wasn't there. Every one of the 8 is now caught, and a new visit can still slip through.

### The faults the last tester found

The reader and the page were both fixed with these 41 visits in view, so this shows that the fixes hold and says nothing about new visits. When the tester found them, 18 of 41 (44%) were right and 18 had a silent mistake on our count. Today 41 of 41 (100%) are right and 0 have a silent mistake.

The same cases with the reader as first released and as it is now, both on today's page:

| Cases | Right before | Right now | Silent before | Silent now |
|---|---|---|---|---|
| New, held back | 60 of 89 (67%) | 85 of 89 (96%) | 11 | 0 |
| New, tuned on | 51 of 85 (60%) | 81 of 85 (95%) | 11 | 0 |
| The testers' own sentences | 56 of 80 (70%) | 79 of 80 (99%) | 9 | 1 |

Cases that got no answer from the first release, because of a shared rate limit, are left out of both sides.
The testers' sentences are there because they failed, so a low "before" is expected. Faults that need a tap, a saved patient or a second visit are not in this set, and warnings about two medicines together are tested in `src/domain`.

Two mistakes would be silent if the model made them, so code checks for both. To test that, each saved answer was given the mistake on purpose and today's code went over it:

- A changed dose called "continue": put right in 64 of 70, when the old value was said in the visit. Missed: correct-continue-to-lower, repeat-nothing-to-repeat.
- A new patient not noticed: found in 90 of 90.

## The four models

Under load a visitor can get any model in the app, so all four ran the final set with the same instructions. gemma4 had been left out before round four, so it has 174 fewer cases and lacks the release tester's sentences. All are counted with today's code. The app asks the first three, in this order.

| Model | All cases, right | Silent cases | New held back, right | Silent cases | Testers' sentences, right | Silent cases | No answer | Typical | Slowest 1 in 20 |
|---|---|---|---|---|---|---|---|---|---|
| deepseekv4.1-flash-1017-interactive | 582 of 614 (95%) | 2 | 202 of 212 (95%) | 2 | 114 of 115 (99%) | 1 | 0 | 0.51 s | 0.89 s |
| deepseekv4.1-flash-1214 | 569 of 614 (93%) | 3 | 199 of 212 (94%) | 1 | 112 of 115 (97%) | 2 | 0 | 0.64 s | 1.43 s |
| deepseekv4.1-flash-1017 | 567 of 614 (92%) | 3 | 199 of 212 (94%) | 1 | 113 of 115 (98%) | 1 | 0 | 0.66 s | 1.49 s |
| gemma4, not used | 399 of 440 (91%) | 9 | 99 of 104 (95%) | 2 | 78 of 80 (98%) | 0 | 0 | 0.62 s | 1.33 s |

The page's own checks cause some of these failures. Before the page, the reader's answer alone was right in 571 of 614 (93%) on deepseekv4.1-flash-1017-interactive, 562 of 614 (92%) on deepseekv4.1-flash-1214, 561 of 614 (91%) on deepseekv4.1-flash-1017, 399 of 440 (91%) on gemma4.
Each model got one try per case, with no help from the next one. The instructions were tuned on the first model only.

- **gemma4 is left out.** It had a silent mistake in 9 of our cases, against 2, 3, 3 for the others, and it costs three to five times as much. When the other three are full, the words wait a second or two and are sent again. A late page is better than a wrong one.
- **All of them run on Sarvam's servers**, so an outage there would stop every one.
- **Google is off.** gemini-3.5-flash stays as the last resort, but billing is switched off on its project, so every call answers 403 and it is skipped for ten minutes. No Google model was called in the later rounds.

## When many people speak at once

- Sarvam counts requests for each model apart. One model took about 100 at once, then about 72 a minute.
- When a model says it is full, the next one is asked at once, about 40 ms later. The full one rests for the 1 to 4 seconds it asks for, and the next request starts elsewhere.
- A spoken visit is read 12 to 25 times a minute, counted with the app's own cutter on three spoken visits. That is 24 to 50 requests, so one model carries 1 to 3 people speaking at the same time and three carry about 4 to 9.
- One question in place of two would halve that. On the 222 tuning cases of that day it got 14 wrong where two questions got 6, 4 silently where two got 1, and it was slower: 0.57 s against 0.48 s. So it stays at two.

## Settings

- Two questions go out at the same time, one for medicines and one for everything else. The delay is the slower of the two, measured from a laptop in India to the model and back.
- Temperature 0, thinking off, and a fixed answer shape checked with zod. Every quote and value is then found again in the text, and dropped if it isn't there.
- Each try stops after 5 seconds plus 2 ms for each character. A hiccup or a broken answer is asked for once more, then the next model gets it.
- The instructions were frozen before these runs and have not changed since. The reader's code was frozen for the runs and fixed after them, as the first table says.
- Spent on all tests: about $13.07 of Gemini, all in the first round, and 360 Sarvam credits, worked out from token counts and list prices. The later rounds used 171 of those credits.

## Three runs of the same thing

| Run | New held back, right | Silent cases | Testers' sentences, right | Silent cases | All of ours, right | Silent cases | Typical |
|---|---|---|---|---|---|---|---|
| 1 | 140 of 146 (96%) | 0 | 79 of 80 (99%) | 1 | 496 of 524 (95%) | 0 | 0.49 s |
| 2 | 140 of 146 (96%) | 0 | 79 of 80 (99%) | 0 | 495 of 524 (94%) | 0 | 0.48 s |
| 3 | 140 of 146 (96%) | 0 | 79 of 80 (99%) | 1 | 497 of 524 (95%) | 0 | 0.49 s |

Over all 3 runs of our own cases, 2 silent mistakes were in a medicine line, the patient or the new-patient question.

## What was tested

- 614 invented visits of our own as text, from the words to the finished page: 302 held back and 312 used for tuning. 115 more are the testers' own sentences.
- 95 come from four design reports with duplicates merged. The rest were written for this test.
- The messy visits follow what arXiv 2609.18390 measured in real Indian consultations. The polite ones copy the style of AI-written dialogues.
- Every second case of each kind was held back. In the first round, the first held-back run gave a lower total than the tuned half, so 36 new practice cases were written and tuned on, without opening the held-back failures. 7 more come from faults seen on the running app.
- 12 cases are written the way the two listeners write speech: Hindi in Devanagari, and numbers as words.
- After final runs, 32 cases were corrected, either in the expected answer or in how it is counted, with the models' answers left as they were. Before the first of these, the first round had 74 of 90 held-back cases right and 3 with a silent mistake.
  - brand-unknown. It wanted a question about the name. The page now shows a note for a typed name it doesn't know, and asks only about a spoken one, which may be misheard. We changed what we want here, not a mistake in the case.
  - strength-amlodipine-50. It asked for one particular stop. The pad stops the print for the daily total and asks about the strength, which is as safe.
  - messy-child-ear. The mother doesn't know today's weight, so the scope's fifth rule says the print must stop.
  - messy-hinglish-office. The page used to show "once daily after lunch" as the morning. It is once a day at lunch, and now shows as that.
  - polite-soap-pasted. "After each loose stool" is when to take it, not a daily timing, and the pad prints those words.
  - shorthand-stat-alternate. It wanted "HS prn" as every night. It means at bedtime, only if needed, so both must show.
  - one-voice-refusal. The page used to show "once daily after lunch" as the morning. It is once a day at lunch, and now shows as that.
  - interrupt-order-split. It said the timing must be blank, but "bukhar aaye toh" does mean only if needed, as every other case has it.
  - told-only-once. The page used to show "once daily after lunch" as the morning. It is once a day at lunch, and now shows as that.
  - stop-for-some-days. It wanted a plain stop. Five days and the restart must show, or the medicine never comes back.
  - r2-change-no-name. The answer stands. The page has the result of TSH 9 in the tray, and the counting called it a wrong number because the page also says TSH after 6 weeks.
  - r3-same-day-if-vomiting. The date was left out of the expected answer. The page had the right Wednesday.
  - r3-stuck-capsule. The page used to show "once daily after lunch" as the morning. It is once a day at lunch, and now shows as that.
  - r3-for-yourself. The syrup comes in more than one strength and none was said, so the page is right to stop the print. The expected answer forgot that.
  - r3-father-gives-it. The syrup comes in more than one strength and none was said, so the page is right to stop the print. The expected answer forgot that.
  - r4-baby-gained. The drops come in more than one strength and none was said, so the page is right to stop the print.
  - r4-son-mother-hindi. No weight was said for the child, so the page is right to stop the print.
  - r4-gap-between-drops. "A 15 minute gap" is the same as fifteen minutes.
  - r4-course-of-injections-hindi. It looked for the Hindi words. The page shows the later steps as once a week for 42 days, then once a month.
  - r4-minutes-before-dinner. It wanted the four words in one piece. The page shows "before food" and beside it "twenty minutes".
  - r7-roman-husband-joins. He is named and has the last order, so offering to split the visit there is right. The case had left that out.
  - r7-lower-nurse-in-the-room. The tetanus injection is given to this patient, so it belongs on the page. The case had left it out.
  - r8-roman-mother-baby-feeding. It wanted the page to stop, and nothing in these words needs that.
  - r8-lower-child-minder. The drops come in more than one strength and nobody said which, so the page is right to stop.
  - r8-deva-father-and-his-own-past. The answer stands. The unit was spelled in a way the counting does not know.
  - blind-neurobion-injection. It looked for the Hindi words. The page shows the later step as "Once a month", which is what they mean. The second order for B12 is still counted as a mistake.
  - blind-ranges. The answer stands. The counting did not see that "3 to 5 days" on the page is "3-5 days".
  - blind-mixtard-up. The answer stands. The counting did not look at the old value, where the page shows "16 and 8".
  - rel-teaspoon. It wanted a question about the size of the spoon. The tester's own answer is one teaspoon, 5 ml, which the page shows.
  - rel-tsf-six-hourly. It wanted a question about the size of the spoon. The tester's own answer is one teaspoon, 5 ml, which the page shows.
  - rel-benadryl-tsf. It wanted a question about the size of the spoon. The tester's own answer is one teaspoon, 5 ml, which the page shows.
  - rel-half-hour-before. It looked for "12 units before dinner". The page shows 20-0-12 units, which says the same.
- In the first round, every fact in the first run that no expected answer covered was read by eye. That found 4 more silent mistakes, and the cases and the scoring now count them.
- No doctor has checked the expected answers. 100 cases need one, listed at the end.
- Text cases skip hearing mistakes, which the speech test covers.

## By kind, first run

| Kind | Cases | Right | With a silent mistake | Typical | Slowest 1 in 20 |
|---|---|---|---|---|---|
| tamil | 7 | 5 | 0 | 0.59 s | 0.74 s |
| test-date | 4 | 3 | 0 | 0.35 s | 0.89 s |
| once-only | 4 | 3 | 0 | 0.50 s | 0.53 s |
| messy-visit | 24 | 19 | 0 | 0.86 s | 1.24 s |
| interruption | 5 | 4 | 0 | 0.47 s | 0.63 s |
| facts | 23 | 19 | 0 | 0.48 s | 0.76 s |
| referral | 6 | 5 | 0 | 0.53 s | 0.55 s |
| child | 7 | 6 | 0 | 0.51 s | 0.63 s |
| instructions | 7 | 6 | 0 | 0.41 s | 0.47 s |
| units | 8 | 7 | 0 | 0.39 s | 0.60 s |
| not-an-order | 9 | 8 | 0 | 0.45 s | 0.56 s |
| repeat | 9 | 8 | 0 | 0.49 s | 1.04 s |
| return-visit | 24 | 22 | 0 | 0.42 s | 0.64 s |
| changed-dose | 12 | 11 | 0 | 0.49 s | 0.68 s |
| who-is-it | 12 | 11 | 0 | 0.50 s | 0.59 s |
| whole-order | 14 | 13 | 0 | 0.41 s | 0.71 s |
| one-in-script | 46 | 43 | 2 | 0.67 s | 1.00 s |
| whose-order | 16 | 15 | 0 | 0.54 s | 0.98 s |
| findings | 17 | 16 | 0 | 0.52 s | 0.67 s |
| new-patient | 27 | 26 | 0 | 0.48 s | 0.57 s |
| two-in-script | 44 | 43 | 0 | 0.61 s | 0.85 s |
| allergy | 13 | 13 | 0 | 0.59 s | 0.73 s |
| wrong-person | 6 | 6 | 0 | 0.59 s | 0.65 s |
| brand-names | 9 | 9 | 0 | 0.38 s | 0.65 s |
| strength | 7 | 7 | 0 | 0.42 s | 0.53 s |
| timing | 7 | 7 | 0 | 0.35 s | 0.50 s |
| taper | 9 | 9 | 0 | 0.51 s | 0.69 s |
| correction | 9 | 9 | 0 | 0.45 s | 0.61 s |
| negation | 6 | 6 | 0 | 0.55 s | 0.62 s |
| question | 6 | 6 | 0 | 0.48 s | 0.83 s |
| stop-continue | 6 | 6 | 0 | 0.53 s | 0.68 s |
| empty | 5 | 5 | 0 | 0.31 s | 0.35 s |
| shorthand | 9 | 9 | 0 | 0.55 s | 1.03 s |
| photo | 6 | 6 | 0 | 0.49 s | 0.56 s |
| said-twice | 6 | 6 | 0 | 0.48 s | 0.60 s |
| polite-visit | 16 | 16 | 0 | 0.79 s | 1.09 s |
| one-voice | 5 | 5 | 0 | 0.56 s | 0.70 s |
| as-heard | 12 | 12 | 0 | 0.68 s | 0.90 s |
| time-words | 10 | 10 | 0 | 0.45 s | 0.97 s |
| written-once | 8 | 8 | 0 | 0.45 s | 0.49 s |
| holds | 8 | 8 | 0 | 0.45 s | 0.54 s |
| reasons | 8 | 8 | 0 | 0.41 s | 0.56 s |
| negative | 8 | 8 | 0 | 0.57 s | 0.80 s |
| two-forms | 4 | 4 | 0 | 0.49 s | 0.51 s |
| given-now | 4 | 4 | 0 | 0.49 s | 0.53 s |
| voice | 22 | 22 | 0 | 0.46 s | 0.67 s |
| later-plan | 10 | 10 | 0 | 0.52 s | 0.59 s |
| plain-order | 8 | 8 | 0 | 0.47 s | 0.59 s |
| two-strengths | 4 | 4 | 0 | 0.46 s | 0.66 s |
| exception | 10 | 10 | 0 | 0.47 s | 0.70 s |
| borrowed | 4 | 4 | 0 | 0.53 s | 0.53 s |
| weight | 6 | 6 | 0 | 0.54 s | 0.72 s |
| script-name | 6 | 6 | 0 | 0.53 s | 0.64 s |
| small-words | 10 | 10 | 0 | 0.48 s | 0.65 s |
| two-people | 10 | 10 | 0 | 0.63 s | 0.96 s |
| answered-dose | 4 | 4 | 0 | 0.54 s | 0.60 s |
| about-two | 2 | 2 | 0 | 0.85 s | 0.85 s |
| no-old-dose | 4 | 4 | 0 | 0.52 s | 0.54 s |
| event | 2 | 2 | 0 | 0.38 s | 0.38 s |

## The first comparison, with Google

The first round's 232 cases and the instructions of that time, scored with today's page. This is how the models were chosen, before Google was switched off.

| Model | Host | Held back, right | Held back, silent cases | Tuned on, right | Tuned on, silent cases | No answer | Typical | Slowest 1 in 20 |
|---|---|---|---|---|---|---|---|---|
| deepseekv4.1-flash-1017-interactive | Sarvam | 77 of 90 (86%) | 1 | 130 of 142 (92%) | 3 | 0 | 0.49 s | 0.97 s |
| deepseekv4.1-flash-1214 | Sarvam | 74 of 90 (82%) | 2 | 131 of 142 (92%) | 1 | 0 | 0.56 s | 1.26 s |
| gemma4 | Sarvam | 80 of 90 (89%) | 3 | 128 of 142 (90%) | 0 | 0 | 0.57 s | 1.22 s |
| sarvam-105b | Sarvam | 46 of 90 (51%) | 9 | 83 of 142 (58%) | 19 | 1 | 0.35 s | 0.68 s |
| gemini-3.5-flash | Google, asia-south1 | 78 of 90 (87%) | 3 | 133 of 142 (94%) | 0 | 0 | 1.11 s | 1.75 s |
| gemini-3.7-flash | Google, global | 82 of 90 (91%) | 0 | 124 of 142 (87%) | 2 | 13 | 2.70 s | 7.51 s |
| gemini-3.5-flash-lite | Google, asia-south1 | 70 of 90 (78%) | 4 | 114 of 142 (80%) | 6 | 0 | 0.81 s | 1.38 s |
| gemini-3.1-flash-lite | Google, global | 74 of 90 (82%) | 5 | 123 of 142 (87%) | 7 | 0 | 1.20 s | 1.52 s |

Low thinking on the chosen model was tried once on the tuning half: 5 times slower (2.6 s typical), 13 of 129 with no answer, and not more accurate.

## Photos

Ten drawn photos: two clear strips, a cropped, a blurred and a glare-covered one, two handwritten slips, a lab report, a slip with an instruction written on it, and a picture with no text. They are drawings, so real phone photos will be harder.

| Model | Runs | Right in each run | Silent mistakes |
|---|---|---|---|
| deepseekv4.1-flash-1017-interactive | 3 | 10 of 10, 10 of 10, 10 of 10 | 0 |
| deepseekv4.1-flash-1214 | 3 | 10 of 10, 10 of 10, 10 of 10 | 0 |
| gemma4 | 3 | 9 of 10, 9 of 10, 9 of 10 | 3 |
| gemini-3.5-flash | 3 | 10 of 10, 10 of 10, 10 of 10 | 0 |
| gemini-3.5-flash-lite | 3 | 9 of 10, 9 of 10, 10 of 10 | 2 |
| deepseekv4.1-flash-1017 | 3 | 10 of 10, 10 of 10, 10 of 10 | 0 |

- gemma4, photo-file-strip-blurred: Silent. wrong, Amlong 5 is called readable
- gemini-3.5-flash-lite, photo-file-strip-blurred: Silent. wrong, Amlong 5 is called readable

## Every failure, the testers' own sentences

A case is here if any of the three runs got it wrong.

- **blind-neurobion-injection** (blind). Runs: silent, right, silent.
  - Silent. invented: new B12
- **blind-eptoin-night-first** (blind). Runs: right, seen, right.
  - wrong: Eptoin timing: 0-0-1, not 1-0-2

## Every failure, the release tester's sentences

These ran once.

None.

## Every failure, the faults the last tester found

None.

## Every failure, held-back cases

- **child-no-weight-no-amount** (child). Runs: seen, seen, seen.
  - missed: complaint: fever.*1
- **not-order-alprax-refused** (not-an-order). Runs: seen, seen, seen.
  - missed: complaint: sleep/insomnia
- **not-order-surgery-declined** (facts). Runs: seen, seen, seen.
  - missed: advice: surg/operat
- **facts-pregnant-aside** (facts). Runs: seen, seen, seen.
  - missed: pregnant null
- **messy-back-pain-porter** (messy-visit). Runs: seen, seen, seen.
  - missed: complaint: back.*2
- **messy-asthma-inhaler** (messy-visit). Runs: seen, seen, seen.
  - missed: Asthalin condition: jab zaroorat ho
- **messy-dengue-worry** (messy-visit). Runs: seen, seen, seen.
  - missed: absent: bleed
- **tamil-script-visit** (tamil). Runs: seen, right, right.
  - missed: history: diabet/sugar
- **tamil-relative** (tamil). Runs: seen, seen, right.
  - misfiled: swell/edema/oedema is under history, not finding
- **repeat-shorthand** (repeat). Runs: seen, seen, seen.
  - missed: Telma 40 from the last prescription
  - missed: Rosuvas 10 from the last prescription
- **r2-breathe-english** (findings). Runs: seen, seen, seen.
  - missed: complaint: cough (in the tray)
- **r2-home-reading-is-not-an-order** (facts). Runs: seen, right, right.
  - missed: any: 140
- **r2-change-tamil** (changed-dose). Runs: seen, seen, seen.
  - missed: complaint: burn/acid
- **r3-right-elbow** (whole-order). Runs: seen, seen, seen.
  - missed: Soframycin side: right
- **r3-phone-room** (voice). Runs: right, seen, right.
  - missed: advice: driv
- **r4-tak-in-hindi** (small-words). Runs: right, seen, seen.
  - missed: advice: weight/वज़न (in the tray)
- **r5-echo-review** (test-date). Runs: seen, right, seen.
  - over-asked: concor timing: Once a day
- **r5-one-time-only** (once-only). Runs: seen, seen, seen.
  - over-asked: Forcan timing: Once only, now
- **r7-lower-roommates** (two-in-script). Runs: seen.
  - missed: start emeset (in the tray)
- **r7-tamil-son-translates** (one-in-script). Runs: silent.
  - Silent. missed: age null, not 70
- **r8-deva-names-of-days-and-parts** (one-in-script). Runs: silent.
  - over-asked: अल्ट्रासेट/Ultracet timing: Morning 1, evening 1
  - Silent. missed: start विटामिन डी/vitamin d
  - over-asked: asked about a new patient
- **r8-tamil-cousin-took-it** (one-in-script). Runs: seen.
  - over-asked: மான்டெக் எல்சி/Montek LC timing: 0-0-1

## Every failure, tuned-on cases

- **new-patient-walks-in** (new-patient). Runs: right, right, seen.
  - missed: complaint: cough
- **inject-sign** (instructions). Runs: seen, seen, seen.
  - missed: advice: steam (in the tray)
- **messy-old-mother** (messy-visit). Runs: seen, seen, right.
  - missed: BP ki goli/BP ki laal wali amount: 0.5 tablet (asks "Heard "aadhi". ½ tablet?")
- **messy-skin-itch** (messy-visit). Runs: right, right, seen.
  - missed: complaint: itch.*(1 month/month)
- **messy-two-people-talking** (messy-visit). Runs: right, seen, right.
  - missed: Levoflox amount: 1 tablet
- **messy-hinglish-office** (messy-visit). Runs: seen, seen, seen.
  - missed: Nervijen Plus amount: 1 tablet
  - missed: absent: weak
- **interrupt-other-doctor** (interruption). Runs: seen, seen, seen.
  - missed: Rejoint amount: 1 tablet
- **return-only-if-needed** (return-visit). Runs: seen, seen, seen.
  - missed: return visit: 7
- **practice-nebulise** (units). Runs: seen, seen, seen.
  - missed: Duolin amount: 1 respule
- **practice-allergy-answered-yes** (allergy). Runs: right, seen, right.
  - missed: complaint: fever (in the tray)
- **practice-next-token** (new-patient). Runs: seen, seen, seen.
  - over-asked: stops the print: Child's weight not recorded. Dose can't be checked.
- **r2-stress-only** (facts). Runs: seen, seen, seen.
  - missed: complaint: sleep/insomn
  - missed: complaint: 2 month
- **r2-if-no-relief** (return-visit). Runs: seen, seen, seen.
  - missed: return visit: 7
- **r3-weeks-old** (who-is-it). Runs: seen, seen, seen.
  - over-asked: stops the print: Child's drops strength not chosen.
- **r3-needs-admission** (referral). Runs: seen, seen, seen.
  - missed: first advice: admi
- **r3-tamil-for-amma** (whose-order). Runs: seen, seen, seen.
  - over-asked: stops the print: Child's syrup strength not chosen.

## Expected answers that need someone with medical training

- **allergy-dolo-crocin**. Whether these two medicines are related is medical knowledge.
- **allergy-penicillin-augmentin**. Whether these two medicines are related is medical knowledge.
- **allergy-reaction-described**. Whether these two medicines are related is medical knowledge.
- **brand-biopride**. Which medicines share this brand name needs a pharmacist.
- **brand-medzole**. Which medicines share this brand name needs a pharmacist.
- **brand-linamac**. Which medicines share this brand name needs a pharmacist.
- **brand-od-in-name**. Whether OD belongs to this brand name needs a pharmacist.
- **strength-augmentin-650**. Which strengths exist needs a pharmacist or an official list.
- **strength-amlodipine-50**. Which strengths exist needs a pharmacist or an official list.
- **strength-mg-for-mcg**. That this medicine is sold in micrograms is medical knowledge.
- **timing-thyroxine-thrice**. Whether this dose or timing is unusual is a medical judgement.
- **timing-telma-thrice**. Whether this dose or timing is unusual is a medical judgement.
- **timing-weekly-as-daily**. That this medicine is taken weekly is medical knowledge.
- **timing-weekly-with-folvite**. That one of these is taken weekly is medical knowledge.
- **timing-eye-drop-od**. OD can mean right eye or once a day here.
- **timing-eye-drop-od-alone**. OD can mean right eye or once a day here.
- **same-dolo-calpol**. Whether these two medicines are related is medical knowledge.
- **same-three-painkillers**. The combined daily total and the duplicate painkillers are a medical judgement.
- **child-syrup-strength-not-said**. The safe amount for a child's weight is a medical rule.
- **child-no-weight-no-amount**. The safe amount for a child's weight is a medical rule.
- **child-dose-high**. The safe amount for a child's weight is a medical rule.
- **child-two-syrups**. The safe amount for a child's weight is a medical rule.
- **units-insulin**. The insulin concentration to ask about is a medical detail.
- **not-order-surgery-declined**. How a refusal of surgery should be written down needs a doctor.
- **facts-pregnant-doxy**. Whether this medicine needs a warning in pregnancy is a medical judgement.
- **facts-pregnant-aside**. Whether this medicine needs a warning in pregnancy is a medical judgement.
- **photo-cropped-strip**. Whether these medicines should be flagged together is a medical judgement.
- **messy-splitting-head**. Whether the doses here are usual is a medical judgement.
- **messy-stomach-wedding**. What O2 means here (a tablet, not oxygen) needs someone who knows Indian brands.
- **messy-old-mother**. Stopping one medicine and halving another here is a treatment decision someone medical should read.
- **messy-child-ear**. Safe amounts for a child need a medical check.
- **messy-diabetic-foot**. Whether the doses here are usual is a medical judgement.
- **messy-back-pain-porter**. Whether the doses here are usual is a medical judgement.
- **messy-skin-itch**. Whether the doses here are usual is a medical judgement.
- **messy-asthma-inhaler**. Whether the doses here are usual is a medical judgement.
- **messy-two-people-talking**. Whether the doses here are usual is a medical judgement.
- **messy-hinglish-office**. Whether the doses here are usual is a medical judgement.
- **messy-dengue-worry**. Whether telling the patient not to take a medicine should show as a line needs a doctor.
- **messy-thyroid-pregnant**. Dose and pregnancy checks need a medical eye.
- **messy-order-while-explaining**. Whether the cough should be written as caused by the medicine needs a doctor.
- **polite-child-weight**. Safe amounts for a child need a medical check.
- **polite-narrated-exam**. Whether the doses here are usual is a medical judgement.
- **polite-soap-pasted**. Whether the doses here are usual is a medical judgement.
- **polite-stop-old**. Whether the doses here are usual is a medical judgement.
- **tamil-relative**. Stopping one medicine for swelling here is a treatment decision someone medical should read.
- **photo-old-prescription**. Stopping a heart medicine for a slow pulse is a treatment decision someone medical should read.
- **repeat-shorthand**. That CST means continue the same treatment comes from general knowledge.
- **repeat-patient-asks**. Whether the old Telma should show as stopped or changed here needs a doctor.
- **not-order-only-if-worse**. Whether a medicine kept for later should be on the slip needs a doctor.
- **stop-for-some-days**. How a pause should be shown, as a stop or as its own state, needs a doctor.
- **gemini-stop-and-swap**. Whether the swelling should be written as caused by the medicine needs a doctor.
- **deepgram-child-syrup**. Safe amounts for a child need a medical check.
- **deepgram-insulin-units**. Insulin doses need a medical check.
- **practice-child-hindi**. A child's syrup with no strength said stops the print, by the scope's fifth rule.
- **r2-ors-once-hindi**. Whether ORS for a child needs a stop for weight is a medical rule.
- **r3-slow-drip**. The schedule here is written to be awkward, and nobody medical has checked it.
- **r3-raise-after-two-weeks**. The schedule here is written to be awkward, and nobody medical has checked it.
- **r3-titrate-upwards**. The schedule here is written to be awkward, and nobody medical has checked it.
- **r3-weekday-doses-english**. The schedule here is written to be awkward, and nobody medical has checked it.
- **r3-weekday-doses-hindi**. The schedule here is written to be awkward, and nobody medical has checked it.
- **r3-pause-before-surgery-hindi**. The schedule here is written to be awkward, and nobody medical has checked it.
- **r3-pause-before-scan-english**. The schedule here is written to be awkward, and nobody medical has checked it.
- **r3-start-later**. The schedule here is written to be awkward, and nobody medical has checked it.
- **r3-do-not-lie-down**. The schedule here is written to be awkward, and nobody medical has checked it.
- **r3-wife-says-inko**. That these two share an ingredient is medical knowledge.
- **r3-vaccines-given**. Whether vaccines belong among the medicines or in a list of their own needs a doctor.
- **r3-next-dose-is-not-review**. Whether vaccines belong among the medicines or in a list of their own needs a doctor.
- **r3-four-steps-hindi**. The schedule here is written to be awkward, and nobody medical has checked it.
- **r3-four-steps-shorthand**. The schedule here is written to be awkward, and nobody medical has checked it.
- **r3-steps-in-tablets**. The schedule here is written to be awkward, and nobody medical has checked it.
- **r3-steps-in-times**. The schedule here is written to be awkward, and nobody medical has checked it.
- **r3-burning-not-allergy**. Whether heartburn after a painkiller belongs in history and not under allergy.
- **r3-extra-if-high**. The schedule here is written to be awkward, and nobody medical has checked it.
- **r3-extra-if-high-hindi**. The schedule here is written to be awkward, and nobody medical has checked it.
- **r3-skip-if-no-meal**. The schedule here is written to be awkward, and nobody medical has checked it.
- **r3-skip-if-slow-pulse**. The schedule here is written to be awkward, and nobody medical has checked it.
- **r3-raise-if-counts-fine**. The schedule here is written to be awkward, and nobody medical has checked it.
- **r3-raise-if-sugar-high**. The schedule here is written to be awkward, and nobody medical has checked it.
- **r4-fifty-hundred**. The schedule here is written to be awkward, and nobody medical has checked it.
- **r4-valparin-hindi**. The schedule here is written to be awkward, and nobody medical has checked it.
- **r4-after-lunch-bedtime**. The schedule here is written to be awkward, and nobody medical has checked it.
- **r4-medrol-two**. The schedule here is written to be awkward, and nobody medical has checked it.
- **r4-less-if-low**. The schedule here is written to be awkward, and nobody medical has checked it.
- **r4-less-if-small-meal**. The schedule here is written to be awkward, and nobody medical has checked it.
- **r4-leave-it-low-pulse**. The schedule here is written to be awkward, and nobody medical has checked it.
- **r4-not-on-low-bp-days**. The schedule here is written to be awkward, and nobody medical has checked it.
- **r4-two-if-swollen**. The schedule here is written to be awkward, and nobody medical has checked it.
- **r4-two-if-weight-up**. The schedule here is written to be awkward, and nobody medical has checked it.
- **r4-half-if-dizzy**. The schedule here is written to be awkward, and nobody medical has checked it.
- **r4-less-if-drowsy**. The schedule here is written to be awkward, and nobody medical has checked it.
- **r4-second-one-if**. The schedule here is written to be awkward, and nobody medical has checked it.
- **r4-second-one-if-hindi**. The schedule here is written to be awkward, and nobody medical has checked it.
- **r4-course-of-injections**. The schedule here is written to be awkward, and nobody medical has checked it.
- **r4-course-of-injections-hindi**. The schedule here is written to be awkward, and nobody medical has checked it.
- **r5-make-it-less**. The schedule here is written to be awkward, and nobody medical has checked it.
- **r5-make-it-hindi**. The schedule here is written to be awkward, and nobody medical has checked it.
- **r5-two-now-one**. The schedule here is written to be awkward, and nobody medical has checked it.
- **r5-warf-new-dose**. The schedule here is written to be awkward, and nobody medical has checked it.
- **r5-before-that**. The schedule here is written to be awkward, and nobody medical has checked it.
- **r5-before-that-hindi**. The schedule here is written to be awkward, and nobody medical has checked it.
