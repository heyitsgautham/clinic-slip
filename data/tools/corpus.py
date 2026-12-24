"""Turn the saved maker pages and government worksheets into one row per product.

Usage: python -I corpus.py <download folder> <out.jsonl>
Each row is {source, text, brand, comp}. `comp` is filled only when the source itself prints the
composition beside the brand. Nothing here is guessed.
"""
import glob, importlib.util, json, os, re, sys

here = os.path.dirname(os.path.abspath(__file__))
root, out = sys.argv[1], sys.argv[2]

from html.parser import HTMLParser

class Text(HTMLParser):
    def __init__(self):
        super().__init__(); self.t = []; self.skip = 0
    def handle_starttag(self, tag, a):
        if tag in ("script", "style", "noscript"): self.skip += 1
        if tag in ("p", "div", "li", "td", "th", "tr", "h1", "h2", "h3", "h4", "h5", "br"): self.t.append("\n")
    def handle_endtag(self, tag):
        if tag in ("script", "style", "noscript") and self.skip: self.skip -= 1
    def handle_data(self, d):
        if not self.skip: self.t.append(d)

def lines(path):
    p = Text(); p.feed(open(path, errors="replace").read())
    return [" ".join(l.split()) for l in "".join(p.t).split("\n") if l.strip()]

rows = []
def add(source, text, brand="", comp=""):
    rows.append({"source": source, "text": " ".join(text.split()), "brand": " ".join(brand.split()), "comp": " ".join(comp.split())})

# Intas: brand / composition / therapy / pack
L = lines(f"{root}/probe/intas.html")
for i, l in enumerate(L[:-1]):
    if re.search(r"\(\d[\d.,/ ]*\s*(MG|MCG|IU|GM|G|%|ML|W/W|W/V)", L[i + 1]) and not re.search(r"\(\d", l):
        add("https://www.intaspharma.com/products/", l + " " + L[i + 1], l, L[i + 1])

# Abbott India: a tagged block for every product
L = lines(f"{root}/probe/abbott.html")
for i, l in enumerate(L):
    if l == "Heading":
        block = L[i + 1:i + 22]
        mol = next((b for b in block if b.startswith("MOLECULE")), "")
        form = next((b for b in block if b.startswith("FORM")), "")
        st = next((b for b in block if b.startswith("STRENGTH")), "")
        if mol: add("https://www.abbott.in/products/business-areas/pharmaceuticals-abbott-india-limited.html", f"{L[i+1]} | {mol} | {form} | {st}", L[i + 1], f"{mol} {st}")

# Sanofi India: brand / generic / strength
L = lines(f"{root}/price/sanofi.html")
for i, l in enumerate(L[:-2]):
    if "®" in l or "™" in l:
        add("https://www.sanofi.com/en/india/our-science/pharmaceutical-products", f"{l} {L[i+1]} {L[i+2]}", re.sub("[®™]", "", l), L[i + 1] + " " + L[i + 2])

# Aristo: molecule / brand / strength / composition
for path in glob.glob(f"{root}/aristo/*.html"):
    L = lines(path)
    for i, l in enumerate(L):
        if re.match(r"(Each|Contains)\b", l) and i >= 3:
            add(f"https://www.aristopharma.co.in/products/page/{os.path.basename(path)[:-5]}/", " ".join(L[i - 3:i + 1]), L[i - 2], L[i])

# Alkem: product with pack / composition
L = lines(f"{root}/comp/alkem-rx.html")
for i, l in enumerate(L[:-1]):
    if re.search(r"\b(TABLETS?|CAPSULES?|SYRUP|SUSP|DROPS?|INJ|CREAM|GEL|OINTMENT|SACHETS?|ORAL)\b", l) and re.search(r"[\[(]", l):
        add("https://www.alkemlabs.com/our-offerings/rx-products", l + " | " + L[i + 1], l, L[i + 1])

# Mankind: division, brand, molecule columns. A brand line between two molecule lines owns both.
prev = ""
for l in open(f"{root}/comp/mankind.txt"):
    m = re.match(r"(\S.{0,22}?)\s{2,}(\S.*?)(?:\s{2,}(\S.*))?$", l.rstrip())
    if m and m.group(3): add("https://www.mankindpharma.com/wp-content/uploads/2024/12/Product-List-1.pdf", l, m.group(2), m.group(3))
    elif m: add("https://www.mankindpharma.com/wp-content/uploads/2024/12/Product-List-1.pdf", l + " " + prev, m.group(2), prev)
    if re.match(r"\s{20,}\S", l): prev = (prev + " " + l.strip()) if prev and len(prev) < 120 else l.strip()
    else: prev = ""

