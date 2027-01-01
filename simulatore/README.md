# Simulatore FantaSanremo (anteprima privata)

App separata dalla dashboard, non collegata e non pubblicata su Netlify.
`index.html` è un file unico che si apre offline. Si rigenera con `python3 simulatore/build.py`
a partire da `app.template.html` (grafica e logica) e dai dati delle due modalità:

- `dati-base-2027.json` (predefinita): cast 2027, baudi e punti da compilare, bonus 2026 come ipotesi.
- `dati-base-2026.json` (backtest): dati ufficiali FantaSanremo 2026 (bonus per artista e serata, extra, classifica).
