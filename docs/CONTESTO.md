# Radar FantaSanremo 2027 · Contesto del progetto

Documento di passaggio: riassume cosa è stato costruito, le decisioni prese e cosa resta da fare.
Aggiornato al 12 dicembre 2026.

## Obiettivo
Dashboard di Not So Fanta che monitora i Big di Sanremo 2027 sui social: crescita dei follower
dal 12/12/2026 e post in cui gli artisti citano il FantaSanremo. Accesso gratuito ma "dietro" Kit:
il link arriva dopo l'iscrizione (si raccoglie la mail, non è roba per abbonati).
Festival: 16-20 febbraio 2027 (direzione artistica Stefano De Martino).

## Dove sta tutto
- Dashboard online: https://stubborn-redpanda-34bf29.netlify.app/ (pagina artista: `artista.html?id=<id>`)
- Repository (pubblico): https://github.com/matteofortina-cmyk/radar-fantasanremo
- Netlify: progetto `stubborn-redpanda-34bf29`, collegato al repository, cartella pubblicata `site`
- Lista artisti e account: `site/data/config.json` (modificabile a mano)

## Architettura
1. GitHub Actions (`.github/workflows/scan.yml`) esegue `scripts/scan.py` ogni 3 ore
   (cron "23 */3 * * *", UTC) e a mano con "Run workflow" (il "tastino").
2. Lo script interroga l'API Instagram (Business Discovery) per 26 account artisti + @fantasanremo,
   e salva i dati in `site/data/` con un commit marcato `[skip netlify]`.
3. La dashboard legge i dati direttamente da raw.githubusercontent.com (per questo il repo è pubblico),
   quindi i dati sono sempre aggiornati senza ripubblicare il sito.
4. Netlify ripubblica solo quando cambia la dashboard: commit con `[skip netlify]` + regola `ignore`
   in `netlify.toml` che salta le build che toccano solo `site/data`.

