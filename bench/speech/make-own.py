"""Speak the invented orders in own.json, then mix in clinic noise. Also makes the clips that hold no speech.

  GTOK=$(gcloud auth print-access-token --account <service account>) GPROJECT=<project> python3 -I bench/speech/make-own.py

Voices: Gemini TTS (four voices, rotating) and the two Indian macOS voices for every fifth clip.
Noise is made with ffmpeg and numbers below, not recorded in a clinic. That is a real limit of this test.
"""

import base64
import json
import os
import subprocess
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, ".cache", "wav")
MODEL = "gemini-3.8-flash-tts"
VOICES = ["Charon", "Kore", "Orus", "Aoede"]
# This model reads any style note aloud, so it gets only the words, and ffmpeg sets the pace.
PACE = [1.0, 1.15, 1.3]

FAN = "anoisesrc=color=brown:amplitude=0.6:seed={s}:d={d}[a];sine=f=100:d={d},volume=0.05[b];[a][b]amix=2:normalize=0,tremolo=f=7:d=0.25"
TRAFFIC = (
    "anoisesrc=color=pink:amplitude=0.4:seed={s}:d={d},tremolo=f=0.35:d=0.7[a];"
    "sine=f=420:d={d},volume='0.35*lt(mod(t,3.1),0.35)':eval=frame[b];"
    "sine=f=530:d={d},volume='0.35*lt(mod(t+1.2,4.3),0.5)':eval=frame[c];[a][b][c]amix=3:normalize=0"
)
MUSIC = (
    "aevalsrc='0.25*sin(2*PI*t*(220+{k}*lt(mod(t,2),1)))*exp(-3*mod(t,0.5))+0.2*sin(2*PI*t*(330+{k}*gte(mod(t,4),2)))"
    "*exp(-2*mod(t,1))+0.15*sin(2*PI*t*110)+0.1*(random(0)-0.5)*exp(-30*mod(t,0.5))':d={d}:s=16000"
)


def ff(*args):
    subprocess.run(["ffmpeg", "-v", "error", "-y", *args], check=True)


PCM = ["-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", "-bitexact"]


def seconds(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path], capture_output=True, text=True)
    return float(out.stdout)


def gemini(text, voice, pace, path):
    body = {
        "contents": [{"role": "user", "parts": [{"text": text}]}],
        "generationConfig": {
            "responseModalities": ["AUDIO"],
            "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": voice}}},
        },
    }
    url = f"https://aiplatform.googleapis.com/v1/projects/{os.environ['GPROJECT']}/locations/global/publishers/google/models/{MODEL}:generateContent"
    req = urllib.request.Request(url, json.dumps(body).encode(), {"Authorization": "Bearer " + os.environ["GTOK"], "Content-Type": "application/json"})
    for attempt in range(3):
        try:
            reply = json.load(urllib.request.urlopen(req, timeout=90))
            data = reply["candidates"][0]["content"]["parts"][0]["inlineData"]
            break
        except Exception as e:  # noqa: BLE001
            print("tts retry", type(e).__name__, getattr(e, "code", ""))
            if attempt == 2:
                raise
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", "pipe:0", "-af", f"atempo={pace}", *PCM, path], input=base64.b64decode(data["data"]), check=True)


def mac(text, voice, path):
    subprocess.run(["say", "-v", voice, "-r", "185", "-o", path + ".aiff", text], check=True)
    ff("-i", path + ".aiff", *PCM, path)
    subprocess.run([os.path.expanduser("~/.local/bin/trash-rm"), path + ".aiff"], check=True, stdout=subprocess.DEVNULL)


def level(path):
    err = subprocess.run(["ffmpeg", "-i", path, "-af", "volumedetect", "-f", "null", "-"], capture_output=True, text=True).stderr
    return float(err.split("mean_volume:")[1].split("dB")[0])


def noise(kind, d, seed, path):
    graph = {"fan": FAN, "traffic": TRAFFIC}[kind].format(s=seed, d=d)
    ff("-f", "lavfi", "-i", graph, *PCM, path)


