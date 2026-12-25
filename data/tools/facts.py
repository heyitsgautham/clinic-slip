"""Find the label sentence behind each non-dose rule. Usage: python -I facts.py facts.txt facts.json"""
import json, re, sys, time, urllib.parse, urllib.request
done, bad = [], []
KEEP = ("boxed_warning", "contraindications", "warnings", "warnings_and_cautions", "use_in_specific_populations", "pregnancy", "dosage_and_administration", "indications_and_usage", "precautions", "drug_interactions")
for line in open(sys.argv[1]):
    if line.startswith("#") or not line.strip(): continue
    kind, name, label, words = [x.strip() for x in line.split("|", 3)]
    hit = None
    toks = label.split()
    for take in (len(toks), 1):
        q = " AND ".join(f'openfda.generic_name:"{w}"' for w in toks[:take])
        try: d = json.load(urllib.request.urlopen("https://api.fda.gov/drug/label.json?limit=20&search=" + urllib.parse.quote(q), timeout=40))
        except Exception: continue
        order = KEEP if kind != "child" else ("dosage_and_administration", "dosage_and_administration_table", "indications_and_usage")
        for k in order:
            for r in d["results"]:
                m = re.search(r"[^.]{0,160}(?:" + words + r")[^.]{0,120}", " ".join(" ".join(r.get(k, [])).split()), re.I)
                if m: hit = (r, m.group(0).strip(), k); break
            if hit: break
        if hit: break
        time.sleep(0.2)
    if hit: done.append({"kind": kind, "name": name, "source": f"US label, {hit[0]['openfda']['generic_name'][0].lower()[:60]}, DailyMed set id {hit[0]['set_id']}", "section": hit[2], "quote": hit[1]})
    else: bad.append(f"{kind} {name}")
    print(kind, name, "|", hit[1][-230:] if hit else "NOT FOUND")
json.dump(done, open(sys.argv[2], "w"), indent=1, ensure_ascii=False); print("not found:", bad)
