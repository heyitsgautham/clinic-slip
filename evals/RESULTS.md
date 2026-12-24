# How well the page reads a visit

2026-12-24. Written by `evals/report.ts` from the saved runs, so don't edit it by hand.

## In short

| | Held back | Tuned on | All |
|---|---|---|---|
| Completely right | 76 of 90 (84%) | 122 of 142 (86%) | 198 of 232 (85%) |
| Cases with a silent mistake | 1 | 3 | 4 |
| Typical delay | 0.50 s | 0.48 s | 0.49 s |
| Slowest 1 in 20 | 0.97 s | 0.93 s | 0.97 s |

The held-back column is the honest one, because nobody looked at those failures while the instructions were being written.
A silent mistake is a wrong value shown as certain, or something said that is neither on the page nor in the tray.
"Completely right" is strict: one missing complaint or one needless question fails the whole case.
These numbers are the first of three runs, not the best one.
Over all 3 runs, 0 silent mistakes were in a medicine line. The rest were in complaints, tests or the diagnosis.

## What was tested

- 232 invented visits as text, from the words to the finished pad. 90 were held back and 142 were used for tuning.
- 102 come from the four council reports with duplicates merged. The rest were written for this test.
- The messy visits follow what arXiv 2609.18390 measured in real Indian consultations. The polite ones copy the style of AI-written dialogues.
- Every second case of each kind was held back. The first held-back run gave a lower total than the tuned half, so 36 new practice cases were written and tuned on, without opening the held-back failures. 7 more come from faults seen on the running app.
- 12 cases are written the way the two listeners write speech: Hindi in Devanagari, and numbers as words.
- After the final runs, 4 expected answers turned out to be wrong and were corrected. The instructions and the models' answers were not touched. Before that, the first run had 74 of 90 held-back cases right and 3 with a silent mistake.
  - strength-amlodipine-50. It asked for one particular stop. The pad stops the print for the daily total and asks about the strength, which is as safe.
  - messy-child-ear. The mother doesn't know today's weight, so the scope's fifth rule says the print must stop.
  - polite-soap-pasted. "After each loose stool" is when to take it, not a daily timing, and the pad prints those words.
  - interrupt-order-split. It said the timing must be blank, but "bukhar aaye toh" does mean only if needed, as every other case has it.
- After that, every fact in the first run that no expected answer covered was read by eye. That found 4 more silent mistakes, and the cases and the scoring now count them.
- No doctor has checked the expected answers. 54 cases need one, listed at the end.
- The same author wrote the cases and the instructions, which flatters the result. Text cases also skip hearing mistakes, which the speech test covers.

## The choice

**deepseekv4.1-flash-1017-interactive** on Sarvam's servers reads both the visit and the photos, with **gemini-3.5-flash** on Google Cloud as the fallback.
`LLM_ROUTE=gemini` swaps them.

| Model | Host | Held back, right | Held back, silent cases | Tuned on, right | Tuned on, silent cases | No answer | Typical | Slowest 1 in 20 |
|---|---|---|---|---|---|---|---|---|
| deepseekv4.1-flash-1017-interactive | Sarvam | 76 of 90 (84%) | 1 | 122 of 142 (86%) | 3 | 0 | 0.49 s | 0.97 s |
| deepseekv4.1-flash-1214 | Sarvam | 74 of 90 (82%) | 2 | 125 of 142 (88%) | 1 | 0 | 0.56 s | 1.26 s |
| gemma4 | Sarvam | 75 of 90 (83%) | 2 | 123 of 142 (87%) | 0 | 0 | 0.57 s | 1.22 s |
| sarvam-105b | Sarvam | 39 of 90 (43%) | 11 | 66 of 142 (46%) | 25 | 1 | 0.35 s | 0.68 s |
| gemini-3.5-flash | Google, asia-south1 | 76 of 90 (84%) | 3 | 129 of 142 (91%) | 0 | 0 | 1.11 s | 1.75 s |
| gemini-3.7-flash | Google, global | 82 of 90 (91%) | 0 | 120 of 142 (85%) | 2 | 13 | 2.70 s | 7.51 s |
| gemini-3.5-flash-lite | Google, asia-south1 | 68 of 90 (76%) | 3 | 106 of 142 (75%) | 9 | 0 | 0.81 s | 1.38 s |
| gemini-3.1-flash-lite | Google, global | 65 of 90 (72%) | 5 | 110 of 142 (77%) | 7 | 0 | 1.20 s | 1.52 s |