def mix(speech, other, gap, path):
    """Put `other` under `speech`, `gap` dB quieter on average."""
    gain = level(speech) - level(other) - gap
    ff("-i", speech, "-stream_loop", "-1", "-i", other, "-filter_complex",
       f"[1]volume={gain}dB[n];[0][n]amix=2:duration=first:normalize=0,alimiter=limit=0.95", *PCM, path)


def main():
    orders = json.load(open(os.path.join(HERE, "own.json")))
    clips = []
    for i, o in enumerate(orders):
        clean = os.path.join(OUT, o["id"] + "-clean.wav")
        if i % 5 == 4:
            voice = "Rishi" if o["text"].isascii() else "Lekha"
            if not os.path.exists(clean):
                mac(o["text"], voice, clean)
        else:
            voice = VOICES[i % 4]
            if not os.path.exists(clean):
                gemini(o["text"], voice, PACE[i % 3], clean)
        for kind, gap in (("fan", 8), ("traffic", 5), ("talk", 8)):
            path = os.path.join(OUT, f"{o['id']}-{kind}.wav")
            if os.path.exists(path):
                continue
            if kind == "talk":
                # Somebody else's order, from a clip two along, quieter, over the whole of this one.
                other = os.path.join(OUT, orders[(i - 2) % len(orders)]["id"] + "-clean.wav")
                if not os.path.exists(other):
                    continue
            else:
                other = os.path.join(OUT, f"_{kind}.wav")
                noise(kind, 30, 11, other)
            mix(clean, other, gap, path)
        clips.append((o, clean, voice))
    # The first two "talk" clips needed voices made later in the loop.
    for i in (0, 1):
        path = os.path.join(OUT, orders[i]["id"] + "-talk.wav")
        if not os.path.exists(path):
            mix(clips[i][1], os.path.join(OUT, orders[i - 2]["id"] + "-clean.wav"), 8, path)

    manifest = []
    for o, clean, voice in clips:
        for kind in ("clean", "fan", "traffic", "talk"):
            path = os.path.join(OUT, f"{o['id']}-{kind}.wav")
            manifest.append({"id": f"{o['id']}-{kind}", "group": "own", "style": kind, "voice": voice, "seconds": round(seconds(path), 2), "text": o["text"], "medicines": o["medicines"]})

    empty = {
        "silence-1": ("anullsrc=r=16000:cl=mono", 8), "silence-2": ("anoisesrc=color=pink:amplitude=0.002:d=10", 10),
        "silence-3": ("anoisesrc=color=brown:amplitude=0.01:seed=4:d=11", 11), "silence-4": ("anoisesrc=color=white:amplitude=0.001:seed=5:d=6", 6),
    }
    for n in range(1, 13):
        d = [8, 11, 5, 3][n % 4]
        quiet = f",volume={[1, 0.3, 0.1][n % 3]}"
        empty[f"fan-{n}"] = (FAN.format(s=n, d=d) + quiet, d)
        empty[f"traffic-{n}"] = (TRAFFIC.format(s=n, d=d) + quiet, d)
        empty[f"music-{n}"] = (MUSIC.format(k=[110, 66, -40, 25, 147, -73][n % 6], d=d) + quiet, d)
    for name, (graph, d) in empty.items():
        path = os.path.join(OUT, f"empty-{name}.wav")
        ff("-f", "lavfi", "-t", str(d), "-i", graph, *PCM, path)
        manifest.append({"id": f"empty-{name}", "group": "empty", "style": name.split("-")[0], "seconds": d, "text": "", "medicines": []})

    with open(os.path.join(HERE, ".cache", "own.json"), "w") as f:
        json.dump({"clips": manifest}, f, ensure_ascii=False, indent=1)
    print(len(manifest), "clips,", round(sum(c["seconds"] for c in manifest) / 60, 1), "min")


main()
