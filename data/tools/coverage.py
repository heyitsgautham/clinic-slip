"""Which common names does the national list hold? Usage: python -I coverage.py national.json common-names.txt brands-1.txt"""
import json, re, sys
d = json.load(open(sys.argv[1])); I = d["ingredients"]
key = lambda s: re.sub(r"[^a-z0-9]", "", s.lower())
by = {}
for r in d["rows"].split("\n"):
    n, m, i, f, s = r.split("\t"); by.setdefault(key(n), []).append((n, d["makers"][int(m)], tuple(sorted(I[int(x)] for x in i.split(","))), f, s))
names = [x.strip() for x in open(sys.argv[2]).read().replace("\n", " ").split(",") if x.strip()] + [l.split("|")[0].strip() for l in open(sys.argv[3]) if l[0] != "#"]
miss = [n for n in dict.fromkeys(names) if key(n) not in by]
print("asked", len(set(names)), "missing", len(miss)); print(", ".join(miss))
print("--- same name, nothing in common")
for n in dict.fromkeys(names):
    v = by.get(key(n), []); sets = {}
    for x in v: sets.setdefault(x[2], []).append(x)
    ks = list(sets)
    if any(not set(a) & set(b) for a in ks for b in ks):
        print(n, "=>", "; ".join(f"{'+'.join(k)[:60]} [{sets[k][0][1][:14]} {sets[k][0][3]} {sets[k][0][4][:18]}]" for k in ks))
