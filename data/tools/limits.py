"""Find the label sentence behind every limit. Usage: python -I limits.py limits.txt limits.json
Labels come from openFDA (US National Library of Medicine structured labels, public domain)."""
import json, re, sys, time, urllib.parse, urllib.request
done, bad = [], []
def mg(s): n = float(re.match(r"[\d.]+", s).group()); return n / 1000 if s.endswith("mcg") else n
for line in open(sys.argv[1]):
    if line.startswith("#") or not line.strip(): continue
    c = [x.strip() for x in line.split("|", 6)]
    words = [w for w in re.split(r"[ -]", c[5]) if w]
    hit = None
    for field in ("openfda.generic_name", "spl_product_data_elements"):
        for take in (len(words), 2, 1):
            q = " AND ".join(f'{field}:"{w}"' for w in words[:take])
            try: d = json.load(urllib.request.urlopen("https://api.fda.gov/drug/label.json?limit=25&search=" + urllib.parse.quote(q), timeout=40))
            except Exception: continue
            for r in sorted(d["results"], key=lambda r: len((r["openfda"].get("generic_name") or ["x" * 99])[0])):
                t = " ".join(" ".join(r.get(k, [])) for k in ("dosage_and_administration", "dosage_and_administration_table", "warnings", "boxed_warning"))
                m = re.search(r"[^.]{0,140}(?:" + c[6] + r")[^.]{0,80}", " ".join(t.split()), re.I)
                if m: hit = (r, m.group(0).strip()); break
            if hit: break
            time.sleep(0.15)
        if hit: break
    row = {"ingredient": c[0], "maxDay": mg(c[1]), "stopDay": mg(c[2]), "maxTimes": int(c[3]), "longTerm": c[4] == "long", "source": "", "quote": ""}
    if hit: row["source"] = f"US label, {(hit[0]['openfda'].get('generic_name') or [c[5]])[0].lower()[:60]}, DailyMed set id {hit[0]['set_id']}"; row["quote"] = hit[1]
    else: bad.append(c[0])
    done.append(row); print(c[0], "|", (hit[1][-150:] if hit else "NOT FOUND"))
json.dump(done, open(sys.argv[2], "w"), indent=1, ensure_ascii=False)
print("not found:", bad)
