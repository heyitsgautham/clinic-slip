# Which services listen, and how well

Tested on 24 and 25 December 2026, from one laptop in India on home internet.
Every request went through the same code the app uses, in `src/server/listen/listeners.ts`.

## The choice

| | First listener | Second listener | Steps in if one fails |
|---|---|---|---|
| **Used now** | Gemini 3.5 Flash with hints | Deepgram Nova-3 Medical with hints | Sarvam Saaras v4 |
| **Without a Google account** | Sarvam Saaras v4, codemix, with hints | Deepgram Nova-3 Medical with hints | none |

The setting is `LISTENERS`, for example `sarvam:codemix+hints,deepgram:nova-3-medical+hints`.
The first two are asked at once. Any after them step in when one fails.

Why this pair:

- Both got the medicine name right 94% of the time in Hindi, 89% in English and 90% on our own noisy clips. No other pair did better on any of the three.
- They rarely make the same mistake. Of 842 names, both agreed on a wrong one 6 times. Four of those come from the dataset's own labels, such as the typing error "temisartan". The two real ones are below.
- With hints, Gemini 3.5 Flash was best or equal best on numbers and strengths in every set, and kept the most "nahi"s in conversation. Deepgram wrote nothing at all when nobody was speaking, which covers for Gemini.
- Sarvam is the fastest and almost never drops speech, but it gets about one name in six wrong, and hints barely help it. That makes it a good stand-in and a weaker judge of names.

## What it still gets wrong

These matter more than the averages.

1. **A lost "nahi" that both agree on.** In traffic noise, "साँस में तकलीफ नहीं" (no trouble breathing) came back as "तकलीफ है" from every service tested. Two listeners don't protect against this. Of 122 full clips with a "no" in them, the chosen pair both lost one in 3. Cut the way the app cuts, it was 5 of the 127 Hindi conversations and 1 of our 144 orders.
2. **A wrong strength that both agree on.** Twice in Hindi, both wrote 500 IU where the text says 5000, and 400 mg where it says 4 mg. The reader may have misspoken, and nobody has listened to check.
3. **A wrong name that both agree on.** "Hifenac P" came back as plain "Hifenac", which is a different product, and "Forson" as "For".
4. **Lookalikes in the hint list.** When the doctor's list holds a similar name and not the one said, both can be pulled to it. Among 104 names tested that way, both wrote "Flunarin" for "Fluner" and "Aspirin" for "Ecosprin".
5. **Gemini can loop.** One clip came back as one phrase repeated 100 times. The server throws such an answer away and asks again.
6. **Deepgram sometimes returns nothing** for real speech, in 5 of 631 clips, and under half the words in 10 more.
7. **Someone else talking nearby** gets written down too. No service here can tell whose voice it is.

## How the test was done

| Set | Clips | Minutes | What it is |
|---|---|---|---|
| Hindi leaflets | 193 | 61 | People reading medicine leaflets, from the public Eka dataset |
| Hindi conversations | 127 | 33 | Staged doctor and patient talk in mixed Hindi and English, same dataset |
| English | 213 | 45 | A fixed random sample of the clips that name a medicine, same dataset |
| Our own orders | 144 | 11 | 36 invented mixed orders, each clean, over a fan, in traffic, and with someone else talking |
| Nobody speaking | 40 | 5 | Silence, fan, traffic and music |

