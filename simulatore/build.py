"""Genera simulatore/index.html (file unico, apribile offline) da app.template.html
e dai dati delle due modalità: dati-base-2027.json (predefinita) e dati-base-2026.json (backtest).
Uso: python3 simulatore/build.py"""
import json, pathlib
d = pathlib.Path(__file__).parent
modi = {m: json.loads((d / f"dati-base-{m}.json").read_text(encoding="utf-8")) for m in ("2027", "2026")}
dati = {"predefinito": "2027", "modi": modi}
html = (d / "app.template.html").read_text(encoding="utf-8")
html = html.replace("__DATI__", json.dumps(dati, ensure_ascii=False).replace("<", "\\u003c"))
(d / "index.html").write_text(html, encoding="utf-8")
print("ok:", d / "index.html")
