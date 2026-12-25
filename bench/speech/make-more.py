"""Speak the Tamil orders and the slow orders, and pick real Tamil speech from the public FLEURS set.

  uv run --no-project --with numpy python -I bench/speech/make-more.py     (needs SARVAM_API_KEY for the second Tamil voice)

Tamil voices: the macOS voice Vani at three pitches, and two voices from Sarvam's own voice maker. Sarvam hearing its own
voices is an advantage to Sarvam, so RESULTS.md reports the two apart.
Slow orders: each piece is spoken on its own, with 1.2 to 4 seconds of quiet between, over a quiet room.
FLEURS: put data/ta_in/dev.tsv and audio/dev.tar.gz from huggingface.co/datasets/google/fleurs into .cache/fleurs.
"""

import base64
import csv
import io
import json
import os
import random
import subprocess
import tarfile
import tempfile
import urllib.request
import wave

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, ".cache")
OUT = os.path.join(CACHE, "wav")
RATE = 16000


def read(path):
    with wave.open(path) as w:
        return np.frombuffer(w.readframes(w.getnframes()), "<i2").astype(float) / 32768


def write(path, sound):
    with wave.open(path, "w") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes((np.clip(sound, -1, 1) * 32767).astype("<i2").tobytes())


def convert(source, path, effects="anull"):
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", source, "-af", effects, "-ac", "1", "-ar", str(RATE), "-c:a", "pcm_s16le", "-bitexact", path], check=True)


def mac(text, voice, path, pitch=1.0):
    with tempfile.TemporaryDirectory() as d:
        subprocess.run(["say", "-v", voice, "-o", d + "/a.aiff", text], check=True)
        convert(d + "/a.aiff", path, f"aresample=48000,asetrate={int(48000 * pitch)},aresample=48000,atempo={1 / pitch:.4f}")


def bulbul(text, speaker, path):
    body = {"text": text, "language_code": "ta-IN", "speaker": speaker, "model": "bulbul:v3", "speech_sample_rate": 16000, "pace": 1.1}
    request = urllib.request.Request("https://api.sarvam.ai/text-to-speech", json.dumps(body).encode(), {"api-subscription-key": os.environ["SARVAM_API_KEY"], "Content-Type": "application/json"})
    data = json.load(urllib.request.urlopen(request, timeout=60))["audios"][0]
    with tempfile.TemporaryDirectory() as d:
        with open(d + "/a.wav", "wb") as f:
            f.write(base64.b64decode(data))
        convert(d + "/a.wav", path)


def trimmed(sound):
    loud = np.where(np.abs(sound) > 0.004)[0]
    sound = sound[max(0, loud[0] - 300) : loud[-1] + 600]
    return sound / (np.sqrt(np.mean(sound**2)) + 1e-9) * 0.08


def clip(name, group, style, text, medicines, path, **more):
    return {"id": name, "group": group, "style": style, "seconds": round(len(read(path)) / RATE, 2), "text": text, "medicines": medicines, **more}


def main():
    clips = []
    for i, o in enumerate(json.load(open(os.path.join(HERE, "tamil.json")))):
        path = os.path.join(OUT, o["id"] + "-mac.wav")
        if not os.path.exists(path):
            mac(o["text"], "Vani", path, [1.0, 0.8, 1.18][i % 3])
        clips.append(clip(o["id"] + "-mac", "tamil", "mac", o["text"], o["medicines"], path))
        path = os.path.join(OUT, o["id"] + "-sarvam.wav")
        if not os.path.exists(path):
            bulbul(o["text"], ["priya", "rahul"][i % 2], path)
        clips.append(clip(o["id"] + "-sarvam", "tamil", "sarvam", o["text"], o["medicines"], path))

    rng = np.random.default_rng(3)
    for i, o in enumerate(json.load(open(os.path.join(HERE, "slow.json")))):
        pieces = []
        for j, words in enumerate(o["say"]):
            path = os.path.join(OUT, f"_slow{i:02}-{j}.wav")
            if not os.path.exists(path):
                mac(words, o["voice"], path)
            pieces.append(trimmed(read(path)))
        gaps = [int(RATE * g) for g in rng.uniform(1.2, 4.0, len(pieces) - 1)] + [int(RATE * 6)]
        sound = np.concatenate([np.zeros(RATE // 2)] + [x for p, g in zip(pieces, gaps) for x in (p, np.zeros(g))])
        path = os.path.join(OUT, f"slow{i:02}.wav")
        write(path, sound + rng.standard_normal(len(sound)) * 0.0008)
        clips.append(clip(f"slow{i:02}", "slow", "hindi" if o["voice"] == "Lekha" else "english", o["text"], o["medicines"], path))

    rows = list(csv.reader(open(os.path.join(CACHE, "fleurs", "dev.tsv")), delimiter="\t"))
    random.Random(4).shuffle(rows)
    seen = set()
    want = {}
    for r in rows:
        if r[0] not in seen and len(want) < 40:
            seen.add(r[0])
            want[r[1]] = r[2]
    with tarfile.open(os.path.join(CACHE, "fleurs", "dev.tar.gz")) as tar:
        for member in tar:
            name = os.path.basename(member.name)
            if name in want:
                path = os.path.join(OUT, "taread-" + name)
                with tempfile.NamedTemporaryFile(suffix=".wav") as f:
                    f.write(tar.extractfile(member).read())
                    f.flush()
                    convert(f.name, path)
                clips.append(clip("taread-" + name[:-4], "tamilread", "people", want[name], [], path))
    json.dump({"clips": clips}, open(os.path.join(CACHE, "more.json"), "w"), ensure_ascii=False, indent=1)
    for g in ("tamil", "slow", "tamilread"):
        c = [x for x in clips if x["group"] == g]
        print(g, len(c), "clips", round(sum(x["seconds"] for x in c) / 60, 1), "min")


main()