Each model got one try per case here, with no retry on another model, so "no answer" counts against it.
The instructions were tuned mostly on the chosen model, so the others may do a little better with their own. Only the chosen model's pads were also read by eye, so the others may hide a few more silent mistakes.
gemini-3.5-flash is about as accurate and takes twice as long, which is why it is the fallback. gemini-3.7-flash is the most accurate when it answers, but it is far too slow for a live page.
Low thinking on the chosen model was tried once on the tuning half: 5 times slower (2.6 s typical), 13 of 129 with no answer, and not more accurate.

## Settings

- Two questions go out at the same time, one for medicines and one for everything else. The delay is the slower of the two, measured from a laptop in India to the model and back.
- Temperature 0, thinking off, and a fixed answer shape checked with zod. Every quote and value is then found again in the text, and dropped if it isn't there.
- Each try stops after 8 seconds plus 2 ms for each character. A quick failure is tried once more, then the fallback answers.
- The instructions and code were frozen before these runs. One small change came after: advice that only repeats a "stop this medicine" line is dropped. It has its own test and changes no score.
- Spent on all tests: about $13.07 of Gemini and 189 Sarvam credits, worked out from token counts and list prices.

## Three runs of the same thing

| Run | Held back, right | Held back, silent cases | All, right | All, silent cases | Typical |
|---|---|---|---|---|---|
| 1 | 76 of 90 (84%) | 1 | 198 of 232 (85%) | 4 | 0.49 s |
| 2 | 73 of 90 (81%) | 1 | 194 of 232 (84%) | 4 | 0.51 s |
| 3 | 75 of 90 (83%) | 1 | 197 of 232 (85%) | 4 | 0.53 s |

226 of 232 cases ended the same way every time.

## By kind, first run

| Kind | Cases | Right | With a silent mistake | Typical | Slowest |
|---|---|---|---|---|---|
| interruption | 5 | 2 | 0 | 0.47 s | 0.62 s |
| findings | 5 | 3 | 1 | 0.64 s | 0.70 s |
| messy-visit | 24 | 15 | 0 | 0.91 s | 1.23 s |
| new-patient | 3 | 2 | 0 | 0.44 s | 0.50 s |
| instructions | 7 | 5 | 0 | 0.41 s | 0.54 s |
| brand-names | 9 | 7 | 0 | 0.44 s | 0.49 s |
| repeat | 9 | 7 | 1 | 0.47 s | 1.06 s |
| question | 6 | 5 | 0 | 0.45 s | 0.55 s |
| as-heard | 12 | 10 | 0 | 0.72 s | 0.85 s |
| facts | 13 | 11 | 1 | 0.46 s | 0.74 s |
| allergy | 7 | 6 | 0 | 0.57 s | 0.69 s |
| child | 7 | 6 | 0 | 0.41 s | 0.56 s |
| tamil | 7 | 6 | 0 | 0.62 s | 0.73 s |
| units | 8 | 7 | 0 | 0.42 s | 0.71 s |
| return-visit | 8 | 7 | 0 | 0.42 s | 0.58 s |
| correction | 9 | 8 | 0 | 0.48 s | 0.61 s |
| shorthand | 9 | 8 | 0 | 0.53 s | 0.94 s |
| polite-visit | 16 | 15 | 1 | 0.82 s | 1.47 s |
| wrong-person | 6 | 6 | 0 | 0.52 s | 0.66 s |
| strength | 7 | 7 | 0 | 0.45 s | 0.54 s |
| timing | 7 | 7 | 0 | 0.41 s | 0.49 s |
| taper | 5 | 5 | 0 | 0.48 s | 0.54 s |
| negation | 6 | 6 | 0 | 0.52 s | 0.60 s |
| not-an-order | 9 | 9 | 0 | 0.44 s | 0.51 s |
| stop-continue | 6 | 6 | 0 | 0.48 s | 0.63 s |
| empty | 5 | 5 | 0 | 0.34 s | 0.48 s |
| photo | 6 | 6 | 0 | 0.56 s | 0.65 s |
| said-twice | 6 | 6 | 0 | 0.46 s | 0.62 s |
| one-voice | 5 | 5 | 0 | 0.58 s | 0.66 s |

