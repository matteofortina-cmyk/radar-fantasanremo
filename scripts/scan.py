#!/usr/bin/env python3
"""Radar FantaSanremo - scansione dei profili Instagram del cast.

Legge site/data/config.json (lista artisti, modificabile a mano), interroga l'API Instagram (Business Discovery)
e aggiorna i file in site/data/:
  - post.json          post degli artisti che citano il FantaSanremo
  - citazioni.json     post dell'account ufficiale @fantasanremo che citano artisti del cast
  - follower.json      una riga al giorno per account (ultimo valore del giorno)
  - meta.json          stato dell'ultima esecuzione

Variabili d'ambiente: META_TOKEN (obbligatoria), IG_USER_ID, MEDIA_LIMIT.
Solo libreria standard: nessuna dipendenza da installare.
"""
import json
import os
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent.parent
CONFIG = ROOT / "site" / "data" / "config.json"
DATA = ROOT / "site" / "data"
API = "https://graph.facebook.com/v27.0/"
ROME = ZoneInfo("Europe/Rome")
RX_FANTA = re.compile(r"fanta[\s_\-]?sanremo", re.IGNORECASE)


def norm(text: str) -> str:
    """Minuscolo e senza accenti, per confronti robusti."""
    text = unicodedata.normalize("NFKD", text or "")
    return "".join(c for c in text if not unicodedata.combining(c)).lower()


def keyword_regex(words):
    parts = [r"(?<![\w])" + re.escape(norm(w)) + r"(?![\w])" for w in words]
    return re.compile("|".join(parts)) if parts else None


def load(path: Path, default):
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))
    return default


def save(path: Path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def fetch_account(token: str, ig_user_id: str, username: str, limit: int):
    fields = (f"business_discovery.username({username})"
              f"{{username,name,followers_count,media_count,"
              f"media.limit({limit}){{id,caption,timestamp,permalink,media_type,like_count,comments_count}}}}")
    url = f"{API}{ig_user_id}?" + urllib.parse.urlencode({"fields": fields, "access_token": token})
    last_err = None
    for attempt in range(2):
        try:
            with urllib.request.urlopen(url, timeout=30) as resp:
                return json.loads(resp.read())["business_discovery"]
        except urllib.error.HTTPError as e:
            body = e.read().decode("utf-8", "replace")
            try:
                last_err = json.loads(body)["error"].get("message", body)
            except Exception:
                last_err = body[:300]
            if e.code in (400, 401, 403):
                break  # token o permessi: inutile riprovare
        except Exception as e:  # rete, timeout
            last_err = str(e)
        time.sleep(3)
    raise RuntimeError(last_err or "errore sconosciuto")


def merge_posts(store: dict, fetched: list, ig: str, extra: dict, now_iso: str):
    """Aggiorna lo store (dict per id) con i post letti per un account.
    Segna come rimossi i post salvati che rientrano nella finestra letta ma non compaiono più."""
    fetched_ids = {m["id"] for m in fetched}
    for m in fetched:
        rec = store.get(m["id"], {"primo_avvistamento": now_iso})
        rec.update({
            "id": m["id"], "ig": ig,
            "caption": m.get("caption", ""), "timestamp": m.get("timestamp"),
            "permalink": m.get("permalink"), "media_type": m.get("media_type"),
            "like_count": m.get("like_count"), "comments_count": m.get("comments_count"),
            "aggiornato": now_iso, "rimosso": False, **extra(m),
        })
        store[m["id"]] = rec
    return fetched_ids


def mark_removed(store: dict, ig: str, window_ids: set, oldest_ts: str, now_iso: str):
    if not oldest_ts:
        return
    for rec in store.values():
        if rec["ig"] == ig and rec["timestamp"] >= oldest_ts and rec["id"] not in window_ids and not rec.get("rimosso"):
            rec["rimosso"] = True
            rec["rimosso_il"] = now_iso


def run():
    token = os.environ.get("META_TOKEN", "").strip()
    if not token:
        sys.exit("META_TOKEN mancante")
    ig_user_id = os.environ.get("IG_USER_ID", "17841464598983576").strip()
    limit = int(os.environ.get("MEDIA_LIMIT", "30"))

    cfg = load(CONFIG, None)
    artisti = cfg["artisti"]
    ufficiale = cfg["account_ufficiale"]
    base_day = cfg.get("data_base_follower")
    kw = {a["id"]: keyword_regex(a.get("parole", [])) for a in artisti}

    post_store = {p["id"]: p for p in load(DATA / "post.json", [])}
    cit_store = {p["id"]: p for p in load(DATA / "citazioni.json", [])}
    follower = load(DATA / "follower.json", {})

    now = datetime.now(timezone.utc)
    now_iso = now.strftime("%Y-%m-%dT%H:%M:%SZ")
    today = now.astimezone(ROME).strftime("%Y-%m-%d")
    stato = {}

    accounts = [(a["id"], acc["ig"]) for a in artisti for acc in a["account"]] + [(None, ufficiale)]
    for artist_id, ig in accounts:
        try:
            bd = fetch_account(token, ig_user_id, ig, limit)
        except Exception as e:
            stato[ig] = {"ok": False, "errore": str(e)[:300]}
            print(f"[ERRORE] @{ig}: {e}")
            continue
        media = bd.get("media", {}).get("data", [])
        oldest = min((m["timestamp"] for m in media if m.get("timestamp")), default=None)

        if artist_id:  # account di un artista: tieni i post che citano il FantaSanremo
            hits = [m for m in media if RX_FANTA.search(m.get("caption") or "")]
            ids = merge_posts(post_store, hits, ig, lambda m, a=artist_id: {"artista": a}, now_iso)
            mark_removed(post_store, ig, {m["id"] for m in media}, oldest, now_iso)
            series = follower.setdefault(ig, [])
            row = [today, bd.get("followers_count"), bd.get("media_count")]
            if series and series[-1][0] == today:
                if today != base_day:  # il giorno base (punto zero) non si sovrascrive mai
                    series[-1] = row
            else:
                series.append(row)
            n_hits = len(ids)
        else:  # account ufficiale: tieni solo i post che nominano artisti del cast
            hits = []
            for m in media:
                cap = norm(m.get("caption") or "")
                cited = [aid for aid, rx in kw.items() if rx and rx.search(cap)]
                if cited:
                    m["_artisti"] = cited
                    hits.append(m)
            merge_posts(cit_store, hits, ig, lambda m: {"artisti": m["_artisti"]}, now_iso)
            mark_removed(cit_store, ig, {m["id"] for m in media}, oldest, now_iso)
            n_hits = len(hits)
        stato[ig] = {"ok": True, "follower": bd.get("followers_count"), "post_letti": len(media), "match": n_hits}
        print(f"[ok] @{ig}: {bd.get('followers_count')} follower, {len(media)} post letti, {n_hits} match")
        time.sleep(0.3)

    by_time = lambda store: sorted(store.values(), key=lambda p: p.get("timestamp") or "", reverse=True)
    save(DATA / "post.json", by_time(post_store))
    save(DATA / "citazioni.json", by_time(cit_store))
    save(DATA / "follower.json", follower)
    n_ok = sum(1 for s in stato.values() if s["ok"])
    save(DATA / "meta.json", {"ultimo_aggiornamento": now_iso, "account_ok": n_ok, "account_totali": len(stato), "stato": stato})
    print(f"Fatto: {n_ok}/{len(stato)} account letti.")
    if n_ok == 0:
        sys.exit("Nessun account letto: probabilmente il token è scaduto o non valido.")


if __name__ == "__main__":
    run()
