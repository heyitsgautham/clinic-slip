# Which services listen, and how well

Tested on 24 and 25 December 2026, from one laptop in India on home internet.
Every request went through the same code the app uses, in `src/server/listen/`.

## What listens today

**Gemini 3.5 Flash first, and Deepgram Nova-3 Medical second.** Sarvam Saaras v4 (codemix) steps in when one of them fails.
For Tamil, Deepgram's general Nova-3 set to Tamil takes the second place, because the medical one doesn't know Tamil.
Gemini did better in our first test, which is further down. Its billing was off for most of 25 December, so the longer tests were run on the spare pair, Sarvam and Deepgram.

These numbers are for that spare pair, run through the whole listening step, for a doctor whose pad has learned nothing yet.
Every clip was cut at its pauses the way the app cuts it.

| Set | Listener | Names right | Strength + unit | Numbers | Timing | No / nahi kept | Word errors |
|---|---|---|---|---|---|---|---|
| Hindi conversations, people | Sarvam | 78.6% of 56 | 93.3% of 15 | 82.9% of 205 | 96.0% of 124 | 85.6% of 90 | 13.1% |
| Hindi conversations, people | Deepgram | 71.4% of 56 | 80.0% of 15 | 77.6% of 205 | 84.7% of 124 | 77.8% of 90 | 23.2% |
| Our own mixed orders, with noise | Sarvam | 73.1% of 156 | 96.4% of 56 | 96.3% of 300 | 95.5% of 308 | 98.1% of 52 | 8.1% |
| Our own mixed orders, with noise | Deepgram | 93.6% of 156 | 85.7% of 56 | 90.3% of 300 | 92.5% of 308 | 96.2% of 52 | 11.2% |
| Slow orders | Sarvam | 90.0% of 20 | 100.0% of 2 | 96.6% of 29 | 100.0% of 40 | - | 4.4% |
| Slow orders | Deepgram | 90.0% of 20 | 100.0% of 2 | 86.2% of 29 | 97.5% of 40 | - | 7.5% |
| Tamil orders | Sarvam | 79.5% of 44 | 100.0% of 6 | 81.7% of 82 | 94.4% of 90 | 100.0% of 14 | 17.6% |
| Tamil orders | Deepgram | 75.0% of 44 | 83.3% of 6 | 73.2% of 82 | 93.3% of 90 | 100.0% of 14 | 19.4% |
| English, people | Sarvam | 81.0% of 63 | 94.3% of 53 | 97.7% of 87 | 100.0% of 2 | 100.0% of 7 | 4.4% |
| English, people | Deepgram | 73.0% of 63 | 83.0% of 53 | 85.1% of 87 | 50.0% of 2 | 100.0% of 7 | 7.1% |

| Set | Names | Both right | They differ, so the app asks | Neither heard it | Both agree on a wrong name | Lost "no" agreed by both |
|---|---|---|---|---|---|---|
| Hindi conversations, people | 56 | 62.5% | 30.4% | 1.8% | 5.4% (3) | 10 |
| Our own mixed orders, with noise | 156 | 69.2% | 30.8% | 0.0% | 0.0% (0) | 1 |
| Slow orders | 20 | 90.0% | 10.0% | 0.0% | 0.0% (0) | 0 |
| Tamil orders | 44 | 63.6% | 34.1% | 0.0% | 2.3% (1) | 0 |
| English, people | 63 | 63.5% | 31.7% | 0.0% | 4.8% (3) | 0 |

The app trusts a name only when both agree. When they differ it asks, which is about three names in ten here.
Clips with nobody speaking, 40 of them, gave one invented letter ("O") from Sarvam and nothing from Deepgram.

**The blind voice test.** An AI agent that had not seen the code played 55 recordings, all in computer voices, into the finished app, with this pair listening.
They marked every field by hand. This was before the fixes described below.

| Group | Medicine fields (546) | Other facts (175) |
|---|---|---|
| Right | 452 (83%) | 156 (89%) |
| Wrong, marked for checking | 54 (10%) | 2 (1%) |
| **Wrong with no sign** | **1** | **8 (5%)** |
| Missing, listed under "Heard, not used" | 9 (2%) | 1 |
| Missing, shown as a blank or a question | 17 (3%) | 0 |
| **Missing with no sign** | **13 (2%)** | **8 (5%)** |

