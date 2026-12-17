"""Genera simulatore/index.html (file unico, apribile offline) da app.template.html + dati-base.json.
Uso: python3 simulatore/build.py"""
import json, pathlib
d = pathlib.Path(__file__).parent
dati = json.loads((d / "dati-base.json").read_text(encoding="utf-8"))
html = (d / "app.template.html").read_text(encoding="utf-8")
html = html.replace("__DATI__", json.dumps(dati, ensure_ascii=False).replace("<", "\\u003c"))
(d / "index.html").write_text(html, encoding="utf-8")
print("ok:", d / "index.html")
