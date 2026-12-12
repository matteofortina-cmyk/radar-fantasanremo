# Radar FantaSanremo 2027 · Not So Fanta

Monitora i profili Instagram dei Big di Sanremo 2027: crescita dei follower dal 12/12/2026
e post che citano il FantaSanremo. Dashboard statica su Netlify, dati aggiornati da GitHub Actions.

## Come funziona
- `scripts/scan.py` interroga l'API Instagram (Business Discovery) per ogni account in `site/data/config.json`.
- Il workflow `.github/workflows/scan.yml` lo esegue ogni 3 ore (e a mano con "Run workflow"),
  poi salva i dati aggiornati in `site/data/` con un commit.
- Netlify ripubblica il sito solo quando cambia la dashboard: i commit dei dati hanno `[skip netlify]`
  e `netlify.toml` salta le build che toccano solo `site/data` (nessun credito consumato).
- La dashboard legge i dati direttamente da raw.githubusercontent.com (repository pubblico),
  con ripiego sulle copie in `site/data`.

## File dati (`site/data/`)
- `config.json`: artisti, brani, account, parole chiave per le citazioni. Si modifica a mano
  (es. `testo_url` quando escono i testi, `social` per altri link).
- `follower.json`: per account, righe `[data, follower, n_post]`. Il 12/12 è il punto zero e non viene mai sovrascritto.
- `post.json`: post degli artisti con "fantasanremo" in didascalia.
- `citazioni.json`: post di @fantasanremo che nominano artisti del cast.
- `meta.json`: esito dell'ultima scansione.

## Configurazione
- Secret GitHub `META_TOKEN`: token Meta da 60 giorni (scade intorno al 10/02/2027, da rinnovare a fine gennaio).
- Se il token scade, il workflow fallisce e GitHub manda una mail di errore.
- Settimana del Festival: nel workflow cambiare il cron in `"23 * * * *"` per una scansione all'ora.