| Language | Medicine fields right | Facts right | Silent errors, both kinds |
|---|---|---|---|
| English | 357 of 421 (85%) | 96 of 104 (92%) | 21 |
| Hindi and mixed | 65 of 80 (81%) | 43 of 47 (91%) | 3 |
| Tamil | 30 of 45 (67%) | 17 of 24 (71%) | 6 |

Three medicines nobody ordered for the patient also reached the page. All three were marked.

## What it still gets wrong

These matter more than the averages.

1. **A lost "nahi" that both agree on.** In traffic noise, "साँस में तकलीफ नहीं" (no trouble breathing) came back as "तकलीफ है" from every service tested. Two listeners don't protect against this. Today's pair both lost a "no" in 10 of 127 Hindi conversations and 1 of our 144 orders.
2. **Tamil speech is experimental.** Both got the name right about two times in three. Numbers said the long way are often misread, as in "130" written as "10030".
3. **Tamil and Hindi brand names often need a tap.** One computer voice's "डोलो" is still "2 Look" to Sarvam. Deepgram now hears Dolo, so the app asks.
4. **Names that sound alike.** Told to expect Omez and not Olmez, both listeners wrote Omez when Olmez was said. We added Olmez to the list, and they now differ, so the app asks. Pairs we haven't thought of remain.
5. **Brands outside the list.** Being told 50 common names costs about 3 rarer names in 100. Deepgram wrote a common name that nobody said in 11 of 100 such clips. Sarvam never did.
6. **Someone else talking nearby** gets written down too. No service here can tell whose voice it is.
7. **Sudden, uneven noise**, such as a horn, a crying baby or a loud clock, can still delay a line by 2 to 8 seconds.

## How the test was done

| Set | Clips | Minutes | What it is |
|---|---|---|---|
| Hindi leaflets | 193 | 61 | People reading medicine leaflets, from the public Eka dataset |
| Hindi conversations | 127 | 33 | Staged doctor and patient talk in mixed Hindi and English, same dataset |
| English | 213 | 45 | A fixed random sample of the clips that name a medicine, same dataset. Today's pair ran on the first 60 |
| Our own orders | 144 | 11 | 36 invented mixed orders, each clean, over a fan, in traffic, and with someone else talking |
| Slow orders | 20 | 6 | Invented orders in English and Hindi with 1.2 to 4 seconds between the pieces |
| Tamil orders | 48 | 3 | 24 invented orders, half in the macOS Tamil voice and half in Sarvam's own voices |
| Tamil, people | 40 | 9 | People reading general text, from the public FLEURS set. No medicines |
| Nobody speaking | 40 | 5 | Silence, fan, traffic and music |

