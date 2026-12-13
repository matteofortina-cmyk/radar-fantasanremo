#!/usr/bin/env python3
"""Radar FantaSanremo - numeri degli altri social: Spotify (ascoltatori mensili), YouTube (iscritti), TikTok (follower).

TikTok: nessuna API pubblica per gli account altrui. Si legge la pagina pubblica del profilo con
Chromium headless: i dati del profilo sono nel JSON incorporato (campo followerCount, numero esatto).

YouTube: API ufficiale YouTube Data v3 (channels.list, part=statistics) con la chiave nel secret
YT_API_KEY. Senza chiave la parte YouTube viene saltata. Gli iscritti che l'API restituisce
sono arrotondati da YouTube a 3 cifre significative (es. 1.230.000).

Per ogni artista con "profili.spotify" in site/data/config.json legge gli ascoltatori mensili
dalla pagina pubblica dell'artista su open.spotify.com e aggiorna site/data/social.json:
  { "spotify": { "<id artista>": [[data, ascoltatori], ...] } }   una riga al giorno (ultimo valore del giorno).

Perché così: l'API ufficiale Spotify non espone gli ascoltatori mensili e da febbraio 2026
non restituisce più nemmeno i follower degli artisti. La pagina pubblica invece mostra il numero esatto.
  1. Metodo principale: Playwright (Chromium headless) apre la pagina e legge "N ascoltatori mensili".
  2. Ripiego: la descrizione della pagina statica, che riporta il valore arrotondato (es. "2,5 Mln").
     Il valore viene salvato e social.json (_esito) lo segna come "arrotondato".
Una pagina alla volta, con una pausa tra l'una e l'altra.
"""
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "site" / "data"
ROME = ZoneInfo("Europe/Rome")
RX_EXACT = re.compile(r"(\d{1,3}(?:\.\d{3})+|\d{1,3})\s+ascoltatori mensili")
RX_ROUND = re.compile(r"([\d.,]+)\s*(Mln|mila|k|K|M)?\s+ascoltatori mensili")
PAUSA = 3  # secondi di pausa tra una pagina Spotify e la successiva


def load(path: Path, default):
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else default


