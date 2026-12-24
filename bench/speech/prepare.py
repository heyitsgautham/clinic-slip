"""Turn the public Eka clips into 16 kHz mono WAVs plus a manifest with the expected medicine names.

Run once, after downloading the parquet files into .cache/eka/{en,hi}/ (see RESULTS.md):
  uv run --no-project --with pyarrow --with soundfile --with numpy python -I bench/speech/prepare.py

All 320 Hindi clips are used. English is a fixed random sample of clips that name a medicine,
spread over the three recording styles and never more than 12 from one speaker per style.
"""

import collections
import glob
import io
import json
import os
import random
import re
import subprocess

import pyarrow.parquet as pq

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, ".cache")
ENGLISH = {"narration_sentence": 100, "narration_entity": 60, "conversation": 60}

# Words that the dataset labels "drugs" but that are not a medicine's name.
FORMS = set(
    """tablet tablets tab capsule capsules cap syrup injection inj cream gel lotion soap shampoo ointment drops drop spray
    suspension powder sachet strip bottle solution inhaler respules jelly kit pack mg mcg ml gm g iu units unit w v ip ww wv
    oral dry eye ear nasal topical vaginal dose doses for the and of a an in with or
    टैबलेट टैबलेट्स टैब्लेट टॅबलेट कैप्सूल कैप्सूल्स सिरप सीरप इंजेक्शन क्रीम जेल लोशन साबुन शैम्पू ऑइंटमेंट ड्रॉप ड्रॉप्स स्प्रे
    सस्पेंशन पाउडर ग्रेन्यूल्स स्ट्रिप बोतल बॉटल सॉल्यूशन सॉल्‍यूशन जेली किट ट्यूब एमजी एमएल एमसीजी ग्राम मिलीग्राम आईयू डब्ल्यू वी
    ओरल ड्राई आई नेज़ल टॉपिकल वेजाइनल की के का एवोहेलर फ्लेक्सपेन कार्ट्रिज शॉट्स सॉफ्ट जिलेटिन mL MG ML""".split()
)
NOT_NAMES = re.compile(
    r"""medicin|medicat|antibiot|\bdrug|supplement|vaccin|^steroid|statins?$|blocker|inhibitor|^anti|antacid|painkiller
    |vitamin[s]?$|hormone|contracept|diuretic|^oral|sunscreen|moistur|insulins$|analgesic|laxative|syrup$|therapy|agent|^pill
    |दवा|मेडिसिन|मेडिकेशन|एंटी|सप्लीमेंट|हार्मोन|विटामिन|मल्टी|चम्मच|गोली|टेबलस्पून|^आधा|^एक\b|^दो\b|इलायची|पाचन|लुब्रिकेंट|मीटर्ड
    |limited|alcohol|tobacco|thinner|sedative|\bpain\b|cramps|inhalers|shot$|puffs|fibroadenoma|breathe|depressant|dilators
    |multivit|ureas$|diazepines?$|anxiolytic|barbiturate$|लाइफ़स्टाइल|मेडिसिंस|पेन.रिलीफ|^रैपिड$|कॉम्बि|एनालॉग|ब्लॉकर|डायरेटिक|पिल|प्रोबायोटिक|स्टेटिन$|अमीनो|वॉटर|दूध|ऑयल|नॉर्मल|स्टूल|प्लस$""",
    re.I | re.X,
)


# Strengths said as words, as in "टेल्मा फोर्टी" for Telma 40.
TRAILING = set("by s q वन टू फ़ोर फोर फोर्टी ट्वेंटी हंड्रेड बिलियन".split())


def name_of(label: str) -> str:
    """'ग्लाइकोमेट जीपी वन एमजी टैबलेट' -> 'ग्लाइकोमेट जीपी वन'. Strengths and forms go, the name stays."""
    words = re.split(r"[\s/\-]+", re.sub(r"[%,()'’.]", " ", label))
    kept = []
    for w in words:
        w = re.sub(r"[0-9०-९.]+(एमजी|एमएल|एमसीजी|आईयू|ग्राम|mg|ml|mcg|iu|gm|g|k)?$", "", w, flags=re.I)
        if w and w.lower() not in FORMS and w not in FORMS:
            kept.append(w)
    while kept and kept[-1].lower() in TRAILING:
        kept.pop()
    return " ".join(kept)


def medicines(entities: str) -> list[str]:
    out: list[str] = []
    for text, kind, _spans in json.loads(entities or "[]"):
        if kind != "drugs" or NOT_NAMES.search(text.strip()):
            continue
        name = name_of(text)
        letters = re.sub(r"[^A-Za-z\u0900-\u097f]", "", name)
        if len(letters) >= 4 and name.lower() not in (n.lower() for n in out):
            out.append(name)
    # "Dolo" and "Dolo 650" are one medicine.
    return [n for n in out if not any(n != m and n.lower() in m.lower() for m in out)]


def rows(lang: str):
    for path in sorted(glob.glob(os.path.join(CACHE, "eka", lang, "*.parquet"))):
        yield from pq.read_table(path).to_pylist()


def save(row, clip_id: str) -> str:
    path = os.path.join(CACHE, "wav", clip_id + ".wav")
    if not os.path.exists(path):
        subprocess.run(
            ["ffmpeg", "-v", "error", "-y", "-i", "pipe:0", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", "-bitexact", path],
            input=row["audio"] if isinstance(row["audio"], bytes) else row["audio"]["bytes"],
            check=True,
        )
    return path


def entry(row, clip_id: str, group: str):
    save(row, clip_id)
    return {
        "id": clip_id,
        "group": group,
        "style": row["recording_context"],
        "seconds": round(row["duration"], 2),
        "text": row["text"],
        "medicines": medicines(row["medical_entities"]),
    }


def main():
    os.makedirs(os.path.join(CACHE, "wav"), exist_ok=True)
    manifest = [entry(r, "hi-" + r["md5_audio"][:12], "hindi") for r in rows("hi")]

    picked = collections.defaultdict(list)
    english = [r for r in rows("en") if medicines(r["medical_entities"])]
    random.Random(7).shuffle(english)
    speakers = collections.Counter()
    for r in english:
        style = r["recording_context"]
        key = (style, r["speaker"])
        if len(picked[style]) >= ENGLISH[style] or (r["speaker"] and speakers[key] >= 12):
            continue
        speakers[key] += 1
        picked[style].append(entry(r, "en-" + r["md5_audio"][:12], "english"))
    for style in ENGLISH:
        manifest += picked[style]

    names = sorted({n for r in english for n in medicines(r["medical_entities"])})
    with open(os.path.join(CACHE, "eka.json"), "w") as f:
        json.dump({"clips": manifest, "otherNames": names}, f, ensure_ascii=False, indent=1)
    for g in ("hindi", "english"):
        c = [m for m in manifest if m["group"] == g]
        print(g, len(c), "clips", round(sum(m["seconds"] for m in c) / 60, 1), "min,",
              sum(bool(m["medicines"]) for m in c), "with a medicine,", sum(len(m["medicines"]) for m in c), "names")


main()
