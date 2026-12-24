"""List links or text in a saved page. Usage: python -I links.py links|text <file.html> [pattern]"""
import re, sys
from html.parser import HTMLParser

class P(HTMLParser):
    def __init__(self):
        super().__init__(); self.links=[]; self.text=[]; self.href=None; self.skip=0; self.buf=[]
    def handle_starttag(self, t, a):
        if t in ("script","style","noscript"): self.skip+=1
        if t=="a": self.href=dict(a).get("href") or ""; self.buf=[]
        if t in ("p","div","li","td","th","tr","h1","h2","h3","h4","h5","br","option"): self.text.append("\n")
    def handle_endtag(self, t):
        if t in ("script","style","noscript") and self.skip: self.skip-=1
        if t=="a" and self.href is not None:
            self.links.append((self.href, " ".join("".join(self.buf).split()))); self.href=None
    def handle_data(self, d):
        if self.skip: return
        self.text.append(d)
        if self.href is not None: self.buf.append(d)

mode, path = sys.argv[1], sys.argv[2]
pat = re.compile(sys.argv[3], re.I) if len(sys.argv) > 3 else None
p = P(); p.feed(open(path, errors="replace").read())
if mode == "links":
    seen=set()
    for h, t in p.links:
        s = f"{h}\t{t}"
        if s in seen or (pat and not pat.search(s)): continue
        seen.add(s); print(s[:200])
else:
    for line in re.sub(r"\n\s*\n+", "\n", "".join(p.text)).split("\n"):
        line = " ".join(line.split())
        if line and (not pat or pat.search(line)): print(line[:400])