# Price lists: one product a line, no composition except Ipca's.
PRICE = {
    "price/alembic.txt": "https://alembicpharmaceuticals.com/assets/pdf/APL-Revised-MRP-List-GST-2.0-wef-22nd-Sep-25-V1.pdf",
    "price/alkem.txt": "https://admin.alkemlabs.com/uploads/Revised_Price_list_effective_September_22_2025_cda9c781d4.pdf",
    "price/sun.txt": "https://apiv2.netmeds.com/images/NPPA_Pharma_pdf/Sun%20Pharma%20-Revised%20Price%20List-New%20GST.pdf",
    "price/gsk.txt": "https://india-pharma.gsk.com/media/o2qfyufn/trade-circular-revised-mrp.pdf",
    "price/glenmark.txt": "https://glindia.b-cdn.net/Revised-Product-Pricing-GST-2.0.pdf",
    "price/indoco.txt": "https://www.indoco.com/document/Revised-MRP-w.e.f-22nd-Sept25-IRL-Stockist.pdf",
    "price/nm-USV.txt": "https://apiv2.netmeds.com/images/NPPA_Pharma_pdf/USV%20Price%20List%20-New%20GST.pdf",
    "price/nm-Cipla.txt": "https://apiv2.netmeds.com/images/NPPA_Pharma_pdf/Cipla%20Price%20List%20-New%20GST.pdf",
    "price/nm-ZydusLifesciencesLtd.txt": "https://apiv2.netmeds.com/images/NPPA_Pharma_pdf/Zydus%20Lifesciences%20Ltd%20Price%20List%20-New%20GST.pdf",
    "price/nm-AbbottHealthcarePrimaryCare.txt": "https://apiv2.netmeds.com/images/NPPA_Pharma_pdf/Abbott%20Healthcare%20Primary%20Care%20Price%20List%20-New%20GST.pdf",
    "price/nm-Macleods.txt": "https://apiv2.netmeds.com/images/NPPA_Pharma_pdf/Macleods%20Price%20List%20-New%20GST.pdf",
    "price/nm-Emcure.txt": "https://apiv2.netmeds.com/images/NPPA_Pharma_pdf/Emcure%20Price%20List%20-New%20GST.pdf",
    "price/nm-Sanofi.txt": "https://apiv2.netmeds.com/images/NPPA_Pharma_pdf/Sanofi%20Price%20List%20-New%20GST.pdf",
    "comp/pfizer.txt": "https://www.pfizerltd.co.in/files/Pfizer_Ltd_Price_List_-_Effective_October_23rd_2026.pdf",
}
for f, url in PRICE.items():
    for l in open(f"{root}/{f}", errors="replace"):
        t = re.sub(r"^\s*(\d+\s+)?(FG?\w{6,}\s+|\d{6,8}\s+)?(12% to 5%\s+)?", "", l).strip()
        name = re.split(r"\s{3,}", t)[0]
        if re.search(r"[A-Za-z]{3}", name) and re.search(r"\d", l): add(url, l, name)

L = lines(f"{root}/probe/zydus.html")
for i, l in enumerate(L[:-1]):
    if re.search(r"\b(TABLET|CAPSULE|SYRUP|DROPS?|INJECTION|SUSPENSION|CREAM|GEL|OINTMENT|SACHET|POWDER|INHALER)", l): add("https://www.zyduslife.com/products.html", l, l)

# Ipca prints a molecule column. Rows wrap, so keep three lines of context.
ipca = open(f"{root}/price/ipca.txt", errors="replace").read().split("\n")
for i, l in enumerate(ipca):
    m = re.match(r"\s*\d+\s{2,}(\S.*?)(?:\s{2,}|$)", l)
    if m:
        ctx = " ".join(x[:110].strip() for x in ipca[max(0, i - 1):i + 2])
        add("https://www.ipca.com/wp-content/pdf/revised-pricelist-of-all-domestic-formulations-applicable-22-09-2025.pdf", ctx, m.group(1), ctx)

# Price regulator worksheets.
URLS = {}
for f in ("nppa/urls.txt", "nppa/urls2.txt", "nppa/urls3.txt"):
    if os.path.exists(f"{root}/{f}"):
        for u in open(f"{root}/{f}"):
            if u.strip(): URLS[os.path.basename(u.strip())[:-4]] = u.strip()
UNIT = r"\d[\d./]*\s*(?:MG|MCG|GM|IU|ML|LAC IU|K|%|MIU)"
for path in glob.glob(f"{root}/nppa/*.txt"):
    base = os.path.basename(path)[:-4]
    if base not in URLS: continue
    head = ""
    for l in open(path, errors="replace"):
        s = " ".join(l.split())
        if re.search(r"\b(contain|contains|containing)\b|per (Tablet|Capsule|ml|gm|Metered|dose)\b|Tablet \d|Capsule \d|Oral Liquid|Computation of (Retail|Ceiling)", s, re.I) and not re.search(r"LTD|LABS|PVT|PHARMA", s):
            if re.search(r"Computation of (Retail|Ceiling)", s, re.I): head = ""
            head = (head + " " + s)[-700:]
            continue
        m = re.match(r"^\s*\d+\s+(.*?)\s((?:[A-Z0-9][A-Z0-9&'().+/-]*\s){1,7}?" + UNIT + r")", " " + s)
        if m or re.search(r"LTD|LABS|PVT|PHARMA|LIMITED", s):
            add(URLS[base], s, "", (m.group(1) if m else "") + " || " + head)

with open(out, "w") as f:
    for r in rows: f.write(json.dumps(r, ensure_ascii=False) + "\n")
from collections import Counter
print(len(rows)); print(Counter(r["source"].split("/")[2] for r in rows))
