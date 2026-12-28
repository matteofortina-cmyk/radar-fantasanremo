"""Anteprima privata della dashboard (0 crediti Netlify).

Copia site/ in una cartella, incorpora i dati in assets/data.js e passa i link
artista da ?id= a #id (l'anteprima non conserva i parametri dell'indirizzo).
Uso: python3 scripts/anteprima.py /percorso/cartella
"""
import json, pathlib, re, shutil, sys

SITE = pathlib.Path(__file__).resolve().parent.parent / "site"
out = pathlib.Path(sys.argv[1])
if out.exists():
    shutil.rmtree(out)
shutil.copytree(SITE, out, ignore=shutil.ignore_patterns("data", "robots.txt"))

nomi = {"cfg": "config", "post": "post", "cit": "citazioni", "fol": "follower", "meta": "meta", "soc": "social", "quo": "quote", "sto": "storie", "x": "x"}
dati = {k: json.loads((SITE / "data" / f"{v}.json").read_text()) for k, v in nomi.items()}
# storie: le immagini vengono incorporate (l'anteprima non ha la cartella data)
import base64
for f in dati["sto"].get("fili", []):
    for im in f["immagini"]:
        src = SITE / "data" / im["file"]
        if src.exists():
            im["file"] = "data:image/jpeg;base64," + base64.b64encode(src.read_bytes()).decode()
# esempio facoltativo solo per l'anteprima: scripts/anteprima_storie.json (non va nel sito)
ex = pathlib.Path(__file__).resolve().parent / "anteprima_storie.json"
if ex.exists():
    dati["sto"]["fili"] = json.loads(ex.read_text())["fili"] + dati["sto"].get("fili", [])
(out / "assets" / "data.js").write_text("window.RADAR_DATA = " + json.dumps(dati, ensure_ascii=False, separators=(",", ":")) + ";\n")

app = out / "assets" / "app.js"
s = app.read_text()
s = re.sub(r"R\.load = async \(\) => \{.*?\n\};\n", "R.load = async () => { const d = window.RADAR_DATA; try { const s = sessionStorage.getItem(\"radar-storie-demo\"); if (s) d.sto = JSON.parse(s); } catch {} return d; }; // anteprima: dati incorporati + storie provate nell\'admin\n", s, count=1, flags=re.S)
app.write_text(s.replace("artista.html?id=", "artista.html#").replace('href="./"', 'href="index.html"'))

for f in list(out.glob("*.html")):
    h = f.read_text().replace("artista.html?id=", "artista.html#").replace('href="./"', 'href="index.html"')
    h = h.replace('<script src="assets/app.js"></script>', '<script src="assets/data.js"></script>\n<script src="assets/app.js"></script>', 1)
    h = h.replace('new URLSearchParams(location.search).get("id")', '(new URLSearchParams(location.search).get("id") || location.hash.slice(1))')
    h = re.sub(r"(</title>)", r'\1\n<meta name="claude:search" content="Anteprima della dashboard Radar FantaSanremo 2027: schede Radar (follower Instagram e post), Buzz 3D, Quote dei bookmaker e Artisti, più la pagina di ogni artista. Tema scuro con accento ambra.">', h, count=1)
    if f.name == "index.html":  # solo anteprima: scorciatoia all'admin, che nel sito vero non è linkata
        h = h.replace("</body>", '<a href="admin-storie.html" style="position:fixed;right:14px;bottom:14px;background:#e8b04a;color:#111;padding:8px 14px;border-radius:99px;font:600 13px Inter,sans-serif;text-decoration:none;z-index:40">Admin storie (solo anteprima) →</a>\n</body>', 1)
    f.write_text(h)
print("anteprima in", out)