The public clips are [ekacare/eka-medical-asr-evaluation-dataset](https://huggingface.co/datasets/ekacare/eka-medical-asr-evaluation-dataset), MIT licence.

- **Names** are compared by sound, so "ग्लाइकोमेट" matches "Glycomet". One lost or changed consonant counts as wrong.
- **Numbers, strengths, timing and "no"** are compared as sets. "फाइव हंड्रेड" equals "500".
- **Hints** are 50 names, the clip's own hidden among others, as if the doctor uses them. Real lists won't always hold the right name, so the truth lies between the rows with and without hints.
- **Word errors** ignore script, so "after" and "आफ्टर" are the same.

Settings, exactly as sent:

| Service | Settings |
|---|---|
| Sarvam | `saaras:v4`, `mode` codemix or verbatim, language left to detect, word times on, hints as `keyterms` |
| Deepgram | `nova-3-medical` or `nova-3`, `language=multi`, `punctuate`, `mip_opt_out`, `redact_usage`, hints as `keyterm` |
| Gemini 3.5 Transcribe | word times on, hints as `customVocabulary` |
| Gemini Flash | temperature 0, thinking LOW, the instruction in `listeners.ts`, hints added to that instruction |

## Hindi conversations

| Listener | Names right | Names changed | Names missed | Strength + unit | Numbers | Timing | No / nahi kept | Word errors |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| deepgram:nova-3+hints | 83.3% of 42 | 5 | 2 | 62.5% of 8 | 73.7% of 152 | 89.1% of 92 | 89.5% of 76 | 17.9% |
| deepgram:nova-3-medical+hints | 80.4% of 56 | 4 | 7 | 80.0% of 15 | 72.7% of 205 | 76.6% of 124 | 76.7% of 90 | 24.6% |
| deepgram:nova-3-medical | 55.4% of 56 | 17 | 8 | 80.0% of 15 | 74.1% of 205 | 83.1% of 124 | 78.9% of 90 | 22.5% |
| deepgram:nova-3 | 71.4% of 56 | 14 | 2 | 66.7% of 15 | 76.1% of 205 | 91.1% of 124 | 87.8% of 90 | 18.2% |
| gemini:gemini-3.5-flash+hints | 96.4% of 56 | 2 | 0 | 93.3% of 15 | 90.2% of 205 | 94.4% of 124 | 96.7% of 90 | 12.2% |
| gemini:gemini-3.5-flash | 91.1% of 56 | 5 | 0 | 93.3% of 15 | 90.7% of 205 | 94.4% of 124 | 90.0% of 90 | 11.3% |
| gemini:gemini-3.5-transcribe+hints | 71.4% of 56 | 6 | 10 | 73.3% of 15 | 67.3% of 205 | 66.9% of 124 | 60.0% of 90 | 39.9% |
| gemini:gemini-3.5-transcribe | 62.5% of 56 | 9 | 12 | 53.3% of 15 | 66.8% of 205 | 67.7% of 124 | 65.6% of 90 | 35.0% |
| gemini:gemini-3.8-flash | 90.5% of 42 | 3 | 1 | 87.5% of 8 | 87.5% of 152 | 92.4% of 92 | 92.1% of 76 | 14.2% |
| sarvam:codemix+hints | 83.9% of 56 | 7 | 2 | 93.3% of 15 | 85.4% of 205 | 97.6% of 124 | 87.8% of 90 | 12.5% |
| sarvam:codemix | 82.1% of 56 | 9 | 1 | 93.3% of 15 | 84.9% of 205 | 97.6% of 124 | 87.8% of 90 | 12.7% |
| sarvam:verbatim | 78.6% of 56 | 12 | 0 | 93.3% of 15 | 89.8% of 205 | 91.9% of 124 | 92.2% of 90 | 12.8% |

Gemini 3.8 Flash and Nova-3 with hints ran on the first 100 clips only.

## Hindi leaflets, read aloud

| Listener | Names right | Names changed | Names missed | Strength + unit | Numbers | Timing | No / nahi kept | Word errors |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| deepgram:nova-3-medical+hints | 97.3% of 370 | 4 | 6 | 86.0% of 171 | 89.9% of 326 | 83.3% of 24 | 100.0% of 6 | 10.9% |
| deepgram:nova-3-medical | 77.8% of 370 | 78 | 4 | 86.5% of 171 | 90.5% of 326 | 87.5% of 24 | 100.0% of 6 | 13.3% |
| deepgram:nova-3 | 70.0% of 370 | 105 | 6 | 83.0% of 171 | 87.7% of 326 | 83.3% of 24 | 100.0% of 6 | 15.0% |
| gemini:gemini-3.5-flash+hints | 97.6% of 370 | 5 | 4 | 96.5% of 171 | 96.6% of 326 | 95.8% of 24 | 100.0% of 6 | 14.0% |
| gemini:gemini-3.5-flash | 92.2% of 370 | 25 | 4 | 98.2% of 171 | 95.7% of 326 | 95.8% of 24 | 100.0% of 6 | 5.3% |
| gemini:gemini-3.5-transcribe+hints | 90.5% of 370 | 20 | 15 | 92.4% of 171 | 91.4% of 326 | 87.5% of 24 | 100.0% of 6 | 9.5% |
| gemini:gemini-3.5-transcribe | 79.7% of 370 | 42 | 33 | 81.3% of 171 | 81.3% of 326 | 79.2% of 24 | 100.0% of 6 | 17.6% |
| sarvam:codemix+hints | 84.1% of 370 | 47 | 12 | 94.7% of 171 | 93.6% of 326 | 83.3% of 24 | 100.0% of 6 | 8.7% |
| sarvam:codemix | 83.2% of 370 | 56 | 6 | 93.6% of 171 | 93.3% of 326 | 83.3% of 24 | 100.0% of 6 | 8.4% |
| sarvam:verbatim | 88.4% of 370 | 41 | 2 | 78.9% of 171 | 86.5% of 326 | 95.8% of 24 | 100.0% of 6 | 13.7% |

Gemini 3.5 Flash with hints has 14% word errors here because of the one loop. Without that clip it is 4.9%.

## English

| Listener | Names right | Names changed | Names missed | Strength + unit | Numbers | Timing | No / nahi kept | Word errors |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| deepgram:nova-3+hints | 85.0% of 260 | 35 | 4 | 85.6% of 111 | 84.0% of 275 | 92.0% of 100 | 100.0% of 19 | 7.0% |
| deepgram:nova-3-medical+hints | 90.8% of 260 | 21 | 3 | 83.8% of 111 | 82.2% of 275 | 97.0% of 100 | 100.0% of 19 | 6.1% |
| deepgram:nova-3-medical | 75.4% of 260 | 59 | 5 | 82.9% of 111 | 81.8% of 275 | 96.0% of 100 | 100.0% of 19 | 7.6% |
| deepgram:nova-3 | 74.2% of 260 | 60 | 7 | 82.9% of 111 | 82.5% of 275 | 92.0% of 100 | 100.0% of 19 | 8.7% |
| gemini:gemini-3.5-flash+hints | 92.7% of 260 | 17 | 2 | 97.3% of 111 | 99.3% of 275 | 99.0% of 100 | 100.0% of 19 | 4.0% |
| gemini:gemini-3.5-flash | 79.2% of 260 | 50 | 4 | 97.3% of 111 | 98.9% of 275 | 99.0% of 100 | 100.0% of 19 | 4.9% |
| gemini:gemini-3.5-transcribe+hints | 89.2% of 260 | 25 | 3 | 97.3% of 111 | 98.9% of 275 | 99.0% of 100 | 100.0% of 19 | 4.1% |
| gemini:gemini-3.5-transcribe | 75.8% of 260 | 56 | 7 | 95.5% of 111 | 97.5% of 275 | 99.0% of 100 | 100.0% of 19 | 5.4% |
| sarvam:codemix+hints | 83.8% of 260 | 39 | 3 | 89.2% of 111 | 97.8% of 275 | 100.0% of 100 | 100.0% of 19 | 5.1% |
| sarvam:codemix | 81.2% of 260 | 45 | 4 | 96.4% of 111 | 98.5% of 275 | 99.0% of 100 | 100.0% of 19 | 5.3% |

Gemini 3.8 Flash was too slow to be worth running here.

## Our own mixed orders, all four sound versions together

| Listener | Names right | Names changed | Names missed | Strength + unit | Numbers | Timing | No / nahi kept | Word errors |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| deepgram:nova-3+hints | 87.0% of 154 | 12 | 8 | 85.7% of 56 | 88.3% of 298 | 83.9% of 305 | 95.9% of 49 | 14.1% |
| deepgram:nova-3-medical+hints | 92.3% of 156 | 3 | 9 | 85.7% of 56 | 89.7% of 300 | 92.5% of 308 | 98.1% of 52 | 10.4% |
| deepgram:nova-3-medical | 64.1% of 156 | 46 | 10 | 80.4% of 56 | 88.7% of 300 | 90.9% of 308 | 94.2% of 52 | 16.6% |
| deepgram:nova-3 | 61.5% of 156 | 37 | 23 | 89.3% of 56 | 89.3% of 300 | 86.7% of 308 | 98.1% of 52 | 17.1% |
| gemini:gemini-3.5-flash+hints | 94.2% of 156 | 4 | 5 | 98.2% of 56 | 99.0% of 300 | 96.8% of 308 | 94.2% of 52 | 5.7% |
| gemini:gemini-3.5-flash | 90.4% of 156 | 10 | 5 | 94.6% of 56 | 98.3% of 300 | 97.1% of 308 | 98.1% of 52 | 5.3% |
| gemini:gemini-3.5-transcribe+hints | 85.3% of 156 | 16 | 7 | 98.2% of 56 | 95.0% of 300 | 96.8% of 308 | 88.5% of 52 | 301.7% |
| gemini:gemini-3.5-transcribe | 64.1% of 156 | 36 | 20 | 96.4% of 56 | 91.0% of 300 | 91.6% of 308 | 98.1% of 52 | 148.2% |
| gemini:gemini-3.8-flash | 94.9% of 156 | 2 | 6 | 96.4% of 56 | 98.3% of 300 | 95.5% of 308 | 94.2% of 52 | 5.3% |
| sarvam:codemix+hints | 79.5% of 156 | 24 | 8 | 98.2% of 56 | 96.7% of 300 | 96.4% of 308 | 98.1% of 52 | 7.8% |
| sarvam:codemix | 73.7% of 156 | 36 | 5 | 98.2% of 56 | 96.0% of 300 | 96.1% of 308 | 98.1% of 52 | 10.0% |
| sarvam:verbatim+hints | 82.5% of 154 | 24 | 3 | 91.1% of 56 | 91.8% of 294 | 96.4% of 302 | 98.1% of 52 | 15.2% |
| sarvam:verbatim | 76.0% of 154 | 33 | 4 | 91.1% of 56 | 90.2% of 295 | 95.1% of 305 | 98.1% of 52 | 17.2% |

The huge word errors for Gemini 3.5 Transcribe are loops.

The three services we use, by noise:

**Clean**

| Listener | Names right | Names changed | Names missed | Strength + unit | Numbers | Timing | No / nahi kept | Word errors |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| deepgram:nova-3-medical+hints | 94.9% of 39 | 0 | 2 | 85.7% of 14 | 90.7% of 75 | 96.1% of 77 | 100.0% of 13 | 6.1% |
| gemini:gemini-3.5-flash+hints | 94.9% of 39 | 2 | 0 | 100.0% of 14 | 98.7% of 75 | 98.7% of 77 | 100.0% of 13 | 3.5% |
| sarvam:codemix+hints | 82.1% of 39 | 6 | 1 | 100.0% of 14 | 100.0% of 75 | 96.1% of 77 | 100.0% of 13 | 4.1% |

**Fan**

| Listener | Names right | Names changed | Names missed | Strength + unit | Numbers | Timing | No / nahi kept | Word errors |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| deepgram:nova-3-medical+hints | 92.3% of 39 | 0 | 3 | 85.7% of 14 | 88.0% of 75 | 94.8% of 77 | 100.0% of 13 | 10.2% |
| gemini:gemini-3.5-flash+hints | 97.4% of 39 | 0 | 1 | 100.0% of 14 | 100.0% of 75 | 100.0% of 77 | 100.0% of 13 | 2.6% |
| sarvam:codemix+hints | 82.1% of 39 | 7 | 0 | 92.9% of 14 | 97.3% of 75 | 97.4% of 77 | 100.0% of 13 | 5.6% |

**Traffic**

| Listener | Names right | Names changed | Names missed | Strength + unit | Numbers | Timing | No / nahi kept | Word errors |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| deepgram:nova-3-medical+hints | 89.7% of 39 | 1 | 3 | 71.4% of 14 | 89.3% of 75 | 87.0% of 77 | 92.3% of 13 | 12.6% |
| gemini:gemini-3.5-flash+hints | 92.3% of 39 | 0 | 3 | 100.0% of 14 | 100.0% of 75 | 97.4% of 77 | 76.9% of 13 | 5.2% |
| sarvam:codemix+hints | 74.4% of 39 | 5 | 5 | 100.0% of 14 | 96.0% of 75 | 96.1% of 77 | 92.3% of 13 | 7.8% |

**Someone else talking**

| Listener | Names right | Names changed | Names missed | Strength + unit | Numbers | Timing | No / nahi kept | Word errors |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| deepgram:nova-3-medical+hints | 92.3% of 39 | 2 | 1 | 100.0% of 14 | 90.7% of 75 | 92.2% of 77 | 100.0% of 13 | 12.6% |
| gemini:gemini-3.5-flash+hints | 92.3% of 39 | 2 | 1 | 92.9% of 14 | 97.3% of 75 | 90.9% of 77 | 100.0% of 13 | 11.7% |
| sarvam:codemix+hints | 79.5% of 39 | 6 | 2 | 100.0% of 14 | 93.3% of 75 | 96.1% of 77 | 100.0% of 13 | 13.4% |

## Which pairs make different mistakes

"They differ" is a question for the doctor. "Both agree on a wrong name" is the dangerous one, because the app would trust it.

**Hindi**

| First + second | Names | Both right | They differ, so the app asks | Neither heard it | Both agree on a wrong name | Wrong strength agreed by both | Lost 'no' agreed by both |
| --- | --- | --- | --- | --- | --- | --- | --- |
| gemini:gemini-3.5-flash+hints + deepgram:nova-3-medical+hints | 426 | 93.9% | 4.9% | 0.9% | 0.2% (1) | 2 | 2 |
| gemini:gemini-3.5-flash + deepgram:nova-3-medical+hints | 426 | 89.0% | 9.6% | 0.9% | 0.5% (2) | 1 | 5 |
| deepgram:nova-3-medical+hints + gemini:gemini-3.5-transcribe+hints | 426 | 85.9% | 11.7% | 1.6% | 0.7% (3) | 2 | 10 |
| gemini:gemini-3.5-flash+hints + sarvam:codemix+hints | 426 | 83.6% | 14.8% | 0.9% | 0.7% (3) | 4 | 2 |
| gemini:gemini-3.5-flash+hints + sarvam:codemix | 426 | 82.6% | 16.0% | 0.7% | 0.7% (3) | 3 | 2 |
| deepgram:nova-3-medical+hints + sarvam:codemix+hints | 426 | 81.5% | 16.7% | 1.2% | 0.7% (3) | 1 | 9 |
| deepgram:nova-3-medical+hints + sarvam:codemix | 426 | 81.0% | 17.1% | 0.9% | 0.9% (4) | 1 | 9 |
| gemini:gemini-3.5-flash + sarvam:codemix+hints | 426 | 80.3% | 16.7% | 0.9% | 2.1% (9) | 3 | 5 |
| gemini:gemini-3.5-flash + sarvam:codemix | 426 | 79.3% | 18.1% | 0.7% | 1.9% (8) | 3 | 5 |
| sarvam:codemix + gemini:gemini-3.5-transcribe+hints | 426 | 77.2% | 20.0% | 0.9% | 1.9% (8) | 1 | 8 |
| sarvam:codemix+hints + gemini:gemini-3.5-transcribe+hints | 426 | 77.0% | 20.7% | 1.4% | 0.9% (4) | 2 | 8 |
| gemini:gemini-3.5-flash+hints + deepgram:nova-3-medical | 426 | 74.6% | 23.9% | 0.7% | 0.7% (3) | 2 | 2 |
| gemini:gemini-3.5-flash + deepgram:nova-3-medical | 426 | 71.6% | 26.5% | 0.7% | 1.2% (5) | 1 | 5 |
| deepgram:nova-3-medical + gemini:gemini-3.5-transcribe+hints | 426 | 70.4% | 26.5% | 1.4% | 1.6% (7) | 2 | 9 |
| deepgram:nova-3-medical + sarvam:codemix | 426 | 69.2% | 26.8% | 0.7% | 3.3% (14) | 1 | 9 |
| deepgram:nova-3-medical + sarvam:codemix+hints | 426 | 67.6% | 29.6% | 1.2% | 1.6% (7) | 1 | 9 |

**English**

| First + second | Names | Both right | They differ, so the app asks | Neither heard it | Both agree on a wrong name | Wrong strength agreed by both | Lost 'no' agreed by both |
| --- | --- | --- | --- | --- | --- | --- | --- |
| gemini:gemini-3.5-flash+hints + deepgram:nova-3-medical+hints | 260 | 88.5% | 9.2% | 0.4% | 1.9% (5) | 0 | 0 |
| deepgram:nova-3-medical+hints + gemini:gemini-3.5-transcribe+hints | 260 | 85.8% | 9.6% | 0.4% | 4.2% (11) | 0 | 0 |
| gemini:gemini-3.5-flash+hints + sarvam:codemix+hints | 260 | 82.3% | 14.2% | 0.4% | 3.1% (8) | 1 | 0 |
| deepgram:nova-3-medical+hints + sarvam:codemix+hints | 260 | 81.2% | 13.1% | 0.4% | 5.4% (14) | 0 | 0 |
| sarvam:codemix+hints + gemini:gemini-3.5-transcribe+hints | 260 | 80.8% | 13.5% | 0.4% | 5.4% (14) | 0 | 0 |
| gemini:gemini-3.5-flash+hints + sarvam:codemix | 260 | 80.4% | 15.4% | 0.4% | 3.8% (10) | 0 | 0 |
| deepgram:nova-3-medical+hints + sarvam:codemix | 260 | 78.8% | 16.2% | 0.4% | 4.6% (12) | 0 | 0 |
| sarvam:codemix + gemini:gemini-3.5-transcribe+hints | 260 | 78.1% | 15.8% | 0.4% | 5.8% (15) | 0 | 0 |
| gemini:gemini-3.5-flash + deepgram:nova-3-medical+hints | 260 | 76.2% | 19.6% | 0.4% | 3.8% (10) | 0 | 0 |
| gemini:gemini-3.5-flash+hints + deepgram:nova-3-medical | 260 | 74.6% | 23.1% | 0.4% | 1.9% (5) | 0 | 0 |
| deepgram:nova-3-medical + gemini:gemini-3.5-transcribe+hints | 260 | 72.7% | 21.9% | 0.4% | 5.0% (13) | 0 | 0 |
| gemini:gemini-3.5-flash + sarvam:codemix+hints | 260 | 71.5% | 23.5% | 0.4% | 4.6% (12) | 1 | 0 |
| gemini:gemini-3.5-flash + sarvam:codemix | 260 | 70.4% | 22.3% | 0.4% | 6.9% (18) | 0 | 0 |
| deepgram:nova-3-medical + sarvam:codemix+hints | 260 | 69.6% | 24.2% | 0.4% | 5.8% (15) | 0 | 0 |
| deepgram:nova-3-medical + sarvam:codemix | 260 | 69.2% | 23.5% | 0.4% | 6.9% (18) | 0 | 0 |
| gemini:gemini-3.5-flash + deepgram:nova-3-medical | 260 | 65.4% | 29.6% | 0.4% | 4.6% (12) | 0 | 0 |

**Our own orders**

| First + second | Names | Both right | They differ, so the app asks | Neither heard it | Both agree on a wrong name | Wrong strength agreed by both | Lost 'no' agreed by both |
| --- | --- | --- | --- | --- | --- | --- | --- |
| gemini:gemini-3.5-flash+hints + deepgram:nova-3-medical+hints | 156 | 89.7% | 8.3% | 1.9% | 0.0% (0) | 0 | 1 |
| gemini:gemini-3.5-flash + deepgram:nova-3-medical+hints | 156 | 85.9% | 12.2% | 1.9% | 0.0% (0) | 0 | 1 |
| deepgram:nova-3-medical+hints + gemini:gemini-3.5-transcribe+hints | 156 | 80.8% | 17.3% | 1.9% | 0.0% (0) | 0 | 1 |
| gemini:gemini-3.5-flash+hints + sarvam:codemix+hints | 156 | 76.9% | 21.8% | 1.3% | 0.0% (0) | 0 | 1 |
| gemini:gemini-3.5-flash + sarvam:codemix+hints | 156 | 75.0% | 23.7% | 1.3% | 0.0% (0) | 0 | 1 |
| sarvam:codemix+hints + gemini:gemini-3.5-transcribe+hints | 156 | 74.4% | 23.7% | 1.3% | 0.6% (1) | 0 | 1 |
| deepgram:nova-3-medical+hints + sarvam:codemix+hints | 156 | 73.7% | 25.6% | 0.6% | 0.0% (0) | 0 | 1 |
| gemini:gemini-3.5-flash+hints + sarvam:codemix | 156 | 72.4% | 26.3% | 1.3% | 0.0% (0) | 0 | 1 |
| gemini:gemini-3.5-flash + sarvam:codemix | 156 | 71.8% | 26.9% | 1.3% | 0.0% (0) | 0 | 1 |
| deepgram:nova-3-medical+hints + sarvam:codemix | 156 | 70.5% | 28.2% | 1.3% | 0.0% (0) | 0 | 1 |
| sarvam:codemix + gemini:gemini-3.5-transcribe+hints | 156 | 69.2% | 28.2% | 1.3% | 1.3% (2) | 0 | 1 |
| gemini:gemini-3.5-flash+hints + deepgram:nova-3-medical | 156 | 62.8% | 34.6% | 2.6% | 0.0% (0) | 0 | 2 |
| gemini:gemini-3.5-flash + deepgram:nova-3-medical | 156 | 61.5% | 35.9% | 2.6% | 0.0% (0) | 0 | 1 |
| deepgram:nova-3-medical + sarvam:codemix | 156 | 60.3% | 34.0% | 1.9% | 3.8% (6) | 0 | 1 |
| deepgram:nova-3-medical + gemini:gemini-3.5-transcribe+hints | 156 | 58.3% | 39.1% | 2.6% | 0.0% (0) | 0 | 2 |
| deepgram:nova-3-medical + sarvam:codemix+hints | 156 | 57.7% | 38.5% | 1.9% | 1.9% (3) | 0 | 1 |

Hinting only one of the two was tested, to keep the other independent.
With Deepgram working without hints, the app would ask about 24% of Hindi names, up from 5%, and agreed mistakes did not fall.
On the lookalike lists they did fall, from 6 of 104 to 3 of 105. We chose fewer questions, so the hint list must hold only names the doctor really uses.

## Through the app's own path

The app cuts speech at pauses and sends stretches under 12 seconds, so these are the numbers to expect.

**Hindi conversations**

| Listener | Names right | Names changed | Names missed | Strength + unit | Numbers | Timing | No / nahi kept | Word errors |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| deepgram:nova-3-medical+hints | 89.3% of 56 | 3 | 3 | 80.0% of 15 | 79.5% of 205 | 88.7% of 124 | 77.8% of 90 | 21.6% |
| gemini:gemini-3.5-flash+hints | 92.9% of 56 | 3 | 1 | 93.3% of 15 | 86.8% of 205 | 92.7% of 124 | 90.0% of 90 | 14.2% |
| gemini:gemini-3.5-transcribe+hints | 75.0% of 56 | 8 | 6 | 93.3% of 15 | 69.8% of 205 | 77.4% of 124 | 74.4% of 90 | 32.7% |
| gemini:gemini-3.7-flash+hints | 98.2% of 56 | 1 | 0 | 93.3% of 15 | 83.9% of 205 | 95.2% of 124 | 87.8% of 90 | 16.1% |
| sarvam:codemix+hints | 73.2% of 56 | 11 | 4 | 93.3% of 15 | 82.4% of 205 | 96.8% of 124 | 87.8% of 90 | 12.8% |

| First + second | Names | Both right | They differ, so the app asks | Neither heard it | Both agree on a wrong name | Wrong strength agreed by both | Lost 'no' agreed by both |
| --- | --- | --- | --- | --- | --- | --- | --- |
| deepgram:nova-3-medical+hints + gemini:gemini-3.5-flash+hints | 56 | 85.7% | 12.5% | 0.0% | 1.8% (1) | 0 | 5 |
| gemini:gemini-3.5-flash+hints + sarvam:codemix+hints | 56 | 71.4% | 23.2% | 1.8% | 3.6% (2) | 1 | 3 |
| deepgram:nova-3-medical+hints + gemini:gemini-3.5-transcribe+hints | 56 | 69.6% | 26.8% | 1.8% | 1.8% (1) | 0 | 8 |
| deepgram:nova-3-medical+hints + sarvam:codemix+hints | 56 | 66.1% | 30.4% | 1.8% | 1.8% (1) | 0 | 9 |

**Our own orders**

| Listener | Names right | Names changed | Names missed | Strength + unit | Numbers | Timing | No / nahi kept | Word errors |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| deepgram:nova-3-medical+hints | 92.3% of 156 | 5 | 7 | 87.5% of 56 | 91.3% of 300 | 93.2% of 308 | 98.1% of 52 | 10.1% |
| gemini:gemini-3.5-flash+hints | 94.9% of 156 | 4 | 4 | 98.2% of 56 | 98.7% of 300 | 98.1% of 308 | 98.1% of 52 | 4.6% |
| gemini:gemini-3.5-transcribe+hints | 85.2% of 155 | 14 | 9 | 96.4% of 55 | 93.9% of 294 | 97.1% of 306 | 94.2% of 52 | 9.8% |
| gemini:gemini-3.7-flash+hints | 98.7% of 156 | 0 | 2 | 100.0% of 56 | 99.7% of 300 | 98.4% of 308 | 96.2% of 52 | 4.4% |
| sarvam:codemix+hints | 77.6% of 156 | 27 | 8 | 96.4% of 56 | 96.7% of 300 | 95.5% of 308 | 98.1% of 52 | 8.0% |

| First + second | Names | Both right | They differ, so the app asks | Neither heard it | Both agree on a wrong name | Wrong strength agreed by both | Lost 'no' agreed by both |
| --- | --- | --- | --- | --- | --- | --- | --- |
| deepgram:nova-3-medical+hints + gemini:gemini-3.5-flash+hints | 156 | 90.4% | 9.6% | 0.0% | 0.0% (0) | 0 | 1 |
| deepgram:nova-3-medical+hints + gemini:gemini-3.5-transcribe+hints | 155 | 80.6% | 18.1% | 1.3% | 0.0% (0) | 0 | 1 |
| gemini:gemini-3.5-flash+hints + sarvam:codemix+hints | 156 | 75.6% | 23.1% | 1.3% | 0.0% (0) | 0 | 1 |
| deepgram:nova-3-medical+hints + sarvam:codemix+hints | 156 | 71.8% | 28.2% | 0.0% | 0.0% (0) | 0 | 1 |

Cutting costs Gemini 3.5 Flash a few names in conversation, because a short stretch gives it less to go on.
Pauses of 0.5, 0.7, 0.9 and 1.2 seconds were tried. The differences were 2 to 4 names out of 56, too few to call. We use 0.9 shrinking to 0.6.

## Words invented when nobody is speaking

| Listener | Clips | Clips with invented words | Invented words | What it wrote |
| --- | --- | --- | --- | --- |
| deepgram:nova-3-medical+hints | 40 | 0 | 0 | nothing |
| deepgram:nova-3-medical | 40 | 0 | 0 | nothing |
| deepgram:nova-3 | 40 | 0 | 0 | nothing |
| gemini:gemini-3.5-flash+hints | 40 | 0 | 0 | nothing |
| gemini:gemini-3.5-flash | 40 | 1 | 14 | silence-1: क्या तकलीफ है? |
| gemini:gemini-3.5-transcribe+hints | 40 | 2 | 2 | silence-2: Lafutidine.; traffic-4: ▨ |
| gemini:gemini-3.5-transcribe | 40 | 3 | 3 | traffic-5: c'est; traffic-6: a; traffic-8: b |
| gemini:gemini-3.7-flash+hints | 40 | 12 | 42 | silence-1: लगाना नहीं है लगाती हूँ; silence-2: वजन बढ़ रहा है क्या?; silence-3: और घबराहट और उलझन होती है? हाँ; music-1: बेटा दवाई लिखना क्या है? दवाई लिखना है क्या? हां; music-5: एक हफ्ता बाद दिखाइए; traffic-6: हम्म; fan-7: 1 minute; fan-8: Pramipex; traffic-8: Luramax; fan-9: अरे; fan-11: Gastroenterologist; fan-12: चक्कर आ रही है |
| gemini:gemini-3.8-flash | 40 | 14 | 37 | silence-1: अरे बहुत-बहुत बधाई हो। हां।; fan-1: cough; fan-2: आ रहा है?; music-2: नहीं, यह तो; fan-4: और जो सांस में दिक्कत होती है; fan-5: कब्ज रहती है? नहीं।; traffic-5: and; fan-6: 2; traffic-6: A; music-6: यह; traffic-7: एक चम्मच; fan-10: चलो; music-10: और यह एक दिन छोड़के; fan-11: 20 20 |
| sarvam:codemix+hints | 40 | 0 | 0 | nothing |
| sarvam:codemix | 40 | 0 | 0 | nothing |

The two newer Flash models made up clinical lines in about a third of these clips, including names that look like medicines.
That is why the app uses 3.5 and not the newer ones, though 3.7 got more names right on real speech.
In a separate run cut the app's way, 3.5 Flash wrote one invented sentence with no medicine in it over noise, and Sarvam wrote "So." twice.
The app also skips silence before sending, and the server never forwards a silent file.

## Speech that went missing

| Listener | Clips of real speech | Nothing at all | Under half the words | Stuck in a loop |
| --- | --- | --- | --- | --- |
| deepgram:nova-3+hints | 408 | 1 | 0 | 0 |
| deepgram:nova-3-medical+hints | 631 | 5 | 10 | 0 |
| deepgram:nova-3-medical | 631 | 6 | 5 | 0 |
| deepgram:nova-3 | 631 | 2 | 1 | 0 |
| gemini:gemini-3.5-flash+hints | 631 | 3 | 2 | 1 |
| gemini:gemini-3.5-flash | 631 | 2 | 2 | 0 |
| gemini:gemini-3.5-transcribe+hints | 631 | 8 | 43 | 2 |
| gemini:gemini-3.5-transcribe | 631 | 13 | 40 | 1 |
| gemini:gemini-3.8-flash | 243 | 0 | 1 | 0 |
| sarvam:codemix+hints | 631 | 1 | 2 | 0 |
| sarvam:codemix | 631 | 1 | 1 | 0 |
| sarvam:verbatim+hints | 142 | 0 | 0 | 0 |
| sarvam:verbatim | 461 | 0 | 1 | 0 |

Gemini 3.5 Transcribe is built for this job and still skipped long parts of real conversation, so it was dropped.

## When the hint list holds only lookalikes

| Listener | Clips | Names | Right, no hints | Right, wrong hints | Pulled to a hinted name that was not said |
| --- | --- | --- | --- | --- | --- |
| deepgram:nova-3-medical+hints | 94 | 104 | 77.9% | 70.2% | 8: Ritehist became Betahist, Fluner became Flunarin, Telsant AM became Telsartan, azoran became Atorin, Duloxee became Atarax, Proprazolam became Propranolol, Olmez became Olmesar, Wysolone became Viscodyne |
| gemini:gemini-3.5-flash+hints | 95 | 105 | 80.0% | 78.1% | 3: Fluner became Flunarin, Biselect became Bisonext, Kortuf became Cortsar |
| gemini:gemini-3.5-transcribe+hints | 95 | 105 | 70.5% | 68.6% | 10: Fluner became Flunarin, Rosuvel became Rosuvas, Duloxee became Dolonex E, Proprazolam became Propranolol, Olmez became Olmesar, Pan D became Pantin, Wysolone became Vesilife, Amoxyclav became Amoxycillin, Combiflam became Combutol, Moxikind CV became Moxiforce CV |
| sarvam:codemix+hints | 95 | 105 | 81.0% | 74.3% | 4: Leecast M became Lacoset, Proprazolam became Propranolol, Pan D became Panac D, Wysolone became Vesilife |

## How long it takes

One request at a time on a quiet line, for clips of 3 to 7 seconds:

| Listener | Middle | Slowest | Requests |
|---|---|---|---|
| Sarvam codemix, hints | 0.25 s | 0.53 s | 10 |
| Deepgram Nova-3 Medical, hints | 0.37 s | 1.76 s | 25 |
| Gemini 3.5 Flash, hints | 1.06 s | 1.65 s | 25 |
| Gemini 3.5 Transcribe, hints | 1.08 s | 1.52 s | 10 |
| Gemini 3.7 Flash | 1.74 s | 9.17 s | 10 |
| Gemini 3.8 Flash | 2.32 s | 11.11 s | 10 |

In real Chrome, from the last spoken word to both listeners' words on the page:

| Pair | Middle | Worst | Visits |
|---|---|---|---|
| Used now | 1.7 to 2.2 s | 2.8 to 3.1 s | 3, about 11 stretches each |
| Without Gemini | 1.5 s | 2.9 s | 1, 11 stretches |

- A stretch is sent 0.35 seconds after the voice stops, before the app is sure the pause is real. If the doctor carries on, that answer is thrown away. This sends about 1.7 times the sound.
- If a listener is silent for 2 seconds, a second request races the first. Once one has answered, the other gets until 3.5 seconds.
- Before those two limits were added, the worst case was 5.0 seconds.
- A 72 second recording uploaded as a file came back in 5 to 6 seconds.

## Removing noise first

Tried with ffmpeg's `afftdn` on the 72 fan and traffic clips.

| Listener | Noise | Names | Numbers | "No" kept | Word errors |
|---|---|---|---|---|---|
| Gemini 3.5 Flash | fan | 97.4% to 97.4% | 100% to 98.7% | 100% to 100% | 2.0% to 2.6% |
| Gemini 3.5 Flash | traffic | 92.3% to 94.9% | 100% to 98.7% | 76.9% to 92.3% | 5.2% to 5.0% |
| Deepgram | fan | 92.3% to 92.3% | 92.0% to 90.7% | 100% to 100% | 9.3% to 9.1% |
| Deepgram | traffic | 92.3% to 92.3% | 89.3% to 89.3% | 92.3% to 92.3% | 12.8% to 14.1% |

No clear gain, so it stays off.
The change in "no" is 2 words out of 13. It is worth a proper test on real clinic noise.

## Deepgram's number formatting

With `numerals=true`, Deepgram split numbers, as in "4 57 mg" for 457 and "6 50" for 650.
On 58 clips, 33 of them picked because Deepgram had got a strength wrong, 39 of 79 strengths were right with it and 47 of 79 without.
It is now off, so Deepgram writes "six fifty" and our own code reads it.
The full-clip tables above were run with it on, apart from a few retried clips. The app-path tables were run with it off.

## The recorder, in real browsers

Chrome was given a WAV file as its microphone. Safari's engine (WebKit) has no fake microphone, so the same file was played into a stream.

| Check | Chrome | Safari's engine |
|---|---|---|
| Records, cuts and sends a visit | Pass | Pass |
| Goes offline mid-visit, queues, sends when back | Pass | Not run |
| Server broken: says so, keeps the sound, retries when asked | Pass | Not run |
| Tab closed mid-sentence: the sentence comes back on reopening | Pass | Not run |
| New patient while the last one's words are on the way | Pass | Not run |
| Permission refused, or opened inside Instagram: says so plainly | Pass | Not run |
| Sign-off leaves no sound on the device | Pass | Not run |
| MP3, M4A, Ogg Opus, WebM, WAV, FLAC and AAC files | Pass | Pass |
| 15 minute file accepted, 16.5 minute file refused | Pass | Pass |

Bugs these runs found, now fixed: a retry pressed the moment a failure showed was ignored, and new sound used up the tries of a stretch that was failing.

## Limits of this test

- Our own clips use computer voices, four of five from Google's voice maker, which may favour Gemini. The public clips are people.
- The noise is made by a program and was not recorded in a clinic. No real clinic visit was tested.
- The Hindi conversations hold only 56 medicine names, so a gap of 3 or 4 points there means nothing.
- The dataset has typing errors, and nobody with medical training has checked our scoring.
- No real phone was used, and a real phone call was never tested, only the code path for one.
- Tamil was not tested at all.
- Delays were measured from a home connection. The hosted site will differ.

## Privacy

- Deepgram is told on every request not to train on the sound (`mip_opt_out`) and to hide the hints in its usage log (`redact_usage`).
- Sarvam trains on what it is sent unless the account opts out. There is no setting per request. **Someone has to switch it off in the Sarvam account settings.**
- The server logs which listener failed and why, never the sound or the words.

## What it cost

At list prices, about 260 Sarvam credits, $5 to $9 at Deepgram and about $7 at Gemini.
The Deepgram key can't read its own bill, so the range covers whether opting out of training costs extra.

## Run it again

```bash
# 1. Download the dataset's parquet files into bench/speech/.cache/eka/en and /hi, then
uv run --no-project --with pyarrow python -I bench/speech/prepare.py
GTOK=<token> GPROJECT=<project> python3 -I bench/speech/make-own.py
# 2. With the keys in the environment
alias bench="node --import ./bench/speech/hook.mjs"
bench bench/speech/run.ts gemini:gemini-3.5-flash+hints@hindi deepgram:nova-3-medical+hints@path
bench bench/speech/report.ts clips      # or noise, path, pairs, empty, trap, drops, misses
bench bench/speech/browser/check.ts     # or real, faults, safari, cuts
```
