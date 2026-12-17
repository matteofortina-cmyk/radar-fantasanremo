# Simulatore FantaSanremo (anteprima privata)

App separata dalla dashboard, non collegata e non pubblicata su Netlify.
`index.html` è un file unico che si apre offline. Si rigenera con `python3 simulatore/build.py`
a partire da `app.template.html` (grafica e logica) e `dati-base.json` (artisti, prezzi, tipologie, bonus, regole).

Base di test: artisti e punti FantaSanremo 2026 per serata; prezzi e tipologie sono segnaposto.