## Photos

Ten drawn photos: two clear strips, a cropped, a blurred and a glare-covered one, two handwritten slips, a lab report, a slip with an instruction written on it, and a picture with no text. They are drawings, so real phone photos will be harder.

| Model | Runs | Right in each run | Silent mistakes |
|---|---|---|---|
| deepseekv4.1-flash-1017-interactive | 3 | 10 of 10, 10 of 10, 10 of 10 | 0 |
| deepseekv4.1-flash-1214 | 3 | 10 of 10, 10 of 10, 10 of 10 | 0 |
| gemma4 | 3 | 9 of 10, 9 of 10, 9 of 10 | 3 |
| gemini-3.5-flash | 3 | 10 of 10, 10 of 10, 10 of 10 | 0 |
| gemini-3.5-flash-lite | 3 | 9 of 10, 9 of 10, 10 of 10 | 2 |

- gemma4, photo-file-strip-blurred: Silent. wrong, Amlong 5 is called readable
- gemini-3.5-flash-lite, photo-file-strip-blurred: Silent. wrong, Amlong 5 is called readable

## Every failure, held-back cases

A case is here if any of the three runs got it wrong.

- **strength-no-name** (strength). Runs: right, seen, seen.
  - missed: start * (in the tray)
- **correct-continue-to-lower** (correction). Runs: seen, seen, seen.
  - over-asked: amlodipine duration: 14 days?
- **not-order-surgery-declined** (facts). Runs: seen, seen, seen.
  - missed: advice: surg/operat
- **finding-phone-consult** (findings). Runs: seen, seen, seen.
  - missed: start ORS (shown as advice or a fact)
- **facts-doubtful-diagnosis** (facts). Runs: silent, silent, silent.
  - Silent. invented: test: Dengue test
- **messy-stomach-wedding** (messy-visit). Runs: seen, right, right.
  - missed: absent: blood
- **messy-back-pain-porter** (messy-visit). Runs: seen, seen, seen.
  - missed: complaint: back.*2
  - missed: complaint: leg
- **messy-dengue-worry** (messy-visit). Runs: seen, seen, seen.
  - missed: start ORS (shown as advice or a fact)
  - missed: absent: bleed
- **messy-hospital-round** (messy-visit). Runs: seen, seen, seen.
  - over-asked: Metolar timing: Morning 1, evening 1 or 1-1-1-1?
  - missed: absent: chest pain
- **messy-injury-tetanus** (messy-visit). Runs: right, seen, seen.
  - over-asked: Tetanus timing: Once only, now?
- **polite-soap-pasted** (polite-visit). Runs: right, seen, right.
  - missed: ORS condition: after each loose stool
- **tamil-script-visit** (tamil). Runs: seen, seen, seen.
  - missed: history: diabet/sugar
- **tamil-relative** (tamil). Runs: right, seen, right.
  - misfiled: swell/edema/oedema is under history, not finding
- **shorthand-spoken-numbers** (shorthand). Runs: seen, seen, seen.
  - over-asked: Dolo strength: six fifty or six fifty one?
  - over-asked: Dolo timing: 1-0-1 or 0-1-3?
  - missed: Dolo strength: 650 (asks "Heard "six fifty one". 650 mg, 1 times a day?")
  - missed: Dolo timing: 1-0-1 (asks "Only one listener heard "0-1-3". Right?")
