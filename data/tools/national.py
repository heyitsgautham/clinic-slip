"""Turn the Common Drug Codes for India flat files into one compact table.

Usage: python -I national.py <package dir> <out.json>
Source: C-DAC / NRCeS, CC BY 4.0. We keep brand, ingredients, strengths, form, route and maker, and
drop every identifier. See data/ATTRIBUTION.md.

Row: brand \t maker index \t ingredient indexes \t form \t strengths
Strength: one amount per ingredient joined by "+", for example 40+12.5 (mg). A unit letter follows when it
is not mg: u microgram, g gram, i international unit, % percent, m mEq or mmol. "/5" means in each 5 ml.
"""
import csv, json, re, sys
csv.field_size_limit(10**9)
d, out = sys.argv[1], sys.argv[2]
def load(n): return list(csv.DictReader(open(f"{d}/{n}.txt", encoding="utf-8-sig", errors="replace"), delimiter="\t", quoting=csv.QUOTE_NONE))
products = {r["Identifier"]: " ".join(r["Product Name"].split()) for r in load("ProductMaster")}
suppliers = {r["Identifier"]: " ".join(r["Supplier Name"].split()) for r in load("SupplierMaster")}
forms = {r["Identifier"]: r["Dose Form"].strip() for r in load("DrugFormMaster")}
routes = {r["Identifier"]: r["RouteOfAdministration"] for r in load("RouteOfAdministrationMaster")}
generics = {r["Identifier"]: r for r in load("GenericMaster")}

# Indian names for the same substance.
RENAME = {
    "acetaminophen": "paracetamol", "albuterol": "salbutamol", "levalbuterol": "levosalbutamol", "epinephrine": "adrenaline",
    "norepinephrine": "noradrenaline", "acyclovir": "aciclovir", "cephalexin": "cefalexin", "rifampin": "rifampicin",
    "glyburide": "glibenclamide", "furosemide": "furosemide", "chlorthalidone": "chlortalidone", "ascorbic acid": "vitamin c",
    "cholecalciferol": "cholecalciferol", "colecalciferol": "cholecalciferol", "acetylsalicylic acid": "aspirin", "simethicone": "simeticone",
    "lidocaine": "lignocaine", "methylcobalamin": "mecobalamin", "scopolamine butylbromide": "hyoscine butylbromide",
    "butylscopolamine": "hyoscine butylbromide", "dicycloverine": "dicyclomine", "trimeprazine": "alimemazine",
    "beclomethasone dipropionate": "beclometasone", "beclomethasone": "beclometasone", "phenobarbital": "phenobarbitone",
    "thyroxine": "levothyroxine", "meperidine": "pethidine", "torasemide": "torsemide", "clavulanate": "clavulanic acid",
    "valacyclovir": "valaciclovir", "famcyclovir": "famciclovir", "gancyclovir": "ganciclovir", "valgancyclovir": "valganciclovir", "ursodiol": "ursodeoxycholic acid", "serrapeptase": "serratiopeptidase", "serratio peptidase": "serratiopeptidase",
    "oxethazaine": "oxetacaine", "mineral oil": "liquid paraffin", "light liquid paraffin": "liquid paraffin", "dried aluminum hydroxide gel": "aluminium hydroxide", "dried aluminium hydroxide gel": "aluminium hydroxide", "aluminum hydroxide": "aluminium hydroxide",
    "penicillin g": "benzylpenicillin", "penicillin g benzathine": "benzathine benzylpenicillin", "benzathine penicillin": "benzathine benzylpenicillin", "penicillin v": "phenoxymethylpenicillin", "sulfacetamide": "sulfacetamide", "indomethacin": "indometacin", "cyclosporine": "ciclosporin", "ciclosporin a": "ciclosporin",
    "nitroglycerin": "nitroglycerin", "glyceryl trinitrate": "nitroglycerin", "estazolam": "estazolam", "alendronate": "alendronic acid", "risedronate": "risedronic acid", "ibandronate": "ibandronic acid", "zoledronate": "zoledronic acid", "menadiol": "menadiol", "vitamin b12": "cyanocobalamin",
    "valproic acid": "valproate", "divalproex": "valproate", "sodium valproate": "valproate", "valproate sodium": "valproate",
}
SALT = set("""hydrochloride dihydrochloride hydrobromide sodium disodium potassium besylate besilate maleate fumarate tartrate succinate
mesylate mesilate phosphate sulfate sulphate acetate citrate nitrate trihydrate dihydrate monohydrate hydrate anhydrous sesquihydrate
hemihydrate calcium magnesium propanediol medoxomil axetil proxetil cilexetil bisulfate bisulphate hyclate stearate estolate
ethylsuccinate valerate dipropionate propionate furoate diethylamine tromethamine trometamol lysine arginine erbumine decanoate palmitate
bromide chloride hemifumarate dimaleate etexilate pivoxil pamoate edisylate orotate saccharate hemitartrate bitartrate
tosylate napsylate hydrate benzoate xinafoate disoproxil alafenamide monohydrochloride oxalate gluconate""".split())
MINERAL = set("ferrous ferric calcium sodium potassium magnesium zinc aluminium aluminum ammonium iron lithium silver bismuth selenium copper manganese chromium benzalkonium cetylpyridinium cetrimonium insulin vitamin hyoscine fluticasone sucroferric".split())

