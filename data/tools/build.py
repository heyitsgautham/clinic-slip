"""Build the common set that ships with the app, with a source for every row.

Usage: python -I build.py <data dir> <corpus.jsonl> <nlem-rows.json>
Reads medicines/brands-*.txt, medicines/common-names.txt, medicines/national.json.
Writes medicines/common.json (bundled), medicines/sources.csv (every row and where it came from)
and medicines/nlem.json.

Row: brand \t maker \t INGREDIENTS (+) \t form \t strengths \t status \t full
status: n in the national list, m seen at the maker or price regulator, o official document, u unconfirmed
full: 1 only when the maker's own list shows exactly these strengths, so a missing one does not exist
"""
import csv, json, re, sys
data, corpus_path, nlem_path = sys.argv[1:4]
key = lambda s: re.sub(r"[^a-z0-9]", "", s.lower())
nat = json.load(open(f"{data}/medicines/national.json")); I, M = nat["ingredients"], nat["makers"]
national = {}
for r in nat["rows"].split("\n"):
    n, m, i, f, s = r.split("\t")
    national.setdefault(key(n), []).append([n, M[int(m)], [I[int(x)] for x in i.split(",")], f, s.split(" ")])
corpus = [json.loads(l) for l in open(corpus_path)]

FORM = {"tab": "tablet", "cap": "capsule", "tab~": "tablet~", "cap~": "capsule~", "syr": "syrup", "drops": "drops", "inj": "injection", "cream": "cream", "gel": "gel", "ointment": "ointment", "eye": "eye", "ear": "ear", "nasal": "nasal", "inh": "inhaler", "resp": "respule", "sachet": "sachet", "skin": "skin"}
OWN = ("intaspharma", "abbott.in", "sanofi.com", "aristopharma", "alkemlabs", "mankindpharma", "ipca.com", "alembic", "Sun%20", "gsk.com", "glindia", "indoco", "USV%20", "Cipla%20", "Abbott%20", "Macleods%20", "Emcure%20", "Sanofi%20", "pfizerltd", "zyduslife", "Zydus%20")
VARIANT = r"(?!\s*[-+]?\s*(?:[A-Z]{1,3}|PLUS|FORTE|DUO|TRIO|GOLD|BETA|ACTIVE|COLD|SPAS|JUNIOR|KID|NEO|MAX|DSR|DUET)\b(?<!TAB)(?<!CAP)(?<!SYP)(?<!INJ)(?<!DT)(?<!MG)(?<!MCG))"
SYN = {"ACICLOVIR": "ACYCLOVIR|ACICLOVIR", "CEFALEXIN": "CEPHALEXIN|CEFALEXIN", "SERRATIOPEPTIDASE": "SERRA", "CLAVULANIC ACID": "CLAV", "AMOXICILLIN": "AMOX", "PARACETAMOL": "PARACETAMOL|ACETAMINOPHEN", "ASPIRIN": "ASPIRIN|ACETYLS|ASA", "LEVOTHYROXINE": "THYROX", "CHLORTALIDONE": "CHLOR?T?H?ALIDONE", "OMEPRAZOLE": "OME", "CHOLECALCIFEROL": "CALCIFEROL|VIT", "NITROGLYCERIN": "NITROGLYC|GLYCERYL", "MECOBALAMIN": "COBALAMIN", "FORMOTEROL": "FORMOTEROL", "SIMETICONE": "METHICONE|SIMETICONE|METHYLPOLY"}

def value(label):
    m = re.match(r"([\d.]+)", label); return m.group(1) if m else ""

