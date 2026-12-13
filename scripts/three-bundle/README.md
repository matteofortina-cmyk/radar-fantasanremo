# Three.js per il Buzz radar

`site/assets/vendor/three.bundle.js` è un unico file con Three.js 0.187.0 e i moduli aggiuntivi usati
dal Buzz radar (OrbitControls, bloom, etichette CSS2D). Si rigenera così:

    npm i three@0.187.0 esbuild
    npx esbuild scripts/three-bundle/entry.js --bundle --format=esm --minify --outfile=site/assets/vendor/three.bundle.js