def ingredient(name):
    n = re.sub(r"\(.*?\)", " ", name.lower())
    n = re.sub(r"[^a-z0-9 \-/']", " ", n)
    n = " ".join(n.split())
    if n in RENAME: return RENAME[n].upper()
    w = n.split()
    if w and w[0] not in MINERAL:
        while len(w) > 1 and w[-1] in SALT: w.pop()
    n = " ".join(w)
    return RENAME.get(n, n).upper()

UNIT = {"mg": "", "milligram": "", "microgram": "u", "micrograms": "u", "mcg": "u", "g": "g", "gram": "g", "iu": "i", "unit": "i", "units": "i", "international unit": "i",
        "international units": "i", "million unit": "M", "million units": "M", "million iu": "M", "%": "%", "meq": "m", "mmol": "m", "ml": "l", "nanogram": "n", "lac units": "L"}
AMOUNT = re.compile(r"\s(\d[\d,]*(?:\.\d+)?)\s*(million units?|million iu|international units?|milligram|micrograms?|nanogram|gram|mcg|mg|iu|units?|meq|mmol|ml|g|%)(?![a-z])(?:\s*/\s*(\d+(?:\.\d+)?)?\s*(ml|g|each|actuation|dose|vial|gram|metered|spray|h|hour|drop|l|litre|sachet|hours|milliliter|unit|patch|puff|ampule|ampoule|cartridge)\b)?", re.I)

def parse(generic):
    """[(ingredient, strength)] or None when any part cannot be read."""
    text, parts, at = " " + generic, [], 0
    for m in AMOUNT.finditer(text):
        name = re.sub(r"^\s*(?:and|,|\+)\s*(?:and\s)?", "", text[at:m.start()]).strip(" ,+")
        at = m.end()
        if not name or not re.search(r"[a-z]{3}", name, re.I): continue
        if len(name) > 90: return None
        n, u, per, pu = m.group(1).replace(",", ""), UNIT[re.sub(r"\s+", " ", m.group(2).lower())], m.group(3), (m.group(4) or "").lower()
        value = f"{float(n):g}" if float(n) < 1e6 else n
        s = value + u
        if pu in ("ml", "milliliter"): s += "/" + f"{float(per or 1):g}"
        elif pu in ("g", "gram") and u in ("", "g", "u"):   # mg per gram of cream is a percentage
            mg = float(n) * {"": 1, "g": 1000, "u": 0.001}[u] / float(per or 1)
            s = f"{mg / 10:g}%"
        parts.append((ingredient(name), s))
    return parts or None

def form(name, route):
    n, r = name.lower(), route.lower()
    if "eye" in n or "ophthalm" in n or "ophthalmic" in r and "ear" not in n: return "eye"
    if "ear" in n.split() or "otic" in r: return "ear"
    if "nasal" in n: return "nasal"
    if "nebuli" in n or ("suspension for inhalation" in n) or ("solution for inhalation" in n and "pressur" not in n): return "respule"
    if "inhal" in n: return "inhaler"
    if "inject" in n or "infusion" in n or "implant" in n or "injection" in r: return "injection"
    if "suppositor" in n or "pessar" in n or "vaginal" in n or "rectal" in n: return "local"
    if "cream" in n: return "cream"
    if "ointment" in n: return "ointment"
    if "mouth" in n or "lozenge" in n or "gum" in n or "dental" in n or "gingival" in n or "oromucosal" in n: return "mouth"
    if "gel" in n and "oral" not in n: return "gel"
    if any(w in n for w in ("lotion", "shampoo", "cutaneous", "topical", "scalp", "soap", "transdermal", "patch", "nail", "spray", "foam", "dusting", "paste")): return "skin"
    if "capsule" in n: return "capsule"
    if "tablet" in n or "pill" in n: return "tablet"
    if "drops" in n: return "drops"
    if any(w in n for w in ("syrup", "suspension", "oral solution", "elixir", "oral liquid", "linctus", "oral emulsion", "oral gel")): return "syrup"
    if any(w in n for w in ("sachet", "granul", "powder", "effervescent")): return "sachet"
    return "other"