The public clips are [ekacare/eka-medical-asr-evaluation-dataset](https://huggingface.co/datasets/ekacare/eka-medical-asr-evaluation-dataset), MIT licence, and [google/fleurs](https://huggingface.co/datasets/google/fleurs), CC BY 4.0.

- **Names** are compared by sound, so "ग्लाइकोमेट" and "க்ளைக்கோமெட்" both match "Glycomet". One lost or changed consonant counts as wrong.
- **Numbers, strengths, timing and "no"** are compared as sets. "फाइव हंड्रेड" equals "500".
- **Hints** are names a listener is told to expect. In the comparisons marked "+hints", they are 50 names with the clip's own hidden among others.
- **Word errors** ignore script, so "after" and "आफ्टर" are the same.

Settings, exactly as sent:

| Service | Settings |
|---|---|
| Sarvam | `saaras:v4`, `mode` codemix, verbatim or translit, language left to detect, word times on, hints as `keyterms` |
| Deepgram | `nova-3-medical` or `nova-3`, `language=multi` (or `ta`), `punctuate`, `mip_opt_out`, `redact_usage`, hints as `keyterm` |
| Gemini 3.5 Transcribe | word times on, hints as `customVocabulary` |
| Gemini Flash | temperature 0, thinking LOW, the instruction in `listeners.ts`, hints added to that instruction |

## Slow speech, and the order that vanished

The blind test lost two whole orders when the doctor paused after the name. Sarvam heard "Tablet Telma" on its own and wrote `TabletTelma`.

Two things changed.
A form word stuck to a name is now split, in English, Hindi and Tamil letters.
And a stretch with under 2.5 seconds of talking stays open for up to 5 seconds, so the rest of the order joins it, with the long pause shortened.
The first words still show at once, and are replaced when more arrive.

On the 20 slow orders:

| Listener | Names right | Names changed | Names missed | Strength + unit | Numbers | Timing | No / nahi kept | Word errors |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Sarvam, each piece alone | 75.0% of 20 | 2 | 3 | 100.0% of 2 | 96.6% of 29 | 97.5% of 40 | - | 10.0% |
| Sarvam, joined | 75.0% of 20 | 3 | 2 | 100.0% of 2 | 93.1% of 29 | 100.0% of 40 | - | 7.5% |
| Deepgram, each piece alone | 75.0% of 20 | 3 | 2 | 100.0% of 2 | 65.5% of 29 | 77.5% of 40 | - | 19.4% |
| Deepgram, joined | 75.0% of 20 | 4 | 1 | 100.0% of 2 | 86.2% of 29 | 97.5% of 40 | - | 10.0% |

These runs used each clip's own names as hints. With today's list of common brands both listeners got 90% of the names.
Joining mostly helped Deepgram, which wrote "Cesopicàs" for "छह सौ पचास" when it stood alone.
It made one new risk: "forty" (pause) "one in the morning" could read as 41. Where two numbers were said apart, a comma now keeps them apart.
Both of the lost orders now come back whole in real Chrome with the real services.

## Tamil

| Listener | Names right | Names changed | Names missed | Strength + unit | Numbers | Timing | No / nahi kept | Word errors |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| sarvam:codemix | 75.0% of 44 | 10 | 1 | 100.0% of 6 | 84.1% of 82 | 96.7% of 90 | 100.0% of 14 | 16.6% |
| sarvam:verbatim | 79.5% of 44 | 9 | 0 | 66.7% of 6 | 81.7% of 82 | 94.4% of 90 | 100.0% of 14 | 14.8% |
| deepgram:nova-3/ta | 75.0% of 44 | 11 | 0 | 83.3% of 6 | 73.2% of 82 | 93.3% of 90 | 100.0% of 14 | 19.4% |
| deepgram:nova-3/multi | 72.7% of 44 | 7 | 5 | 0.0% of 6 | 56.1% of 82 | 72.2% of 90 | 92.9% of 14 | 30.9% |
| deepgram:whisper-large/ta | 72.7% of 44 | 11 | 1 | 16.7% of 6 | 75.6% of 82 | 81.1% of 90 | 100.0% of 14 | 23.0% |
| deepgram:enhanced/ta | 47.7% of 44 | 22 | 1 | 0.0% of 6 | 51.2% of 82 | 74.4% of 90 | 100.0% of 14 | 40.3% |
| deepgram:nova-3-medical | 56.8% of 44 | 17 | 2 | 0.0% of 6 | 0.0% of 82 | 8.9% of 90 | 0.0% of 14 | 92.6% |

The names above come from computer voices. On people reading general Tamil text:

| Listener | Clips | Word errors |
| --- | --- | --- |
| sarvam:codemix | 35 | 17.1% |
| sarvam:verbatim | 35 | 15.3% |
| deepgram:nova-3/ta | 35 | 21.0% |
| deepgram:whisper-large/ta | 35 | 43.9% |
| deepgram:nova-3-medical | 35 | 116.9% |

- Deepgram's general Nova-3, told to expect Tamil, is the best second listener that needs no new account. It comes from another company than the first, so its mistakes are mostly its own.
- Sarvam's verbatim mode beside its codemix mode agreed on a wrong name in 2 of 44, against 1 of 44 for today's pair. It is close, but it is the same company twice, so one outage or one blind spot would take both.
- Whisper large got 44% of ordinary Tamil words wrong. AI4Bharat's models need a server of our own, so they were not tested.
- Hints made no difference to Deepgram's Tamil model.
- Sarvam names the language with every answer. When it says Tamil, the medical model's answer is thrown away and the Tamil one is asked. If that fails, the page is told that only one listener heard it.

## Which names the listeners are told to expect

A new doctor has no list yet, so both listeners get 50 brands that Indian general physicians often write.
As the pad learns the doctor's own names, those go first.

| What the listener is told | Common brands right, 37 clips | Other names right, 100 clips |
|---|---|---|
| Sarvam, no hints | 73.3% of 60 | 79.1% of 134 |
| Sarvam, 50 common brands | 85.0% of 60 | 76.1% of 134 |
| Sarvam, 25 of them in English and Hindi letters | 81.7% of 60 | 73.9% of 134 |
| Deepgram, no hints | 48.3% of 60 | 74.6% of 134 |
| Deepgram, 50 common brands | 78.3% of 60 | 71.6% of 134 |
| Deepgram, the same in English and Hindi letters | 71.7% of 60 | 70.1% of 134 |

- Hindi letters did not help. English letters alone did better for both services, so only those are sent. Tamil letters made both listeners agree on more wrong names, 4 of 44 against 1.
- The list helps most orders and slightly hurts rare names. The two listeners agreed on a wrong name as often as before, 7 of 134 against 6.
- 20 of the 60 names in the "common" test come from the blind test's computer voices. The rest are people.
- After this test Olmez and Folitrax replaced two names on the list, for the reason given near the top.

## How much sound is sent, and how long it takes

The app sends a stretch 0.3 seconds after the voice stops, before it is sure the pause is real. If the doctor goes on, that copy was wasted.
A budget now limits the waste.

| | Before | Now |
|---|---|---|
| The blind test's 125 second visit | 375 s sent, 3.0 times | 169 s sent, 1.35 times |
| All 53 short blind recordings, replayed | 1.4 times | 1.0 times |
| People talking, 127 clips | 1.7 times | 1.2 times |
| Words shown after the last word, if an answer takes 0.5 s | middle 0.80 s, 9 in 10 under 0.83 s | middle 0.82 s, 9 in 10 under 1.22 s |

A recording of 8 seconds can still reach 1.64 times, because the first try is always allowed.

In real Chrome with the real services, from the last spoken word to both listeners' words on the page:

| Pair | Middle | Worst | Visits |
|---|---|---|---|
| Today's pair | 1.6 to 2.1 s | 2.4 to 3.8 s | 3, about 11 stretches each |
| Gemini and Deepgram, first test | 1.7 to 2.2 s | 2.8 to 3.1 s | 3, about 11 stretches each |

Over 686 stretches, both of today's listeners had answered after 0.52 seconds at the middle, 0.84 for nine in ten, and 2.7 at worst.
Tamil takes 0.73 at the middle and 1.8 for nine in ten, because the right second listener is asked after the first has heard Tamil.
If a listener is silent for 2 seconds, a second request races the first. Once one has answered, the other gets until 3.5 seconds.
A listener that refuses our key or has no credit is left alone for ten minutes, so it adds no delay.

## Pauses in noise

In the blind test's traffic recordings the last line waited for Finish, because the noise after the voice was louder than the room had been.
Now a sound as steady as an engine or a fan counts as a pause, however loud, and so does 1.6 seconds with no voice near its usual loudness.

| Check | Before | Now |
|---|---|---|
| Blind test, two traffic recordings, last line after the last word | only at Finish, over 6 s | about 0.5 s, plus the answer |
| 66 mixes of speech with 20 real and 2 made-up noises, words shown within 2 s | 103 of 132 | 120 of 132 |

The real noises are engines, horns, trains, vacuum cleaners, washing machines, rain, wind, typing, a clock and a baby, from the public ESC-50 set.
A soft last word such as "nahi", 30 dB under the voice, is still kept in every test.

## The recorder, in real browsers

Chrome was given a WAV file as its microphone. Safari's engine (WebKit) has no fake microphone, so the same file was played into a stream.

| Check | Chrome | Safari's engine |
|---|---|---|
| Records, cuts and sends a visit | Pass | Pass |
| A slow order comes back as one stretch | Pass | Not run |
| Traffic: the last line comes without Finish | Pass | Not run |
| Goes offline mid-visit, queues, sends when back | Pass | Not run |
| Server broken: says so, keeps the sound, retries when asked | Pass | Not run |
| Refresh mid-sentence: loses about half a second, and says so | Pass | Not run |
| Tab closed mid-sentence: the sentence comes back on reopening | Pass | Not run |
| Waiting visits get their own words back, each under its own patient | Pass | Not run |
| New patient while the last one's words are on the way | Pass | Not run |
| Permission refused, or opened inside Instagram: says so plainly | Pass | Not run |
| Sign-off leaves no sound on the device | Pass | Not run |
| MP3, M4A, Ogg Opus, WebM, WAV, FLAC and AAC files | Pass | Pass |
| 15 minute file accepted, 16.5 minute file refused | Pass | Pass |

Bugs these runs found, now fixed:

- A refresh mid-sentence lost everything since the last pause, 9.5 seconds in the blind test. The sound was saved but taken for another tab's.
- Finish could report "done" while the last order was still being saved. It happened in one of three real visits.
- A retry pressed the moment a failure showed was ignored.
- New sound used up the tries of a stretch that was failing.

## The first comparison, with Gemini

This is the better pair, and the one in use: Gemini 3.5 Flash with hints, then Deepgram Nova-3 Medical with hints, with Sarvam stepping in if one fails.
The setting is `LISTENERS=gemini:gemini-3.5-flash+hints,deepgram:nova-3-medical+hints,sarvam:codemix+hints`.

- Both got the name right 94% of the time in Hindi, 89% in English and 90% on our own noisy clips. No other pair did better on any of the three.
- They rarely make the same mistake. Of 842 names, both agreed on a wrong one 6 times, and 4 of those come from the dataset's own labels.
- Gemini can loop. One clip came back as one phrase repeated 100 times. The server throws such an answer away and asks again.

The tables below are whole clips, not cut at pauses.

### Hindi conversations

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

### Hindi leaflets, read aloud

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

### English

| Listener | Names right | Names changed | Names missed | Strength + unit | Numbers | Timing | No / nahi kept | Word errors |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| deepgram:nova-3+hints | 85.0% of 260 | 35 | 4 | 85.6% of 111 | 84.0% of 275 | 92.0% of 100 | 100.0% of 19 | 7.0% |
| deepgram:nova-3-medical+hints | 90.8% of 260 | 21 | 3 | 83.8% of 111 | 82.2% of 275 | 97.0% of 100 | 100.0% of 19 | 6.1% |
| deepgram:nova-3-medical | 75.4% of 260 | 59 | 5 | 82.9% of 111 | 81.8% of 275 | 96.0% of 100 | 100.0% of 19 | 7.6% |
| deepgram:nova-3 | 74.2% of 260 | 60 | 7 | 82.9% of 111 | 82.5% of 275 | 92.0% of 100 | 100.0% of 19 | 8.7% |
| gemini:gemini-3.5-flash+hints | 92.7% of 260 | 17 | 2 | 97.3% of 111 | 99.3% of 275 | 99.0% of 100 | 100.0% of 19 | 4.0% |
| gemini:gemini-3.5-flash | 79.2% of 260 | 50 | 4 | 97.3% of 111 | 98.9% of 275 | 99.0% of 100 | 100.0% of 19 | 4.9% |
| gemini:gemini-3.5-transcribe+hints | 89.2% of 260 | 25 | 3 | 97.3% of 111 | 98.9% of 275 | 99.0% of 100 | 100.0% of 19 | 4.1% |
| gemini:gemini-3.5-transcribe | 76.2% of 260 | 56 | 6 | 95.5% of 111 | 97.5% of 275 | 99.0% of 100 | 100.0% of 19 | 5.4% |
| sarvam:codemix+hints | 83.8% of 260 | 39 | 3 | 89.2% of 111 | 97.8% of 275 | 100.0% of 100 | 100.0% of 19 | 5.1% |
| sarvam:codemix | 81.2% of 260 | 45 | 4 | 96.4% of 111 | 98.5% of 275 | 99.0% of 100 | 100.0% of 19 | 5.3% |

### Our own mixed orders, all four sound versions together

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

### Which pairs make different mistakes

"They differ" is a question for the doctor. "Both agree on a wrong name" is the dangerous one, because the app would trust it.

**Hindi**

| First + second | Names | Both right | They differ, so the app asks | Neither heard it | Both agree on a wrong name | Wrong strength agreed by both | Lost 'no' agreed by both |
| --- | --- | --- | --- | --- | --- | --- | --- |
| gemini:gemini-3.5-flash+hints + deepgram:nova-3-medical+hints | 426 | 93.9% | 4.9% | 0.9% | 0.2% (1) | 2 | 2 |
| deepgram:nova-3-medical+hints + gemini:gemini-3.5-transcribe+hints | 426 | 85.9% | 11.7% | 1.6% | 0.7% (3) | 2 | 10 |
| gemini:gemini-3.5-flash+hints + sarvam:codemix+hints | 426 | 83.6% | 14.8% | 0.9% | 0.7% (3) | 4 | 2 |
| gemini:gemini-3.5-flash+hints + sarvam:codemix | 426 | 82.6% | 16.0% | 0.7% | 0.7% (3) | 3 | 2 |
| deepgram:nova-3-medical+hints + sarvam:codemix+hints | 426 | 81.5% | 16.7% | 1.2% | 0.7% (3) | 1 | 9 |
| deepgram:nova-3-medical+hints + sarvam:codemix | 426 | 81.0% | 17.1% | 0.9% | 0.9% (4) | 1 | 9 |
| sarvam:codemix + gemini:gemini-3.5-transcribe+hints | 426 | 77.2% | 20.0% | 0.9% | 1.9% (8) | 1 | 8 |
| sarvam:codemix+hints + gemini:gemini-3.5-transcribe+hints | 426 | 77.0% | 20.7% | 1.4% | 0.9% (4) | 2 | 8 |
| gemini:gemini-3.5-flash+hints + deepgram:nova-3-medical | 426 | 74.6% | 23.9% | 0.7% | 0.7% (3) | 2 | 2 |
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
| gemini:gemini-3.5-flash+hints + deepgram:nova-3-medical | 260 | 74.6% | 23.1% | 0.4% | 1.9% (5) | 0 | 0 |
| deepgram:nova-3-medical + gemini:gemini-3.5-transcribe+hints | 260 | 72.7% | 21.9% | 0.4% | 5.0% (13) | 0 | 0 |
| deepgram:nova-3-medical + sarvam:codemix+hints | 260 | 69.6% | 24.2% | 0.4% | 5.8% (15) | 0 | 0 |
| deepgram:nova-3-medical + sarvam:codemix | 260 | 69.2% | 23.5% | 0.4% | 6.9% (18) | 0 | 0 |

**Our own orders**

| First + second | Names | Both right | They differ, so the app asks | Neither heard it | Both agree on a wrong name | Wrong strength agreed by both | Lost 'no' agreed by both |
| --- | --- | --- | --- | --- | --- | --- | --- |
| gemini:gemini-3.5-flash+hints + deepgram:nova-3-medical+hints | 156 | 89.7% | 8.3% | 1.9% | 0.0% (0) | 0 | 1 |
| deepgram:nova-3-medical+hints + gemini:gemini-3.5-transcribe+hints | 156 | 80.8% | 17.3% | 1.9% | 0.0% (0) | 0 | 1 |
| gemini:gemini-3.5-flash+hints + sarvam:codemix+hints | 156 | 76.9% | 21.8% | 1.3% | 0.0% (0) | 0 | 1 |
| sarvam:codemix+hints + gemini:gemini-3.5-transcribe+hints | 156 | 74.4% | 23.7% | 1.3% | 0.6% (1) | 0 | 1 |
| deepgram:nova-3-medical+hints + sarvam:codemix+hints | 156 | 73.7% | 25.6% | 0.6% | 0.0% (0) | 0 | 1 |
| gemini:gemini-3.5-flash+hints + sarvam:codemix | 156 | 72.4% | 26.3% | 1.3% | 0.0% (0) | 0 | 1 |
| deepgram:nova-3-medical+hints + sarvam:codemix | 156 | 70.5% | 28.2% | 1.3% | 0.0% (0) | 0 | 1 |
| sarvam:codemix + gemini:gemini-3.5-transcribe+hints | 156 | 69.2% | 28.2% | 1.3% | 1.3% (2) | 0 | 1 |
| gemini:gemini-3.5-flash+hints + deepgram:nova-3-medical | 156 | 62.8% | 34.6% | 2.6% | 0.0% (0) | 0 | 2 |
| deepgram:nova-3-medical + sarvam:codemix | 156 | 60.3% | 34.0% | 1.9% | 3.8% (6) | 0 | 1 |
| deepgram:nova-3-medical + gemini:gemini-3.5-transcribe+hints | 156 | 58.3% | 39.1% | 2.6% | 0.0% (0) | 0 | 2 |
| deepgram:nova-3-medical + sarvam:codemix+hints | 156 | 57.7% | 38.5% | 1.9% | 1.9% (3) | 0 | 1 |

### The same pairs, cut at pauses

**Hindi conversations**

| First + second | Names | Both right | They differ, so the app asks | Neither heard it | Both agree on a wrong name | Wrong strength agreed by both | Lost 'no' agreed by both |
| --- | --- | --- | --- | --- | --- | --- | --- |
| deepgram:nova-3-medical+hints + gemini:gemini-3.5-flash+hints | 56 | 85.7% | 12.5% | 0.0% | 1.8% (1) | 0 | 5 |
| gemini:gemini-3.5-flash+hints + sarvam:codemix+hints | 56 | 71.4% | 23.2% | 1.8% | 3.6% (2) | 1 | 3 |
| deepgram:nova-3-medical+hints + gemini:gemini-3.5-transcribe+hints | 56 | 69.6% | 26.8% | 1.8% | 1.8% (1) | 0 | 8 |
| deepgram:nova-3-medical+hints + sarvam:codemix+hints | 56 | 66.1% | 30.4% | 1.8% | 1.8% (1) | 0 | 9 |

**Our own orders**

| First + second | Names | Both right | They differ, so the app asks | Neither heard it | Both agree on a wrong name | Wrong strength agreed by both | Lost 'no' agreed by both |
| --- | --- | --- | --- | --- | --- | --- | --- |
| deepgram:nova-3-medical+hints + gemini:gemini-3.5-flash+hints | 156 | 90.4% | 9.6% | 0.0% | 0.0% (0) | 0 | 1 |
| deepgram:nova-3-medical+hints + gemini:gemini-3.5-transcribe+hints | 155 | 80.6% | 18.1% | 1.3% | 0.0% (0) | 0 | 1 |
| gemini:gemini-3.5-flash+hints + sarvam:codemix+hints | 156 | 75.6% | 23.1% | 1.3% | 0.0% (0) | 0 | 1 |
| deepgram:nova-3-medical+hints + sarvam:codemix+hints | 156 | 71.8% | 28.2% | 0.0% | 0.0% (0) | 0 | 1 |

### Words invented when nobody is speaking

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

### Speech that went missing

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

### When the hint list holds only lookalikes

| Listener | Clips | Names | Right, no hints | Right, wrong hints | Pulled to a hinted name that was not said |
| --- | --- | --- | --- | --- | --- |
| deepgram:nova-3-medical+hints | 94 | 104 | 77.9% | 70.2% | 8: Ritehist became Betahist, Fluner became Flunarin, Telsant AM became Telsartan, azoran became Atorin, Duloxee became Atarax, Proprazolam became Propranolol, Olmez became Olmesar, Wysolone became Viscodyne |
| gemini:gemini-3.5-flash+hints | 95 | 105 | 80.0% | 78.1% | 3: Fluner became Flunarin, Biselect became Bisonext, Kortuf became Cortsar |
| gemini:gemini-3.5-transcribe+hints | 95 | 105 | 70.5% | 68.6% | 10: Fluner became Flunarin, Rosuvel became Rosuvas, Duloxee became Dolonex E, Proprazolam became Propranolol, Olmez became Olmesar, Pan D became Pantin, Wysolone became Vesilife, Amoxyclav became Amoxycillin, Combiflam became Combutol, Moxikind CV became Moxiforce CV |
| sarvam:codemix+hints | 95 | 105 | 81.0% | 74.3% | 4: Leecast M became Lacoset, Proprazolam became Propranolol, Pan D became Panac D, Wysolone became Vesilife |

### Removing noise first

Tried with ffmpeg's `afftdn` on the 72 fan and traffic clips.

| Listener | Noise | Names | Numbers | "No" kept | Word errors |
|---|---|---|---|---|---|
| Gemini 3.5 Flash | fan | 97.4% to 97.4% | 100% to 98.7% | 100% to 100% | 2.0% to 2.6% |
| Gemini 3.5 Flash | traffic | 92.3% to 94.9% | 100% to 98.7% | 76.9% to 92.3% | 5.2% to 5.0% |
| Deepgram | fan | 92.3% to 92.3% | 92.0% to 90.7% | 100% to 100% | 9.3% to 9.1% |
| Deepgram | traffic | 92.3% to 92.3% | 89.3% to 89.3% | 92.3% to 92.3% | 12.8% to 14.1% |

No clear gain, so it stays off.
The change in "no" is 2 words out of 13. It is worth a proper test on real clinic noise.

### Deepgram's number formatting

With `numerals=true`, Deepgram split numbers, as in "4 57 mg" for 457 and "6 50" for 650.
On 58 clips, 33 of them picked because Deepgram had got a strength wrong, 39 of 79 strengths were right with it and 47 of 79 without.
It is now off, so Deepgram writes "six fifty" and our own code reads it.
The full-clip tables above were run with it on, apart from a few retried clips. The app-path tables were run with it off.

## Limits of this test

- Most of our own clips use computer voices. Those from Google's voice maker may favour Gemini, and those from Sarvam's may favour Sarvam. The Eka and FLEURS clips are people.
- No real clinic was recorded. Some noises are real recordings, mixed in afterwards.
- The Hindi conversations hold only 56 medicine names, so a gap of 3 or 4 points there means nothing. The Tamil orders hold 44.
- We wrote the list of common brands, and also the orders that use many of them. The gain on people's clips is the fairer guide.
- The datasets have typing errors, and nobody with medical training has checked our scoring.
- No real phone was used, and a real phone call was never tested, only the code path for one.
- Delays were measured from a home connection. The hosted site will differ.

## Privacy

- Deepgram is told on every request not to train on the sound (`mip_opt_out`) and to hide the hints in its usage log (`redact_usage`).
- Sarvam trains on what it is sent unless the account opts out. There is no setting per request. **Someone has to switch it off in the Sarvam account settings.**
- The server logs which listener failed and why, never the sound or the words.

## What it cost

At list prices, about 370 Sarvam credits, $6 to $11 at Deepgram and about $7 at Gemini for both rounds.
The Deepgram key can't read its own bill, so the range covers whether opting out of training costs extra.
The site lets one visitor send 30 minutes of sound a day and everyone together 120, which is about 60 Sarvam credits a day at most for each running copy of the server.

## Run it again

```bash
# 1. Download the Eka parquet files into bench/speech/.cache/eka/en and /hi, and FLEURS ta_in dev into .cache/fleurs, then
uv run --no-project --with pyarrow python -I bench/speech/prepare.py
GTOK=<token> GPROJECT=<project> python3 -I bench/speech/make-own.py
uv run --no-project --with numpy python -I bench/speech/make-more.py
# 2. With the keys in the environment
alias bench="node --import ./bench/speech/hook.mjs"
bench bench/speech/run.ts live@talk live@own live@slow live@tamil     # today's pair, as the site runs it
bench bench/speech/run.ts deepgram:nova-3/ta@tamil sarvam:codemix+hints@common~common
bench bench/speech/report.ts of tamil live-1@path live-2@path         # or clips, noise, path, pairs, empty, trap, drops, misses
bench bench/speech/browser/check.ts                                   # or real, slow, noise, faults, safari, cuts
```
