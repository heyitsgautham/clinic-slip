"""Show what the sources say about each brand. Usage: python -I find.py <corpus.jsonl> <names.txt or comma list> [width]"""
import json, os, re, sys
rows = [json.loads(l) for l in open(sys.argv[1])]
arg = sys.argv[2]
names = open(arg).read().split("\n") if os.path.exists(arg) else arg.split(",")
width = int(sys.argv[3]) if len(sys.argv) > 3 else 330
for n in [x.strip() for x in names if x.strip()]:
    pat = re.compile(r"(?<![A-Z0-9])" + re.escape(n).replace(r"\ ", r"[ -]*") + r"(?![A-Z])", re.I)
    prods, comps = {}, {}
    for r in rows:
        m = pat.search(r["text"])
        if not m: continue
        host = r["source"].split("/")[2].replace("www.", "")[:12]
        t = r["text"][m.start():]
        u = re.search(r"\d[\d./+ ]*\s*(MG|MCG|GM|G|IU|ML|%|K)?\b[^|]{0,18}", t[len(n):], re.I)
        key = re.sub(r"\s+", " ", t[: len(n) + (u.end() if u and u.start() < 24 else 14)]).upper()
        key = re.sub(r"\b(TABLETS?|TABS?)\b", "T", key); key = re.sub(r"\b(CAPSULES?|CAPS?)\b", "C", key)
        prods.setdefault(key[:44], host)
        c = r["comp"].split(" || ")[0] if " || " in r["comp"] else r["comp"]
        c = re.sub(r"\d+\.\d+\.\d+\S*|\| ?\w\d\w\d", "", c).strip(" |")
        if len(c) > 5: comps.setdefault(c[:90].upper(), host)
    p = "; ".join(sorted(prods))[:width]; c = "; ".join(f"{k} [{v}]" for k, v in list(comps.items())[:3])[:230]
    print(f"{n}: {p}\n   = {c or '-'}" if prods else f"{n}: NONE")