def plain_name(name, parts):
    """Drop a number from the brand only when it is one of the product's own strengths, or their sum."""
    amounts = set()
    for _, a in parts:
        v = re.match(r"[\d.]+", a).group(0); amounts.add(f"{float(v):g}")
        if a[len(v):len(v) + 1] == "g": amounts.add(f"{float(v) * 1000:g}")
    plain = [float(re.match(r"[\d.]+", a).group(0)) for _, a in parts if re.fullmatch(r"[\d.]+(/[\d.]+)?", a)]
    if len(plain) == len(parts): amounts.add(f"{sum(plain):g}")
    n = re.sub(r"\b(tablets?|capsules?|syrup|suspension|injection|eye drops?|cream|gel)$", "", name, flags=re.I)
    n = re.sub(r"(?<![\d.])(\d+(?:\.\d+)?)\s*(?:mg|mcg|g|k)?(?![\d.\w])", lambda m: "" if f"{float(m.group(1)):g}" in amounts else m.group(0), n, flags=re.I)
    n = re.sub(r"\s+", " ", re.sub(r"[-/\s]+$|^[-/\s]+", "", re.sub(r"[-\s]{2,}", " ", n))).strip()
    return n if len(re.sub(r"[^A-Za-z]", "", n)) >= 2 else name

ing, mak, rows, skipped = {}, {}, {}, 0
def idx(t, k): return t.setdefault(k, len(t))
for b in load("BrandMaster"):
    g = generics.get(b["Generic Identifier"])
    name = products.get(b["Product Identifier"], "")
    parts = parse(g["Generic Name"]) if g else None
    if not name or not parts: skipped += 1; continue
    if len(parts) != len((g["Substance Identifier"] or "x").split("+")):
        # The name holds fewer or more amounts than the record has substances, so the reading is not safe.
        skipped += 1; continue
    f = form(forms.get(g["Dose Form"], ""), " ".join(routes.get(x, "") for x in g["Route of Administration"].split("+")))
    if f == "other": f = form(g["Generic Name"], "")
    slow = "~" if re.search(r"prolonged|modified|extended|sustained|delayed|controlled", (forms.get(g["Dose Form"], "") + g["Generic Name"]).lower()) and f in ("tablet", "capsule") else ""
    parts = sorted(parts)
    name = plain_name(name, parts)
    maker = re.sub(r"\b(Private|Pvt|Limited|Ltd|India|LLP|Company|Co|Pharmaceuticals?|Laboratories|Healthcare|Pharma)\b\.?", "", suppliers.get(b["Supplier Identifier"], "")).strip(" .,()&")
    key = (name, idx(mak, " ".join(maker.split())), ",".join(str(idx(ing, p[0])) for p in parts), f + slow)
    rows.setdefault(key, set()).add("+".join(p[1] for p in parts))

lines = ["\t".join((k[0], str(k[1]), k[2], k[3], " ".join(sorted(v)))) for k, v in sorted(rows.items(), key=lambda x: (x[0][0].lower(), x[0][1:]))]
json.dump({"release": "2026-12-15", "ingredients": list(ing), "makers": list(mak), "rows": "\n".join(lines)}, open(out, "w"), ensure_ascii=False, separators=(",", ":"))
import hashlib, os
digest = hashlib.sha256(open(out, "rb").read()).hexdigest()[:12]
json.dump({"release": "2026-12-15", "version": digest}, open(os.path.join(os.path.dirname(out) or ".", "version.json"), "w"))
print("rows", len(lines), "ingredients", len(ing), "makers", len(mak), "skipped", skipped)
