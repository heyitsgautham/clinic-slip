import type { Metadata } from "next";
import { Credit } from "@/ui/Credit";
import { Ask, Cross, StopSign, Tick } from "@/ui/icons";
import { Markdown } from "@/ui/Markdown";
import { Shell } from "@/ui/Shell";
import { caseResults, firstCounts, lossResults, speechResults, sums, VERDICTS, verdictOf, type Loss, type Result, type Verdict } from "@/ui/tested";
import { ThisVisit } from "@/ui/ThisVisit";
import "@/ui/pad.css";
import "@/ui/pages.css";

export const metadata: Metadata = { title: "How we tested it" };

/** From the testers' own reports, on the inputs they chose before looking for weak spots where they said so. */
const BLIND_TESTS = [
  { who: "First, 172 hard inputs", any: "52 of 172", harm: "not counted apart", serious: "not counted apart", verdict: "No" },
  { who: "Second, a broad 94", any: "17 of 94", harm: "not counted apart", serious: "2 of 94", verdict: "No" },
  {
    who: "Third, 90 written before seeing any result",
    any: "28 of 90, 19 of them minor",
    harm: "9 of 90, the serious one included",
    serious: "1 of 90",
    verdict: "Yes for invented visits, no for real patients",
  },
  {
    who: "Fourth, 60 ordinary visits",
    any: "11 of 60, 9 of them minor",
    harm: "2 of 60",
    serious: "0 of 60",
    verdict: "Yes for invented visits, no for real patients",
  },
  {
    who: "Fourth, 50 made hard on purpose: two people in one visit, changed doses, limits and meals",
    any: "15 of 50, 8 of them minor",
    harm: "7 of 50, the serious ones included",
    serious: "2 of 50",
    verdict: "Weakest with two people in one visit, where 5 of 16 could cause harm",
  },
];

const seconds = (ms: number | null) => (ms === null ? null : `${(ms / 1000).toFixed(1)} s`);

function Fact({ name, value }: { name: string; value: string | null }) {
  return (
    <div>
      <dt>{name}</dt>
      <dd>{value ?? <span className="not-measured">not measured</span>}</dd>
    </div>
  );
}