### Crediti Netlify (piano gratuito a crediti)
- 300 crediti/mese, 15 per ogni pubblicazione in produzione.
- Il Calendario Ponderato ne usa ~60-75/mese (un aggiornamento a settimana, 30 se c'è un errore).
- Le scansioni del radar costano 0. Le modifiche alla dashboard vanno raggruppate (1 pubblicazione per blocco di modifiche).
- Qualsiasi commit che non tocca la grafica (documenti, dati, script) va fatto con `[skip netlify]` nel messaggio.

## File dati (`site/data/`)
- `config.json`: edizione, data base follower (2026-12-12), account ufficiale, e per ogni artista:
  `id`, `nome`, `brano`, `testo_url` (vuoto finché non escono i testi), `account` (uno o più IG),
  `parole` (parole chiave per riconoscere le citazioni nei post di @fantasanremo).
- `follower.json`: per account, righe `[data, follower, n_post]`, una al giorno (ultimo valore del giorno).
  Il 12/12 è il punto zero e lo script non lo sovrascrive mai.
- `post.json`: post degli artisti con "fantasanremo" / "fanta sanremo" in didascalia. Deduplicati per id;
  se un post sparisce dalla finestra letta viene marcato `rimosso`, non cancellato.
- `citazioni.json`: post di @fantasanremo che nominano artisti del cast (campo `artisti`).
- `meta.json`: esito dell'ultima scansione per account.

## API Meta / Instagram
- App Meta for Developers: "NSF Radar FantaSanremo", tipo **Business**, modalità sviluppo (nessuna revisione necessaria).
  Una prima app creata per errore come tipo "Consumatore" non funzionava (solo permessi `user_`).
- Prodotto: Instagram API con **login Facebook** (non "Business Login for Instagram").
- Permessi del token: instagram_basic, instagram_manage_insights, pages_read_engagement,
  pages_show_list, business_management, ads_read.
- Catena: Facebook personale (admin) → Pagina FB "Not So Fanta" (creata il 12/12, vuota, solo ponte tecnico,
  non collegata pubblicamente al profilo personale) → Instagram @notsofanta (account Creator).
- ID Instagram di @notsofanta: 17841464598983576 (già nel workflow).
- Token: long-lived da 60 giorni, salvato nel secret GitHub `META_TOKEN` (e nel gestore password di Peo).
  **Scade intorno al 10/02/2027**: rinnovare a fine gennaio (promemoria impostato per il 26/01/2027 alle 18:40
  nella chat originale). Rinnovo: Graph API Explorer → stessa app e permessi → Generate Access Token →
  Access Token Debugger → Estendi → aggiornare il secret. Valutare un token di sistema che non scade.
- Se il token scade, il workflow fallisce e GitHub manda una mail.
- Limiti noti: niente storie; solo account professionali; nelle didascalie lette via API Meta toglie il simbolo @
  (le menzioni arrivano come "fantasanremo" senza @: il filtro le prende lo stesso).

## Decisioni prese
- Punto zero follower: 12/12/2026 ~12:20, cioè circa 15 ore DOPO l'annuncio del cast (11/12 sera):
  il primo picco da annuncio è in parte già incluso. Va detto quando si citano le crescite nei video.
- Crescita sempre letta in percentuale (forbice da ~14k di Lumiero a ~6,6 Mln di Emma).
- Paola & Chiara: due account (Paola, Chiara) sommati. The Kolors: si segue il frontman Stash (@thekolors_stash).
- Account @fantasanremo: in fase 1 solo i post che citano artisti del cast (agganciati alla pagina artista),
  esclusi i post generici. Settembre si riconosce solo con "#settembre" / "andrea settembre" (il nome è anche un mese).
- Pagine non indicizzate (noindex + robots.txt).
- Stile: fondo #111111, titoli League Spartan, accento ambra #e8b04a, grafici in SVG puro (niente Chart.js).

## Cast Sanremo 2027 (25 Big) e handle Instagram
Salmo @lebonwski · Emma @real_brown · Loredana Bertè @loredanaberteofficial · centomilacarie @centomilacarie ·
Gaia @gaiaofficial · Tamango @tamango · Annalisa @naliannalisa · Fresh Mula @mulattofresco ·
Paola & Chiara @paolaiezzireal + @chiaraiezzi_official · Alfa @alfaadf · Sarah Toscano @_sarahtoscano_ ·
Ghali @ghali · California @california_loooooooove · Tananai @tananaimusica · Emma Nolde @emmanlde ·
Settembre @settembre · Jalisse @jalisse_official · Rose Villain @rosevillain · 22simba @22simbacentury ·
The Kolors @thekolors_stash · Diodato @diodatomusic · Lumiero @lumiero.o · Achille Lauro @achilleidol ·
Primogenito @primogenito_parladimeno · Santamarea @santamarea.band. Account ufficiale: @fantasanremo.
Titoli dei brani in `config.json`.

## Roadmap
### Fase 1 (in corso): radar sugli artisti
Buzz FantaSanremo, follower, ascolti. Idee da sviluppare nella pagina artista:
- Dati Spotify: follower artista (e ascoltatori mensili se trovabili; l'API pubblica non li espone,
  va verificato cosa è disponibile). Primo giro eventualmente a mano.
- Link ad altri social (TikTok, YouTube, …) con icona del social, handle e numero di follower accanto
  (es. icona IG · @real_brown · follower). Se le icone non si possono usare, il nome del social in testo.
- Dati ascolti (Spotify principalmente o altre piattaforme).
- Link al testo del brano sul titolo, appena pubblicati (`testo_url` in config).

### Fase 2 (avvicinandosi al Festival): strumento completo sul gioco
- Monitoraggio completo FantaSanremo: recap separato con tutti i post dell'account ufficiale.
- Pagine artista più ricche: testi, quotazioni bookmaker, storico partecipazioni Sanremo/FantaSanremo, punteggi passati.
- Quotazioni bookmaker anche come scheda a parte (l'anno scorso c'era una dashboard di riepilogo,
  dati caricati a mano: quest'anno cercare un sync semi-automatico).
- Inserimento manuale delle storie; revisione "promessa di bonus" vs "semplice menzione" (prima manuale, poi automatica).
- Settimana del Festival: scansione ogni ora (cron "23 * * * *").

## Altri materiali
- Storico FantaSanremo 2023-2025: Google Drive, "FantaSanremo_Analisi_FINALE_2026.xlsx"
  (id 17nPE3_HcjEmm8zBMySdT11PR7BJkF4L6). Da replicare in un file nuovo aggiungendo il 2026 e compattarlo per l'analisi.
- Punteggi FantaSanremo 2026 serata per serata (cumulati, 30 artisti), raccolti da smartworld.it: file
  "FantaSanremo 2026 punteggi per serata.xlsx" (fogli Cumulati, Parziali per serata, Note;
  anomalia: Chiello 95 → 80 in finale).
- Prototipo locale `radar-fantasanremo-locale.html` (scansione dal browser con token incollato): superato dal sistema automatico.
- Fotografia iniziale del 12/12 ~11:23 UTC: `radar-fantasanremo-2026-12-12.json` (già importata in follower.json).