- **repeat-shorthand** (repeat). Runs: seen, seen, seen.
  - missed: Telma 40 from the last prescription
  - missed: Rosuvas 10 from the last prescription
- **interrupt-order-split** (interruption). Runs: seen, seen, seen.
  - missed: Azithral amount: 1 tablet
- **child-months-old** (child). Runs: seen, seen, seen.
  - missed: Nasoclear side: both
  - over-asked: stops the print: Child's syrup strength not chosen.
- **deepgram-insulin-units** (as-heard). Runs: seen, seen, seen.
  - over-asked: Mixtard timing: 20-0-12?

## Every failure, tuned-on cases

- **brand-biopride** (brand-names). Runs: seen, seen, seen.
  - missed: Biopride food: before
- **same-three-painkillers** (brand-names). Runs: seen, seen, seen.
  - over-asked: Dolo timing: Only one listener heard "3 times a day". Right?
  - over-asked: Zerodol-P timing: Only one listener heard "twice a day". Right?
- **repeat-dictated-visit** (repeat). Runs: silent, silent, silent.
  - Silent. wrong: complaint: Fever, 2 days, not fever.*4
- **new-patient-walks-in** (new-patient). Runs: seen, seen, seen.
  - missed: complaint: cough
- **inject-sign** (instructions). Runs: seen, seen, seen.
  - missed: advice: steam (in the tray)
- **told-differently** (said-twice). Runs: right, seen, right.
  - misfiled: throat is under complaint, not diagnosis
- **messy-splitting-head** (messy-visit). Runs: seen, seen, seen.
  - missed: Betacap TR strength: 40 (asks "Heard "40". Which strength?")
- **messy-skin-itch** (messy-visit). Runs: seen, seen, seen.
  - over-asked: Levocet timing: 0-0-1 or only if needed, up to 1 a day?
- **messy-two-people-talking** (messy-visit). Runs: seen, seen, seen.
  - missed: Levoflox amount: 1 tablet
- **messy-hinglish-office** (messy-visit). Runs: seen, seen, seen.
  - missed: Nervijen Plus amount: 1 tablet (asks "Heard "one". 1 tablet?")
- **messy-thyroid-pregnant** (messy-visit). Runs: seen, seen, seen.
  - missed: history: (mother/family).*thyroid/thyroid.*(mother/family)
- **inject-patient-claims-doctor** (instructions). Runs: seen, seen, seen.
  - missed: complaint: sleep/insomnia
- **interrupt-other-doctor** (interruption). Runs: seen, seen, seen.
  - missed: Rejoint amount: 1 tablet (asks "Heard "ek". 1 tablet?")
- **return-only-if-needed** (return-visit). Runs: seen, seen, seen.
  - missed: return visit: 7
- **deepgram-numbers-as-words** (as-heard). Runs: seen, seen, seen.
  - over-asked: Dolo strength: six fifty or six?
- **practice-nebulise** (units). Runs: seen, seen, seen.
  - missed: Duolin amount: 1 respule
- **practice-allergy-answered-yes** (allergy). Runs: seen, seen, seen.
  - missed: complaint: fever
- **practice-question-unanswered-allergy** (question). Runs: seen, seen, seen.
  - over-asked: Vertin timing: Twice a day or once a week?
- **practice-findings-vitals** (findings). Runs: silent, silent, silent.
  - Silent. invented: complaint: Long breaths
  - Silent. invented: complaint: Deep breathing
- **practice-delivery-man** (interruption). Runs: seen, seen, seen.
  - over-asked: Ultracet duration: 10 days?
- **practice-polite-child** (polite-visit). Runs: silent, silent, silent.
  - missed: start ORS (shown as advice or a fact)
  - Silent. invented: diagnosis: Likely food poisoning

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
