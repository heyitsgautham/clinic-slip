"""Quick look at the national list. Usage: python -I peek.py <package dir> <brand,brand,...>"""
import csv, sys, re
csv.field_size_limit(10**9)
d = sys.argv[1]
def load(n): return list(csv.DictReader(open(f"{d}/{n}.txt", encoding="utf-8-sig", errors="replace"), delimiter="\t", quoting=csv.QUOTE_NONE))
B, G, P, S, SUP, F = (load(x) for x in ("BrandMaster", "GenericMaster", "ProductMaster", "SubstanceMaster", "SupplierMaster", "DrugFormMaster"))
g = {r["Identifier"]: r for r in G}; p = {r["Identifier"]: r["Product Name"] for r in P}; s = {r["Identifier"]: r["Substance Name"] for r in S}; sup = {r["Identifier"]: r["Supplier Name"] for r in SUP}; f = {r["Identifier"]: r["Dose Form"] for r in F}
print("brands", len(B), "no generic", sum(b["Generic Identifier"] not in g for b in B), "no product", sum(b["Product Identifier"] not in p for b in B))
from collections import Counter
print(Counter(b["License Status"] for b in B).most_common(6))
print(Counter(f.get(x["Dose Form"], "?" + x["Dose Form"][:6]) for x in G).most_common(45))
odd = [x["Generic Name"] for x in G if not re.search(r"\d", x["Generic Name"])]
print("no digits", len(odd), odd[:6])
for q in sys.argv[2].split(","):
    print("==", q)
    n = 0
    for b in B:
        if p.get(b["Product Identifier"], "").lower().startswith(q.lower()) and n < 14:
            x = g.get(b["Generic Identifier"], {}); n += 1
            print("  ", p[b["Product Identifier"]], "|", b["Brand Name"][:70], "|", x.get("Generic Name", "?")[:120], "|", "+".join(s.get(i, "?") for i in x.get("Substance Identifier", "").split("+"))[:80], "|", sup.get(b["Supplier Identifier"], "?")[:24], "|", b["License Status"])