def save(path: Path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def spotify_id(url: str):
    m = re.search(r"artist[/:]([A-Za-z0-9]{22})", url or "")
    return m.group(1) if m else None


def parse_exact(text: str):
    m = RX_EXACT.search(text)
    return int(m.group(1).replace(".", "")) if m else None


def parse_rounded(text: str):
    """'2,5 Mln ascoltatori mensili' -> 2500000 ; '45,3 mila' -> 45300 ; '812' -> 812"""
    m = RX_ROUND.search(text)
    if not m:
        return None
    num = float(m.group(1).replace(".", "").replace(",", "."))
    mult = {"Mln": 1e6, "M": 1e6, "mila": 1e3, "k": 1e3, "K": 1e3}.get(m.group(2) or "", 1)
    return int(round(num * mult))


def read_rendered(ids):
    """Numero esatto dalla pagina completa (Chromium headless). Ritorna {id spotify: valore}."""
    out = {}
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        print("Playwright non installato: uso solo la pagina statica", file=sys.stderr)
        return out
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(locale="it-IT", extra_http_headers={"Accept-Language": "it-IT,it;q=0.9"})
        for sid in ids:
            try:
                page.goto(f"https://open.spotify.com/intl-it/artist/{sid}", wait_until="domcontentloaded", timeout=45000)
                # il numero esatto compare nella sezione "Informazioni" (es. "2.496.681 ascoltatori mensili")
                page.wait_for_function(
                    r"/\d\.\d{3} ascoltatori mensili|(^|\s)\d{1,3} ascoltatori mensili/.test(document.body.innerText)",
                    timeout=25000)
                val = parse_exact(page.inner_text("body"))
                if val is not None:
                    out[sid] = val
            except Exception as e:  # noqa: BLE001
                print(f"  {sid}: pagina completa non letta ({type(e).__name__})", file=sys.stderr)
            time.sleep(PAUSA)
        browser.close()
    return out


def read_static(sid):
    """Ripiego: valore arrotondato dalla descrizione della pagina statica."""
    req = urllib.request.Request(f"https://open.spotify.com/intl-it/artist/{sid}",
                                 headers={"User-Agent": "Mozilla/5.0 (compatible; RadarFantaSanremo/1.0)",
                                          "Accept-Language": "it-IT"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            html = r.read().decode("utf-8", "replace")
    except Exception as e:  # noqa: BLE001
        print(f"  {sid}: pagina statica non letta ({e})", file=sys.stderr)
        return None
    m = re.search(r'<meta[^>]+(?:name|property)="(?:og:)?description"[^>]+content="([^"]+)"', html)
    return parse_rounded(m.group(1)) if m else None


def youtube_ref(url: str):
    """Ritorna ("forHandle", "@nome") oppure ("id", "UC...")."""
    m = re.search(r"youtube\.com/(@[\w.\-]+)", url or "")
    if m:
        return "forHandle", m.group(1)
    m = re.search(r"youtube\.com/channel/(UC[\w\-]{22})", url or "")
    return ("id", m.group(1)) if m else (None, None)


def read_youtube(key: str, url: str):
    kind, ref = youtube_ref(url)
    if not kind:
        return None, "link non valido"
    q = urllib.parse.urlencode({"part": "statistics", kind: ref, "key": key})
    try:
        with urllib.request.urlopen(f"https://www.googleapis.com/youtube/v3/channels?{q}", timeout=30) as r:
            data = json.loads(r.read())
    except Exception as e:  # noqa: BLE001
        return None, f"errore API ({e})"
    items = data.get("items") or []
    if not items:
        return None, "canale non trovato"
    st = items[0]["statistics"]
    if st.get("hiddenSubscriberCount"):
        return None, "iscritti nascosti"
    return int(st["subscriberCount"]), "ok"


def scan_youtube(cfg, social, today):
    key = os.environ.get("YT_API_KEY")
    if not key:
        print("YouTube: nessuna chiave YT_API_KEY, salto")
        return
    yt, esito = social.setdefault("youtube", {}), {}
    for a in cfg["artisti"]:
        url = (a.get("profili") or {}).get("youtube")
        if not url:
            continue
        val, how = read_youtube(key, url)
        esito[a["id"]] = how
        if val is None:
            print(f"  {a['id']}: {how}")
            continue
        rows = yt.setdefault(a["id"], [])
        if rows and rows[-1][0] == today:
            rows[-1][1] = val
        else:
            rows.append([today, val])
        print(f"  {a['id']}: {val:,} iscritti".replace(",", "."))
    social.setdefault("_esito", {})["youtube"] = {
        "aggiornato": datetime.now(timezone.utc).isoformat(timespec="seconds"), "artisti": esito}


RX_TT = re.compile(r'"followerCount"\s*:\s*(\d+)')


def scan_tiktok(cfg, social, today):
    targets = {}
    for a in cfg["artisti"]:
        m = re.search(r"tiktok\.com/@([\w.\-]+)", (a.get("profili") or {}).get("tiktok", ""))
        if m:
            targets[a["id"]] = m.group(1)
    if not targets:
        return
    print(f"TikTok: {len(targets)} artisti con link")
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        print("Playwright non installato: salto TikTok", file=sys.stderr)
        return
    tt, esito = social.setdefault("tiktok", {}), {}
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(locale="it-IT")
        for aid, handle in targets.items():
            val = None
            try:
                page.goto(f"https://www.tiktok.com/@{handle}", wait_until="domcontentloaded", timeout=45000)
                for _ in range(10):  # il JSON del profilo può arrivare dopo il primo caricamento
                    m = RX_TT.search(page.content())
                    if m:
                        val = int(m.group(1))
                        break
                    page.wait_for_timeout(1500)
            except Exception as e:  # noqa: BLE001
                print(f"  {aid}: pagina non letta ({type(e).__name__})", file=sys.stderr)
            if val is None:
                esito[aid] = "errore"
                print(f"  {aid}: non letto")
            else:
                esito[aid] = "ok"
                rows = tt.setdefault(aid, [])
                if rows and rows[-1][0] == today:
                    rows[-1][1] = val
                else:
                    rows.append([today, val])
                print(f"  {aid}: {val:,} follower TikTok".replace(",", "."))
            time.sleep(PAUSA)
        browser.close()
    social.setdefault("_esito", {})["tiktok"] = {
        "aggiornato": datetime.now(timezone.utc).isoformat(timespec="seconds"), "artisti": esito}


def main():
    cfg = load(DATA / "config.json", None)
    social = load(DATA / "social.json", {})
    today = datetime.now(ROME).date().isoformat()

    targets = {a["id"]: spotify_id((a.get("profili") or {}).get("spotify", "")) for a in cfg["artisti"]}
    targets = {k: v for k, v in targets.items() if v}
    print(f"Spotify: {len(targets)} artisti con link")

    exact = read_rendered(list(targets.values()))
    esito = {}
    sp = social.setdefault("spotify", {})
    for aid, sid in targets.items():
        val, how = exact.get(sid), "esatto"
        if val is None:
            val, how = read_static(sid), "arrotondato"
            time.sleep(1)
        if val is None:
            esito[aid] = "errore"
            print(f"  {aid}: non letto")
            continue
        rows = sp.setdefault(aid, [])
        if rows and rows[-1][0] == today:
            if how == "esatto":  # un valore arrotondato non sostituisce quello esatto dello stesso giorno
                rows[-1][1] = val
        else:
            rows.append([today, val])
        esito[aid] = how
        print(f"  {aid}: {val:,} ({how})".replace(",", "."))

    # esito dell'ultima lettura (meta.json è riscritto da scan.py, quindi sta qui)
    social.setdefault("_esito", {})["spotify"] = {
        "aggiornato": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "artisti": esito,
    }
    scan_youtube(cfg, social, today)
    scan_tiktok(cfg, social, today)
    save(DATA / "social.json", social)


if __name__ == "__main__":
    main()
