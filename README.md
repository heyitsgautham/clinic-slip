# Clinic Slip

A prescription that writes itself while the doctor talks.

**Live demo:** https://clinic-slip.vercel.app. It needs no login. Please use invented patients only.

![A sample visit on the page](docs/page.png)

A doctor speaks, types, uploads a recording or takes a photo.
The page fills in as a prescription, with one half for the chemist in English and one half for the patient in Hindi, Tamil or English.

![The printed sheet](docs/paper.png)

## What it does

- **Shows the words behind every line.** Tap a line to see what was said and change it.
- **Leaves gaps blank.** A strength, a time or a number of days that nobody said stays empty.
- **Asks when it is unsure.** Two speech services listen, and the page asks when they disagree.
- **Stops a print for five problems only.** They are a stated allergy, a name sold as two different medicines, a strength or dose that can't be right, a weekly medicine ordered daily, and a child's dose with no weight or syrup strength.
- **Writes repeat visits.** "Same medicines, Telma 80, one month" fills the whole slip and marks the change.

It suggests no diagnosis and no medicine.

## How it works

```
speech, text or photo -> words -> a language model proposes orders, with quotes -> plain code checks every quote, number and rule -> page and paper
```

The model never writes to the page.
Code finds each quote in the stored words, reads the numbers itself, matches the medicine, and decides what to ask.
There is no database. Visits stay in the visitor's own browser.

| Folder | What is in it |
|---|---|
| `src/domain/` | The medicine rules, dose patterns, dates and patient wording. No network and no model |
| `src/server/listen/` | The speech services, and the check of one against the other |
| `src/server/extract/`, `src/server/llm/` | The reader, and the turning of its answer into proposed orders |
| `src/client/` | Recording, saved visits and tabs |
| `src/ui/`, `src/app/` | The screens and routes |
| `evals/`, `bench/speech/` | Graded test visits, the speech comparison and their results |
| `data/` | Medicine lists and dose limits, with their sources |

[SPEC.md](SPEC.md) holds the rules the code was built to.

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

## Known limits

- This is a demo. It can be wrong without warning, so never use a slip from it.
- No doctor has checked the dose limits or the patient wording yet.
- Two people in one visit is the weakest part.
- Tamil speech is experimental.
- It checks a short list of dangerous pairs, not every interaction.

The [test page](https://clinic-slip.vercel.app/tested) shows every case that ran, with the failures first.