export default function Page() {
  const list = caseResults();
  const speech = speechResults();
  const losses = lossResults();
  const first = firstCounts();
  const s = list && sums(list);
  return (
    <Shell here="tested" title="How we tested it" intro="Every case we ran, with the failures first. Where there is no real number yet, it says so.">
      <section aria-labelledby="summary">
        <h2 id="summary">Reading the words</h2>
        <p>
          Each case is a short visit made to be awkward. A <b>silent</b> mistake is the worst kind, because the page would show something
          wrong in black, or drop it without a mark. The target for those is zero.
        </p>
        {first && (
          <>
            <p>
              Two AI agents that had not seen the code typed {first.outside.inputs} hard visits of their own into our first version, one as a
              doctor and one as a first-time visitor, and{" "}
              <b>{first.outside.silent} of them had a silent mistake</b>. That is about 1 in 4, far more than our own cases had shown. We then
              rebuilt much of it. These are the counts after that, taken before anyone read a failure.
            </p>
            <dl className="facts-row">
              <Fact name="New cases we had not looked at, right" value={`${first.heldBack.right} of ${first.heldBack.cases}`} />
              <Fact name="With a silent mistake" value={`${first.heldBack.silent} of ${first.heldBack.cases}`} />
              <Fact name="The sentences they reported, right" value={`${first.testers.right} of ${first.testers.cases}`} />
              <Fact name="With a silent mistake" value={`${first.testers.silent} of ${first.testers.cases}`} />
            </dl>
            <h3>Each new version met a new tester</h3>
            <p>
              Every tester was a fresh AI agent playing a doctor. None had seen the code or the notes of the one before, and we fixed what each
              one found. Counts differ partly because each tester was strict about different things.
            </p>
            <div className="wide-table" tabIndex={0} role="region" aria-label="What each tester found">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Tester</th>
                    <th scope="col">Any silent mistake</th>
                    <th scope="col">Could cause harm</th>
                    <th scope="col">Serious</th>
                    <th scope="col">Verdict</th>
                  </tr>
                </thead>
                <tbody>
                  {BLIND_TESTS.map((b) => (
                    <tr key={b.who}>
                      <th scope="row">{b.who}</th>
                      <td>{b.any}</td>
                      <td>{b.harm}</td>
                      <td>{b.serious}</td>
                      <td>{b.verdict}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <h3>After fixing what those runs showed</h3>
            <p>
              We read every failure and fixed what we could, so the numbers below look better than a new visit will. They are here so you can
              open each case, not as a test.
            </p>
          </>
        )}
        <dl className="facts-row">
          <Fact name="Completely right" value={s && `${s.right} of ${s.total}`} />
          <Fact name="With a silent mistake" value={s && `${s.silent} of ${s.total}`} />
          <Fact name="With a mistake you would see" value={s && `${s.seen} of ${s.total}`} />
          <Fact name="No answer at all" value={s && `${s.noAnswer} of ${s.total}`} />
          <Fact name="Typical time to read a visit" value={s && seconds(s.typicalMs)} />
          <Fact name="Slowest 1 in 20" value={s && seconds(s.slowMs)} />
        </dl>
        <p className="quiet">
          No doctor and no patient has tested this yet. Someone with medical training should check the expected answers before any number here is
          trusted.
        </p>
      </section>

      <section aria-labelledby="yours">
        <h2 id="yours">Your visit, just now</h2>
        <ThisVisit />
      </section>

      {losses && (
        <section aria-labelledby="losses">
          <h2 id="losses">When the reader misses something</h2>
          <p>
            We took {losses.replies.toLocaleString("en-IN")} good readings, broke one part of each at a time, and counted how often the page
            gave no sign. These are the losses that could hurt someone, worst first.
          </p>
          <Losses kinds={losses.kinds} />
        </section>
      )}

      <section aria-labelledby="cases">
        <h2 id="cases">Every case</h2>
        {list ? <Cases list={list} /> : <p className="not-measured">Not measured yet.</p>}
      </section>

      <section aria-labelledby="speech">
        <h2 id="speech">Hearing the words</h2>
        {speech ? (
          <>
            <Markdown source={speech.first} />
            {speech.rest && (
              <details className="all-tables">
                <summary className="btn">Every table, and how the test was done</summary>
                <Markdown source={speech.rest} />
              </details>
            )}
          </>
        ) : (
          <p className="not-measured">Not measured yet.</p>
        )}
      </section>

      <Credit />
    </Shell>
  );
}

const title = (r: Result) => r.title ?? r.id.replaceAll("-", " ").replace(/^./, (c) => c.toUpperCase());

function Losses({ kinds }: { kinds: Loss[] }) {
  return (
    <div className="wide-table" tabIndex={0} role="region" aria-label="Losses the page did not notice">
      <table>
        <thead>
          <tr>
            <th scope="col">What we broke</th>
            <th scope="col">Times</th>
            <th scope="col">No sign</th>
          </tr>
        </thead>
        <tbody>
          {kinds.map((k) => (
            <tr key={k.kind}>
              <th scope="row">{k.kind.replace(/^./, (c) => c.toUpperCase())}</th>
              <td>{k.tried.toLocaleString("en-IN")}</td>
              <td>
                {k.silent.toLocaleString("en-IN")} ({((100 * k.silent) / k.tried).toFixed(1)}%)
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Cases({ list }: { list: Result[] }) {
  const sorted = [...list].sort((a, b) => VERDICTS.indexOf(verdictOf(a)) - VERDICTS.indexOf(verdictOf(b)));
  return (
    <>
      <p>
        <b>Silent</b> means shown as certain when it was wrong, or lost without a word. <b>Seen</b> means the page asked, or showed a gap,
        where it should have been sure. Open a case to see what went wrong.
      </p>
      <ul className="case-list">
        {sorted.map((r) => (
          <li key={r.id}>
            <details>
              <summary>
                <VerdictMark verdict={verdictOf(r)} />
                <span>{title(r)}</span>
                <span>{seconds(r.ms)}</span>
              </summary>
              <div className="case-body">
                {r.input && <p>“{r.input}”</p>}
                {r.error ? (
                  <p>It gave no answer. {r.error}</p>
                ) : r.problems.length > 0 ? (
                  <ul>
                    {r.problems.map((p, i) => (
                      <li key={i}>
                        <b>
                          {p.silent ? "Silent" : "Seen"}, {p.type.replace("-", " ")}.
                        </b>{" "}
                        {p.what.replace(/\.\*/g, " … ")}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>Everything expected was there, and nothing else.</p>
                )}
              </div>
            </details>
          </li>
        ))}
      </ul>
    </>
  );
}

const MARKS: Record<Verdict, { word: string; tone: string; Icon: typeof Tick }> = {
  silent: { word: "Silent", tone: "fail", Icon: StopSign },
  "no-answer": { word: "No answer", tone: "fail", Icon: Cross },
  seen: { word: "Seen", tone: "asked", Icon: Ask },
  right: { word: "Right", tone: "pass", Icon: Tick },
};

function VerdictMark({ verdict }: { verdict: Verdict }) {
  const { word, tone, Icon } = MARKS[verdict];
  return (
    <span className={`verdict verdict-${tone}`}>
      <Icon size={18} /> {word}
    </span>
  );
}
