// Speaks the sample visits with computer voices and saves one small file per line.
// Run by hand when script.ts changes: GOOGLE_APPLICATION_CREDENTIALS=... GCP_PROJECT=... node src/samples/make-audio.ts [id...]

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { GoogleAuth } from "google-auth-library";
// @ts-expect-error -- node runs this file as it stands, so the import needs its ending
import { FIRST_VISIT, REPEAT_VISIT, TAMIL_VISIT, type SpokenLine, type Voice } from "./script.ts";

const OUT = join(import.meta.dirname, "../../public/samples");
const LENGTHS = join(import.meta.dirname, "audio-lengths.json");
const MODEL = "gemini-2.5-flash-tts";

const SOUND: Record<Voice, string> = {
  doctor: "Charon",
  patient: "Leda",
  relative: "Orus",
  desk: "Puck",
};
const MANNER: Record<Voice, string> = {
  doctor: "a busy Indian general physician, brisk and matter of fact",
  patient: "an unwell Indian patient, a little tired",
  relative: "the patient's husband, helpful, talking quickly",
  desk: "a clinic receptionist calling from the door",
};

const auth = new GoogleAuth({ scopes: "https://www.googleapis.com/auth/cloud-platform" });
const project = process.env.GCP_PROJECT;
if (!project) throw new Error("Set GCP_PROJECT");

async function speak(line: SpokenLine): Promise<Buffer> {
  const token = await auth.getAccessToken();
  const voices = [...new Set(line.parts.map((p) => p.voice))];
  const names = Object.fromEntries(voices.map((v, i) => [v, `Speaker${i + 1}`]));
  const one = voices.length === 1;
  const manner = voices.map((v) => (one ? MANNER[v] : `${names[v]} is ${MANNER[v]}`)).join(". ");
  const text = one
    ? `Say this as ${manner}, in natural mixed Indian speech: ${line.parts.map((p) => p.say ?? p.text).join(" ")}`
    : `Read this clinic talk in natural mixed Indian speech. ${manner}.\n${line.parts.map((p) => `${names[p.voice]}: ${p.say ?? p.text}`).join("\n")}`;
  const voiceConfig = (v: Voice) => ({ prebuiltVoiceConfig: { voiceName: SOUND[v] } });
  const reply = await fetch(
    `https://us-central1-aiplatform.googleapis.com/v1/projects/${project}/locations/us-central1/publishers/google/models/${MODEL}:generateContent`,
    {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text }] }],
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: one
            ? { voiceConfig: voiceConfig(voices[0]) }
            : {
                multiSpeakerVoiceConfig: {
                  speakerVoiceConfigs: voices.map((v) => ({ speaker: names[v], voiceConfig: voiceConfig(v) })),
                },
              },
        },
      }),
    },
  );
  if (!reply.ok) throw new Error(`${line.id}: ${reply.status} ${(await reply.text()).slice(0, 300)}`);
  const body = await reply.json();
  const data = body.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (typeof data !== "string") throw new Error(`${line.id}: no sound came back`);
  return Buffer.from(data, "base64");
}

mkdirSync(OUT, { recursive: true });
const scratch = mkdtempSync(join(tmpdir(), "parcha-"));
const lengths: Record<string, number> = existsSync(LENGTHS) ? JSON.parse(readFileSync(LENGTHS, "utf8")) : {};
const wanted = process.argv.slice(2);

for (const line of [...FIRST_VISIT, ...REPEAT_VISIT, ...TAMIL_VISIT]) {
  const file = join(OUT, `${line.id}.mp3`);
  if (wanted.length ? !wanted.includes(line.id) : existsSync(file)) continue;
  const pcm = join(scratch, `${line.id}.pcm`);
  writeFileSync(pcm, await speak(line));
  // 24 kHz mono in, silence trimmed from both ends, small mono file out.
  const trim = "silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.2";
  execFileSync("ffmpeg", [
    ...["-y", "-loglevel", "error", "-f", "s16le", "-ar", "24000", "-ac", "1", "-i", pcm],
    ...["-af", `${trim},areverse,${trim},areverse,loudnorm=I=-18`],
    ...["-ar", "24000", "-ac", "1", "-b:a", "40k", file],
  ]);
  const seconds = execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]);
  lengths[line.id] = Math.round(Number(seconds.toString()) * 1000);
  writeFileSync(LENGTHS, JSON.stringify(lengths, null, 2) + "\n");
  console.log(line.id, lengths[line.id]);
}
