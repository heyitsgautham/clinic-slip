# Clinic Slip

An Indian doctor sees a patient for a few minutes and writes the prescription by hand while talking.
Clinic Slip listens and writes it instead, then asks about anything it isn't sure of.

[Open the live demo](https://clinic-slip.vercel.app). It needs no login. Use invented patients only.

![The first page, with a sample slip](docs/home.png)

## One visit

This is from the first sample. The doctor changes their mind once, and the two speech services disagree once.

| The doctor says | The slip shows |
|---|---|
| Septran DS subah shaam, paanch din. | Nothing, because the next sentence takes it back |
| Achha, Septran nahi. Nitrofurantoin 100, subah shaam, khane ke baad, paanch din. | Nitrofurantoin 100 mg, morning and evening, after food, 5 days |
| Dard ho to Dolo 650, din mein teen se zyada nahi. | Dolo 650 mg, if there is pain, up to 3 times a day |
| Omez 20, subah khali pet, paanch din. | **Omez or Olmez?** One service heard each, and they are different medicines |

![The visit page, with one question open](docs/page.png)

The doctor taps the right name and prints.
The chemist gets one half in English, and the patient gets the other in Hindi, Tamil or English.

![The printed slip](docs/paper.png)

## The rule behind it

A language model reads the visit, but it never writes on the slip.

```
speech, text or photo
  -> two speech services write down the words
  -> a model proposes orders, each with a quote from those words
  -> plain code finds the quote, reads the numbers, matches the medicine and runs the checks
  -> the slip
```

If the code can't find a quote, the order doesn't appear.
If nobody said the strength or the number of days, that space stays blank.

Five problems stop a print:

1. A medicine the patient said they are allergic to, under any brand name.
2. One brand name sold as two different medicines.
3. A strength or dose that can't be right.
4. A weekly medicine ordered every day.
5. A child's dose with no weight or syrup strength.

Everything else is a question the doctor can skip.
It never suggests a diagnosis or a medicine.

## How often it is wrong

An AI agent that had not seen the code wrote 110 typed visits and marked the results.
These are mistakes the page gave no sign of.

| Visits | Could matter | Serious |
|---|---|---|
| 60 ordinary | 2 | 0 |
| 50 made hard on purpose | 7 | 2 |

Two people in one visit is the weakest part.
Tamil speech is experimental.
No doctor has checked the dose limits or the patient wording yet, so never use a slip from this demo.

The [test page](https://clinic-slip.vercel.app/tested) lists every case, failures first.

## Run it

You need Node 22 or newer and pnpm.

```
pnpm install
pnpm dev
```

The samples and lines added by hand work without any key.
For speech, typed visits and photos, copy `.env.example` to `.env.local` and add your own keys.

```
pnpm test
pnpm typecheck
pnpm lint
pnpm build && pnpm exec playwright test -c src/ui/e2e
```

The browser tests need Chrome.

## What is not in this repo

The live site uses a list of about 79,000 Indian brands for visitors in India.
Its licence allows sharing within India, so the file stays out of this public repo.
A clone uses the smaller list in `data/medicines/common.json`, and the tests that need the full list are skipped.
[data/ATTRIBUTION.md](data/ATTRIBUTION.md) names every source.

## Where things are

| Folder | What is in it |
|---|---|
| `src/domain/` | Medicine rules, doses, dates and patient wording, with no network or model |
| `src/server/listen/` | The speech services, and the check of one against the other |
| `src/server/extract/`, `src/server/llm/` | The reader and its proposed orders |
| `src/client/` | Recording and saved visits, which stay in the browser |
| `src/ui/`, `src/app/` | Screens and routes |
| `evals/`, `bench/speech/` | Graded visits and the speech comparison, with results |
| `data/` | Medicine lists and dose limits, with [their sources](data/ATTRIBUTION.md) |

[ASSUMPTIONS.md](ASSUMPTIONS.md) holds what I assumed about doctors, with sources.
[SPEC.md](SPEC.md) holds the rules the code was built to.
