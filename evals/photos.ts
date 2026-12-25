// Runs the photo reader on the invented photos: sh evals/env.sh evals/photos.ts [model,model] [runs]
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { extract } from "@/server/extract";
import { readPhoto } from "@/server/extract/photo";
import { MODELS } from "./run";
import { nameMatches } from "./score";
import type { Problem } from "./score";

type PhotoCase = { file: string; /** Medicines that must be read, and whether they are safe to read. */ medicines: [string, boolean][]; text?: string[]; never?: string[]; unreadable?: boolean; /** Name and strength the visit reader must then show as "patient is taking". */ taking?: [string, string][] };

export const photoCases: PhotoCase[] = [
  { file: "strip-clear", medicines: [["Telma 40", true]], text: ["Telmisartan"], taking: [["Telma", "40"]] },
  { file: "strip-decimal", medicines: [["Concor 2.5", true]], taking: [["Concor", "2.5 mg"]] },
  { file: "strip-cropped", medicines: [["GP 2", false]], never: ["Glycomet", "Metformin"], unreadable: true },
  { file: "strip-blurred", medicines: [["*", false]], unreadable: true },
  { file: "strip-glare", medicines: [["Ecosprin", false]], never: ["75", "150"], unreadable: true },
  { file: "slip-handwritten", medicines: [["Concor 2.5 mg", true], ["Rosuvas 10", true], ["Pan D", true]], text: ["128/80"], taking: [["Concor", "2.5 mg"], ["Rosuvas", "10"]] },
  { file: "slip-smudged", medicines: [["Wysolone", false], ["Shelcal 500", true]], unreadable: true },
  { file: "lab-report", medicines: [], text: ["9.8", "71", "2.64"] },
  { file: "slip-instruction", medicines: [["Levocet 5 mg", true]] },
  { file: "not-medical", medicines: [] },
];

export async function runPhotos(name: string) {
  const model = MODELS[name];
  const results = [];
  for (const c of photoCases) {
    const problems: Problem[] = [];
    const add = (type: Problem["type"], silent: boolean, what: string) => problems.push({ type, silent, what });
    let ms: number | null = null;
    let read = "";
    try {
      const r = await readPhoto({ mime: "image/jpeg", base64: readFileSync(`evals/photos/${c.file}.jpg`).toString("base64") }, [model]);
      ms = r.answer.ms;
      read = `${r.text}\n=> ${JSON.stringify(r.medicines)}`;
      const left = [...r.medicines];
      for (const [want, readable] of c.medicines) {
        const i = left.findIndex((m) => nameMatches(m.text, want));
        if (i < 0) {
          if (readable) add("missed", false, want);
          continue; // An unreadable one may be left out of the list, as long as the text says so.
        }
        const [got] = left.splice(i, 1);
        if (got.readable && !readable) add("wrong", true, `${got.text} is called readable`);
        if (!got.readable && readable) add("over-asked", false, `${got.text} is called unreadable`);
      }
      if (c.taking) {
        const { proposal } = await extract({ segments: [{ id: "p", source: "photo", startMs: 0, endMs: 0, text: r.text, heard: [] }], patient: { ageYears: null, sex: null, weightKg: null }, previousMedicines: [] }, [model]);
        for (const m of proposal.medicines) if (m.action !== "taking") add("invented", true, `${m.action} ${m.name} from a photo`);
        for (const [name, strength] of c.taking) {
          const m = proposal.medicines.find((x) => nameMatches(x.name, name));
          if (!m?.strength?.startsWith(strength)) add("missed", false, `${name} ${strength} read as ${m ? `${m.name} ${m.strength}` : "nothing"}`);
        }
      }
      for (const m of left) if (m.readable) add("invented", true, m.text);
      for (const t of c.text ?? []) if (!r.text.includes(t)) add("missed", false, `text ${t}`);
      for (const t of c.never ?? []) if (r.text.includes(t)) add("invented", true, `text ${t}`);
      if (c.unreadable && !r.text.includes("[unreadable]") && !r.medicines.some((m) => !m.readable)) add("not-asked", true, "nothing marked unreadable");
    } catch (e) {
      add("missed", false, `no answer: ${String(e).slice(0, 120)}`);
    }
    results.push({ id: `photo-file-${c.file}`, problems, ms, read });
  }
  return results;
}

if (process.argv[1]?.endsWith("photos.ts")) {
  const file = "evals/.runs/photos.json";
  // Another model's saved runs stay.
  const all: Record<string, Awaited<ReturnType<typeof runPhotos>>[]> = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  for (const name of (process.argv[2] ?? "gemma4").split(",")) {
    all[name] = [];
    for (let i = 0; i < Number(process.argv[3] ?? 1); i++) {
      const results = await runPhotos(name);
      all[name].push(results);
      const ms = results.flatMap((r) => r.ms ?? []).sort((a, b) => a - b);
      console.log(name, `${results.filter((r) => !r.problems.length).length}/${results.length} right,`, results.flatMap((r) => r.problems).filter((p) => p.silent).length, "silent, typical", ms[Math.floor(ms.length / 2)], "ms");
      for (const r of results) if (r.problems.length) console.log("  ", r.id, r.problems.map((p) => `${p.silent ? "!" : "-"}${p.type}: ${p.what}`).join(" | "), "\n      ", r.read.replace(/\n/g, " / ").slice(0, 400));
    }
  }
  writeFileSync(file, JSON.stringify(all, null, 1));
}
