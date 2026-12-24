"""Print compact rows whose name starts with a term. Usage: python -I show.py national.json a,b,c"""
import json, re, sys
d = json.load(open(sys.argv[1])); I = d["ingredients"]; key = lambda s: re.sub(r"[^a-z0-9]", "", s.lower())
R = [r.split("\t") for r in d["rows"].split("\n")]
for q in sys.argv[2].split(","):
    out = [f"{n} {{{'+'.join(I[int(x)] for x in i.split(','))[:48]}}} {f} {s[:40]} [{d['makers'][int(m)][:10]}]" for n, m, i, f, s in R if key(n).startswith(key(q))][:7]
    print(q, "=>", "; ".join(out) or "NONE")