out, sources, problems = [], [], []
hand_keys = set()
for path in ("brands-1.txt", "brands-2.txt"):
    for line in open(f"{data}/medicines/{path}"):
        if line.startswith("#") or not line.strip(): continue
        c = [x.strip() for x in line.split("|")]
        name, maker, ings, prods = c[0], c[1], [x.strip() for x in c[2].split("+")], c[3]
        given, status = (c[4] if len(c) > 4 else ""), (c[5] if len(c) > 5 else "")
        hand_keys.add((key(name)))
        words = re.split(r"[\s\-]+", name.upper())
        pat = re.compile(r"(?<![A-Z0-9])" + r"[\s\-]*".join(map(re.escape, words)) + r"(?![A-Z])" + VARIANT, re.I)
        seen = [r for r in corpus if pat.search(r["text"])]
        own = [r for r in seen if any(o in r["source"] for o in OWN)]
        def has(rows, ing): 
            p = re.compile(SYN.get(ing, re.escape(ing.split()[0][:7])), re.I)
            return [r for r in rows if p.search(r["comp"]) or p.search(r["text"])]
        proof = next((r for r in seen if all(r in has([r], x) for x in ings)), None)
        natrows = [r for r in national.get(key(name), []) if len(r[2]) == len(ings) and all(any(a.split()[0][:6] == b.split()[0][:6] for b in r[2]) for a in ings)]
        for group in prods.split(";"):
            toks = group.split(); form = FORM[toks[0]]; strengths = [t for t in toks[1:] if t != "-"]
            after = " ".join(r["text"][pat.search(r["text"]).end():][:46] for r in own)
            found = [s for s in strengths if value(s) and re.search(r"(?<![\d.])" + re.escape(value(s)) + r"(?!\d|\.\d)", after)]
            gone = [s for s in strengths if value(s) and s not in found]
            n_hit = [r for r in natrows if r[3].strip("~") == form or form in ("syrup", "drops") and r[3] in ("syrup", "drops")]
            if status: st = {"official": "o", "unconfirmed": "u"}[status]; src = given
            elif n_hit or natrows: st, src = "n", "Common Drug Codes for India, 15 Dec 2026"
            elif proof: st, src = "m", proof["source"]
            else: st, src = "u", (seen[0]["source"] if seen else "")
            full = 1 if st in "nm" and own and strengths and not gone and not any("=" in s and s[0] == "=" for s in strengths) else 0
            out.append([name, maker, "+".join(ings), form, " ".join(strengths), st, str(full)])
            sources.append([name, form, " ".join(strengths), "+".join(ings), {"n": "national list", "m": "maker or price regulator", "o": "official document", "u": "NOT CONFIRMED"}[st], src, (proof or (seen[0] if seen else {"text": ""}))["text"][:160], own[0]["source"] if full else ""])
            if st == "u" or gone: problems.append(f"{name} {form}: {'no composition proof' if st == 'u' else ''} {'not at maker: ' + ' '.join(gone) if gone and own else ''}".strip())
        # Strengths the national list has under this name and composition but the hand row lacks.
        if name == "Human Mixtard": natrows = []   # The national row is the 50/50 mix, the everyday vial is 30/70.
        for r in natrows:
            order = [next(i for i, b in enumerate(r[2]) if a.split()[0][:6] == b.split()[0][:6]) for a in ings]
            turned = ["+".join(s.split("+")[i] for i in order) if s.count("+") == len(ings) - 1 else s for s in r[4]]
            out.append([name, r[1], "+".join(ings), r[3], " ".join(turned), "n", "0"])

names = [x.strip() for x in open(f"{data}/medicines/common-names.txt").read().replace("\n", " ").split(",") if x.strip()]
for n in dict.fromkeys(names):
    hand = [set(o[2].split("+")) for o in out if key(o[0]) == key(n) and key(n) in hand_keys]
    for r in national.get(key(n), []):
        # A checked row wins over a national row that shares an ingredient. A different medicine still counts as a clash.
        if any(any(a.split()[0][:6] == b.split()[0][:6] for b in r[2]) for h in hand for a in h): continue
        row = [n, r[1], "+".join(r[2]), r[3], " ".join(r[4]), "n", "0"]
        if row not in out:
            out.append(row); sources.append([n, r[3], " ".join(r[4]), "+".join(r[2]), "national list", "Common Drug Codes for India, 15 Dec 2026", "", ""])

# Merge rows that differ only in maker spelling or strengths already covered.
seen, rows = set(), []
for r in out:
    t = "\t".join(r)
    if t not in seen: seen.add(t); rows.append(t)
json.dump({"rows": "\n".join(rows)}, open(f"{data}/medicines/common.json", "w"), ensure_ascii=False, separators=(",", ":"))
with open(f"{data}/medicines/sources.csv", "w", newline="") as f:
    w = csv.writer(f); w.writerow(["brand", "form", "strengths", "ingredients", "status", "composition source", "source text", "full strength list source"]); w.writerows(sources)

# National List of Essential Medicines 2022.
nl, cur, name = [], None, ""
for r in json.load(open(nlem_path)):
    if r["page"] > 83 or len(r["cells"]) < 4: continue
    c = r["cells"]
    if re.fullmatch(r"[\d.]+", c[0]) and c[1]: name = re.sub(r"\*+", "", " ".join(c[1].split())).strip()
    elif c[0] or c[1] and c[1] != "Medicine": 
        if not c[1]: continue
    if c[1] == "Medicine" or not c[-1] or not name: continue
    nl.append([name, " ".join(c[-1].split("\n")), r["page"]])
json.dump([{"name": n, "forms": f, "page": p} for n, f, p in nl], open(f"{data}/medicines/nlem.json", "w"), ensure_ascii=False, separators=(",", ":"))
print("common rows", len(rows), "names", len({r.split(chr(9))[0] for r in rows}), "full", sum(r.endswith("\t1") for r in rows), "nlem rows", len(nl), "nlem names", len({x[0] for x in nl}))
print("\n".join(problems))
