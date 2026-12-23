/* Skyline 3D (ex Buzz radar) · Radar FantaSanremo 2027
   Asse X: rilevazioni (date), asse Z: artisti, altezza: pubblico per piattaforma.
   Ogni nodo ha 4 candele: Spotify, Instagram, YouTube, TikTok. */
import * as T from "./vendor/three.bundle.js";
const { OrbitControls, EffectComposer, RenderPass, UnrealBloomPass, OutputPass, CSS2DRenderer, CSS2DObject } = T;

/* ---------- impostazioni ---------- */
const PIATTAFORME = [
  { k: "spotify", nome: "Spotify", metrica: "ascoltatori mensili", col: "#35d07a" },
  { k: "instagram", nome: "Instagram", metrica: "follower", col: "#9a6cff" },
  { k: "youtube", nome: "YouTube", metrica: "iscritti", col: "#ff4458" },
  { k: "tiktok", nome: "TikTok", metrica: "follower", col: "#d8e0e6" },
];
/* Calendario delle rilevazioni mostrate sull'asse X (date incluse).
   Le date speciali (uscita testi, ecc.) si aggiungono in EXTRA. */
const CALENDARIO = [
  { da: "2026-12-12", a: "2026-12-26", passo: 1 },  // le prime due settimane: una al giorno
  { da: "2027-01-02", a: "2027-01-23", passo: 7 },  // poi una a settimana
  { da: "2027-01-26", a: "2027-02-07", passo: 3 },  // 2-3 settimane prima: ogni 3 giorni
  { da: "2027-02-09", a: "2027-02-20", passo: 1 },  // settimana prima + Festival: ogni giorno
];
const EXTRA = [];                                     // es. { d: "2027-01-20", nome: "Testi" }
const FESTIVAL = { da: "2027-02-16", a: "2027-02-20" };
/* Asse X corto (predefinito): tutte le rilevazioni già fatte, poche date intermedie e il tratto finale.
   Con "Estendi asse X" compaiono tutte le date del calendario. */
const CORTO_INTERMEDIE = ["2026-12-26", "2027-01-09", "2027-01-23", "2027-02-01"];
const CORTO_DAL = "2027-02-09";
/* "Solo periodo Sanremo": la settimana prima e quella del Festival, una colonna al giorno */
const SANREMO_DAL = "2027-02-09";
let soloSanremo = false;

const DX = 1.0, DZ = 1.5;          // passo della griglia (colonne, righe)
const W = 0.2, GAP = 0.13;         // larghezza candela e distanza dal centro del nodo
const H_MAX = 4, H_MIN = 0.1;    // altezza massima e minima (scala log)
const OFF = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => [x * GAP, z * GAP]);

/* ---------- utilità ---------- */
const addDays = (iso, n) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const clamp01 = t => Math.max(0, Math.min(1, t));
const dayLabel = d => new Date(d + "T12:00:00Z").toLocaleDateString("it-IT", { day: "numeric", month: "short", timeZone: "UTC" });

function calendario() {
  const set = new Set(EXTRA.map(e => e.d));
  for (const r of CALENDARIO) for (let d = r.da; d <= r.a; d = addDays(d, r.passo)) set.add(d);
  return [...set].sort();
}

/* ---------- dati ---------- */
const { cfg, fol, soc } = await R.load();
const demo = /demo/.test(location.hash) || new URLSearchParams(location.search).has("demo");
const artisti = cfg.artisti.slice();
const NA = artisti.length;

// serie[p][a] = [[data, valore], ...]
const serie = PIATTAFORME.map(p => artisti.map(a =>
  (p.k === "instagram" ? R.series(a, fol) : R.socialSeries(soc, p.k, a.id)).slice().sort((x, y) => x[0] < y[0] ? -1 : 1)));
// YouTube e TikTok si leggono dal 13/12: nel grafico il 12/12 prende il valore del 13 (evita il salto da zero)
serie.forEach(ps => ps.forEach(s => { if (s.length && s[0][0] === "2026-12-13") s.unshift(["2026-12-12", s[0][1]]); }));
if (demo) simula();

let ultimo = "0000";
serie.forEach(ps => ps.forEach(s => s.forEach(([d]) => { if (d > ultimo) ultimo = d; })));
const date = calendario();
// se l'ultimo dato non coincide con una data del calendario, la colonna "oggi" usa l'ultima data disponibile
const NC = date.length;
const lastCol = date.reduce((acc, d, i) => d <= ultimo ? i : acc, 0);
const futura = c => date[c] > ultimo;

// valore[p][a][c]: ultimo dato disponibile alla data della colonna (null se assente o futuro)
const valore = serie.map(ps => ps.map(s => date.map((d, c) => {
  if (futura(c)) return null;
  let v = null; for (const [sd, sv] of s) { if (sd <= d) v = sv; else break; }
  return v;
})));

// scale separate per piattaforma
const scale = PIATTAFORME.map((p, pi) => {
  const vals = valore[pi].flat().filter(v => v != null && v > 0);
  const min = Math.min(...vals), max = Math.max(...vals);
  return { min, max, lmin: Math.log10(min), lmax: Math.log10(max) };
});
const hLog = (pi, v) => { const s = scale[pi]; return s.lmax === s.lmin ? H_MAX : H_MIN + (Math.log10(v) - s.lmin) / (s.lmax - s.lmin) * (H_MAX - H_MIN); };
const hLin = (pi, v) => Math.max(0.025, v / scale[pi].max * H_MAX);

/* modalità "Crescita %": altezza = crescita rispetto alla prima colonna visibile, scala comune a tutti i social.
   Le candele in calo scendono sotto il pavimento. */
let cre = { basi: [], gmax: 0.05, d0: null }, crePrima = cre;
function calcolaCrescita(vs) {
  const cols = date.map((_, c) => c).filter(c => vs[c] && !futura(c));
  const basi = PIATTAFORME.map((_, pi) => artisti.map((_, ai) => { for (const c of cols) { const v = valore[pi][ai][c]; if (v) return v; } return null; }));
  let gmax = 0.05;
  PIATTAFORME.forEach((_, pi) => artisti.forEach((_, ai) => cols.forEach(c => {
    const v = valore[pi][ai][c], b = basi[pi][ai]; if (v && b) gmax = Math.max(gmax, Math.abs(v / b - 1));
  })));
  return { basi, gmax, d0: cols.length ? date[cols[0]] : null };
}
function hCre(k, pi, ai, v) {
  const b = k.basi[pi]?.[ai]; if (!b) return 0.02;
  const h = (v / b - 1) / k.gmax * H_MAX;
  return Math.abs(h) < 0.02 ? (h < 0 ? -0.02 : 0.02) : h;
}
// modi: 0 log, 1 reale, 2 crescita, 3 crescita con la base precedente (solo durante il cambio di asse)
const hModo = (m, pi, ai, v) => m === 0 ? hLog(pi, v) : m === 1 ? hLin(pi, v) : hCre(m === 3 ? crePrima : cre, pi, ai, v);

/* ordinamenti */
function primoUltimo(pi, ai) {
  const s = serie[pi][ai].filter(([d]) => d <= ultimo);
  return s.length ? [s[0][1], s[s.length - 1][1], s.length] : [null, null, 0];
}
const metriche = artisti.map((a, ai) => {
  let vol = 0, base = 0, delta = 0;
  PIATTAFORME.forEach((p, pi) => {
    const [f, l, n] = primoUltimo(pi, ai);
    if (l != null) vol += l;
    if (n > 1) { base += f; delta += l - f; }
  });
  return { vol, crescita: base ? delta / base : 0 };
});
function ordine(mode) {
  const idx = artisti.map((_, i) => i);
  const alfa = (x, y) => artisti[x].nome.localeCompare(artisti[y].nome, "it");
  if (mode < 0) idx.sort((x, y) => metriche[y].vol - metriche[x].vol || alfa(x, y));
  else if (mode > 0) idx.sort((x, y) => metriche[y].crescita - metriche[x].crescita || alfa(x, y));
  else idx.sort(alfa);
  const rank = []; idx.forEach((ai, r) => rank[ai] = r);
  return rank;
}

/* ---------- scena ---------- */
const stage = document.getElementById("stage");
const renderer = new T.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setClearColor(0x000000, 0);
stage.prepend(renderer.domElement);
const labelR = new CSS2DRenderer();
labelR.domElement.className = "bz-labels";
stage.insertBefore(labelR.domElement, renderer.domElement.nextSibling);

const scene = new T.Scene();
const FR = 22;
const camera = new T.OrthographicCamera(-FR, FR, FR, -FR, -500, 500);
const CX = (NC - 1) * DX / 2, CZ = (NA - 1) * DZ / 2;
const target0 = new T.Vector3(0, 1.4, CZ + 1);
const camDir = new T.Vector3(-0.42, 0.72, 1).normalize();
camera.position.copy(target0).addScaledVector(camDir, 80);
camera.zoom = 1;
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(target0);
controls.enableDamping = true; controls.dampingFactor = 0.08;
controls.maxPolarAngle = Math.PI / 2 - 0.06;
controls.minZoom = 0.6; controls.maxZoom = 6;
controls.update();

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new T.Vector2(256, 256), 0.3, 0.45, 0.6);
composer.addPass(bloom);
composer.addPass(new OutputPass());

/* ---------- asse X: corto / esteso ---------- */
const visCorto = c => !futura(c) || CORTO_INTERMEDIE.includes(date[c]) || date[c] >= CORTO_DAL;
function layout(ext) {
  let k = 0; const xs = [], vs = [];
  for (let c = 0; c < NC; c++) {
    const v = soloSanremo ? date[c] >= SANREMO_DAL : ext || visCorto(c);
    xs[c] = v ? k * DX : (k - 0.5) * DX; vs[c] = v ? 1 : 0; if (v) k++;
  }
  return { xs, vs, n: k };
}
let lay = layout(false);
const colX = date.map((_, c) => ({ xf: lay.xs[c], xt: lay.xs[c], vf: lay.vs[c], vt: lay.vs[c], t0: 0, dur: 1 }));
function colXT(c, t) {
  const a = colX[c], k = ease(clamp01((t - a.t0) / a.dur));
  return { x: a.xf + (a.xt - a.xf) * k, v: a.vf + (a.vt - a.vf) * k };
}

/* pavimento: griglia sottile, ricostruita quando l'asse X cambia */
const z0 = -0.5 * DZ, z1 = (NA - 0.5) * DZ;
const gridL = new T.LineSegments(new T.BufferGeometry(), new T.LineBasicMaterial({ color: 0x15232b, transparent: true, opacity: 0.9 }));
const borderL = new T.LineLoop(new T.BufferGeometry(), new T.LineBasicMaterial({ color: 0x24404d }));
const ghost = new T.Points(new T.BufferGeometry(), new T.PointsMaterial({ color: 0x2c4350, size: 2, sizeAttenuation: false }));
const fcols = date.map((d, i) => d >= FESTIVAL.da && d <= FESTIVAL.a ? i : -1).filter(i => i >= 0);
const festP = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ color: 0xe8b04a, transparent: true, opacity: 0.035, depthWrite: false }));
festP.rotation.x = -Math.PI / 2;
const festL = new T.LineLoop(new T.BufferGeometry(), new T.LineBasicMaterial({ color: 0x8a6a2c }));
const festEl = document.createElement("div"); festEl.className = "bz-zone"; festEl.textContent = "Festival";
const festO = new CSS2DObject(festEl);
scene.add(gridL, borderL, ghost);
if (fcols.length) scene.add(festP, festL, festO);
const setPts = (obj, pts) => { obj.geometry.dispose(); obj.geometry = new T.BufferGeometry(); obj.geometry.setAttribute("position", new T.Float32BufferAttribute(pts, 3)); };
function pavimento(t) {
  const cs = date.map((_, c) => colXT(c, t));
  const x0 = -0.5 * DX;
  let x1 = x0; cs.forEach(({ x, v }) => { if (v > 0.001) x1 = Math.max(x1, x + 0.5 * DX * v); });
  const g = [];
  for (let a = 0; a <= NA; a++) g.push(x0, 0, z0 + a * DZ, x1, 0, z0 + a * DZ);
  cs.forEach(({ x, v }) => { if (v > 0.5) g.push(x - 0.5 * DX * v, 0, z0, x - 0.5 * DX * v, 0, z1); });
  setPts(gridL, g);
  setPts(borderL, [x0, 0, z0, x1, 0, z0, x1, 0, z1, x0, 0, z1]);
  const fp = [];
  cs.forEach(({ x, v }, c) => { if (futura(c) && v > 0.3) for (let a = 0; a < NA; a++) fp.push(x, 0.01, a * DZ); });
  setPts(ghost, fp);
  if (fcols.length) {
    const A = cs[fcols[0]], B = cs[fcols[fcols.length - 1]];
    const xa = A.x - 0.5 * DX * A.v, xb = B.x + 0.5 * DX * B.v;
    festP.scale.set(Math.max(xb - xa, 0.001), z1 - z0, 1); festP.position.set((xa + xb) / 2, 0.001, (z0 + z1) / 2);
    setPts(festL, [xa, 0.002, z0, xa, 0.002, z1, xb, 0.002, z1, xb, 0.002, z0]);
    festO.position.set((xa + xb) / 2, 0, z0 - 0.9);
  }
  dateLbl.forEach((o, c) => { o.position.x = cs[c].x; o.element.style.opacity = cs[c].v < 0.05 ? 0 : cs[c].v; });
  oggi.position.x = cs[lastCol].x; oggi.visible = cs[lastCol].v > 0.5;
}

/* linea "oggi" sotto l'ultima rilevazione, pulsante */
const oggi = new T.Mesh(new T.PlaneGeometry(0.9 * DX, NA * DZ), new T.MeshBasicMaterial({ color: 0x5fc8e0, transparent: true, opacity: 0.08, depthWrite: false, blending: T.AdditiveBlending }));
oggi.rotation.x = -Math.PI / 2; oggi.position.set(0, 0.003, CZ);
scene.add(oggi);

/* candele */
const geo = new T.BoxGeometry(1, 1, 1); geo.translate(0, 0.5, 0);
{
  const pos = geo.attributes.position, cols = [];
  for (let i = 0; i < pos.count; i++) { const y = pos.getY(i); const k = 0.12 + 0.68 * Math.pow(y, 1.4) + (y > 0.99 ? 0.1 : 0); cols.push(k, k, k); }
  geo.setAttribute("color", new T.Float32BufferAttribute(cols, 3));
}
const meshes = PIATTAFORME.map((p, pi) => {
  const m = new T.InstancedMesh(geo, new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }), NA * NC);
  m.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const base = new T.Color(p.col);
  for (let i = 0; i < NA * NC; i++) m.setColorAt(i, base);
  m.userData = { pi, base };
  scene.add(m);
  return m;
});

/* etichette */
const artistLbl = artisti.map((a, ai) => {
  const el = document.createElement("div"); el.className = "bz-artist";
  el.innerHTML = R.esc(a.nome) + (a.esordiente ? `<span class="star">*</span>` : "");
  el.onclick = () => setFocus(focus === ai ? null : ai);
  const o = new CSS2DObject(el); o.center.set(1, 0.5); scene.add(o);
  return o;
});
const dateLbl = date.map((d, c) => {
  const el = document.createElement("div");
  el.className = "bz-date" + (c === lastCol ? " now" : futura(c) ? " future" : "") + (d >= FESTIVAL.da && d <= FESTIVAL.a ? " fest" : "");
  const ex = EXTRA.find(e => e.d === d);
  const sp = document.createElement("span"); sp.textContent = ex ? `${dayLabel(d)} · ${ex.nome}` : dayLabel(d);
  el.appendChild(sp);
  const o = new CSS2DObject(el); o.position.set(c * DX, 0, (NA - 0.5) * DZ + 0.6); o.center.set(0.5, 0);
  scene.add(o);
  return o;
});

/* ---------- stato e animazioni ---------- */
const now = () => performance.now();
let rank = ordine(0);
const rowA = artisti.map((_, ai) => ({ from: rank[ai], to: rank[ai], t0: 0, dur: 1 }));
const colA = date.map(() => ({ from: 0, to: 0, t0: 0, dur: 1 }));
const T_START = now() + 250;
const grow = (ai, c) => clamp01((now() - T_START - c * 45 - rank[ai] * 12) / 700);
let focus = null, hover = null, busyUntil = T_START + NC * 45 + NA * 12 + 800;

function rowZ(ai, t) {
  const a = rowA[ai], k = clamp01((t - a.t0) / a.dur);
  return { z: (a.from + (a.to - a.from) * ease(k)) * DZ, lift: Math.sin(Math.PI * k) * 0.5 * (a.from !== a.to ? 1 : 0) };
}
function altezza(c, pi, ai, v, t) {
  const a = colA[c], k = ease(clamp01((t - a.t0) / a.dur));
  return k >= 1 ? hModo(a.to, pi, ai, v) : hModo(a.from, pi, ai, v) * (1 - k) + hModo(a.to, pi, ai, v) * k;
}
let modo = 0;
function cambiaModo(to, ritardo = 35) {
  const t = now();
  colA.forEach((a, c) => { const k = clamp01((t - a.t0) / a.dur); a.from = k < 0.5 ? a.from : a.to; a.to = to; a.t0 = t + c * ritardo; a.dur = 1100; });
  busyUntil = Math.max(busyUntil, t + NC * ritardo + 1200); lineaDirty = true;
}

const M = new T.Matrix4(), Q = new T.Quaternion(), S = new T.Vector3(), P = new T.Vector3();
function aggiorna() {
  const t = now();
  for (let ai = 0; ai < NA; ai++) {
    const { z, lift } = rowZ(ai, t);
    artistLbl[ai].position.set(-0.75 * DX, lift, z);
    for (let c = 0; c < NC; c++) {
      const gc = ease(grow(ai, c)), { x: cx, v: cv } = colXT(c, t);
      for (let pi = 0; pi < 4; pi++) {
        const v = valore[pi][ai][c], i = ai * NC + c;
        if (v == null || v <= 0 || cv < 0.001) { S.set(0, 0, 0); P.set(0, -10, 0); }
        else {
          const h = altezza(c, pi, ai, v, t) * gc * cv;
          S.set(W * cv, Math.abs(h) < 0.0001 ? 0.0001 : h, W * cv);
          P.set(cx + OFF[pi][0] * cv, lift, z + OFF[pi][1]);
        }
        M.compose(P, Q, S); meshes[pi].setMatrixAt(i, M);
      }
    }
  }
  meshes.forEach(m => { m.instanceMatrix.needsUpdate = true; });
  pavimento(t);
}
function coloriFocus() {
  const tmp = new T.Color();
  meshes.forEach(m => {
    for (let ai = 0; ai < NA; ai++) for (let c = 0; c < NC; c++) {
      const i = ai * NC + c;
      tmp.copy(m.userData.base);
      if (focus != null && focus !== ai) tmp.multiplyScalar(0.07);
      if (hover && hover.m === m && hover.i === i) tmp.lerp(new T.Color(1, 1, 1), 0.45);
      m.setColorAt(i, tmp);
    }
    m.instanceColor.needsUpdate = true;
  });
  artistLbl.forEach((o, ai) => {
    o.element.classList.toggle("dim", focus != null && focus !== ai);
    o.element.classList.toggle("focus", focus === ai);
  });
}
function setFocus(ai) {
  const prima = focus; focus = ai; coloriFocus(); lineaDirty = true; salvaStato();
  if (zoomEl.checked) zoomArtista(prima, ai);
}

/* linea dorata della crescita (media dei social) quando un artista è isolato */
/* crescita media rispetto alla prima colonna visibile (cambia con "Solo periodo Sanremo") */
function crescitaVisibile(ai, cols) {
  const basi = PIATTAFORME.map((_, pi) => { for (const c of cols) { const v = valore[pi][ai][c]; if (v) return v; } return null; });
  return cols.map(c => {
    const g = PIATTAFORME.map((_, pi) => { const v = valore[pi][ai][c], f = basi[pi]; return v != null && f ? v / f - 1 : null; }).filter(x => x != null);
    return g.length ? g.reduce((x, y) => x + y, 0) / g.length : null;
  });
}
const ORO = 0xe8b04a;
const linea = new T.Group(); scene.add(linea);
const lineaMat = new T.MeshBasicMaterial({ color: ORO });
const baseMat = new T.LineDashedMaterial({ color: ORO, dashSize: 0.18, gapSize: 0.14, transparent: true, opacity: 0.45 });
const puntiMat = new T.PointsMaterial({ color: 0xffd98a, size: 6, sizeAttenuation: false });
const lineaEl = document.createElement("div"); lineaEl.className = "bz-growth"; lineaEl.style.display = "none";
const lineaLbl = new CSS2DObject(lineaEl); lineaLbl.center.set(0, 0.5);
let lineaDirty = false;
function lineaCrescita(t) {
  linea.children.slice().forEach(o => { linea.remove(o); o.geometry?.dispose(); });
  if (focus == null) { lineaEl.style.display = "none"; return; }
  const ai = focus, { z, lift } = rowZ(ai, t);
  const vis = date.map((_, c) => c).filter(c => !futura(c) && colXT(c, t).v > 0.5);
  const gv = crescitaVisibile(ai, vis), g = []; vis.forEach((c, i) => g[c] = gv[i]);
  const cols = vis.filter(c => g[c] != null);
  if (!cols.length) { lineaEl.style.display = "none"; return; }
  let hmax = 0;
  cols.forEach(c => { PIATTAFORME.forEach((_, pi) => { const v = valore[pi][ai][c]; if (v) hmax = Math.max(hmax, altezza(c, pi, ai, v, t)); }); });
  const y0 = hmax + 0.8 + lift, maxG = Math.max(0.02, ...cols.map(c => Math.abs(g[c]))), amp = 1.8 / maxG;
  const pts = cols.map(c => new T.Vector3(colXT(c, t).x, y0 + g[c] * amp, z));
  const xa = pts[0].x - 0.3, xb = pts[pts.length - 1].x + 0.3;
  const base = new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(xa, y0, z), new T.Vector3(xb, y0, z)]), baseMat);
  base.computeLineDistances(); linea.add(base);
  if (pts.length > 1) {
    const curve = new T.CatmullRomCurve3(pts, false, "centripetal");
    linea.add(new T.Mesh(new T.TubeGeometry(curve, Math.max(16, pts.length * 10), 0.035, 6, false), lineaMat));
  }
  linea.add(new T.Points(new T.BufferGeometry().setFromPoints(pts), puntiMat));
  const last = pts[pts.length - 1], gl = g[cols[cols.length - 1]];
  lineaLbl.position.set(last.x + 0.35, last.y, z);
  lineaEl.style.display = "";
  lineaEl.innerHTML = cols.length > 1
    ? `<b>${R.pct(gl * 100)}</b> crescita media dei social dal ${dayLabel(date[cols[0]])}`
    : `la linea di crescita parte dalla prossima rilevazione`;
}
scene.add(lineaLbl);

/* zoom sull'artista isolato (sempre attivo) */
let camAnim = null, vistaPrima = null;
function animCam(pos, tgt, zoom, dur = 900) {
  camAnim = { p0: camera.position.clone(), t0: controls.target.clone(), z0: camera.zoom, p1: pos, t1: tgt, z1: zoom, ts: now(), dur };
}
function zoomArtista(prima, ai) {
  if (ai == null) {
    if (vistaPrima) { animCam(vistaPrima.pos, vistaPrima.tgt, vistaPrima.zoom); vistaPrima = null; }
    return;
  }
  if (prima == null) {
    if (camera.zoom >= 1.8) return;                     // già abbastanza vicino: niente animazione
    vistaPrima = { pos: camera.position.clone(), tgt: controls.target.clone(), zoom: camera.zoom };
  } else if (!vistaPrima) return;
  const t = now(), xs = date.map((_, c) => c).filter(c => !futura(c) && colXT(c, t).v > 0.5).map(c => colXT(c, t).x);
  const tgt = new T.Vector3((Math.min(...xs) + Math.max(...xs)) / 2 + 1.2, 1.6, rowA[ai].to * DZ);
  const off = camera.position.clone().sub(controls.target);
  const riga = Math.max(...xs) - Math.min(...xs) + 4, zoom = Math.min(2, 2 * halfCur(t) / (riga * 1.15));
  if (prima == null && zoom < camera.zoom * 1.15) { vistaPrima = null; return; }   // la riga non starebbe: niente zoom
  animCam(tgt.clone().add(off), tgt, Math.max(zoom, camera.zoom), 1000);
}

/* scala reale / log: onda che parte da sinistra */
const scaleEl = document.getElementById("scale"), extEl = document.getElementById("ext");
// zoom sull'artista sempre attivo: se in buzz.html si ripristina l'interruttore #zoom, torna a comandarlo lui
const zoomEl = document.getElementById("zoom") || { checked: true };
if (zoomEl.tagName) zoomEl.onchange = () => { if (!zoomEl.checked && vistaPrima) { animCam(vistaPrima.pos, vistaPrima.tgt, vistaPrima.zoom); vistaPrima = null; } salvaStato(); };
const scaleBtn = [...scaleEl.querySelectorAll("button")];
function segnaModo() { scaleBtn.forEach(b => b.classList.toggle("on", Number(b.dataset.v) === modo)); }
scaleBtn.forEach(b => b.onclick = () => {
  const m = Number(b.dataset.v); if (m === modo) return;
  modo = m; segnaModo(); cambiaModo(m); sottotitolo(); salvaStato();
});

/* asse X esteso / corto: le colonne scorrono e si aprono */
let half0 = 0, halfT = 0, ht0 = -1e9, tgF = 0, tgT = 0;
const halfFor = n => Math.max(n * 0.66 + 4, 16);
const targetX = n => (n - 1) * DX / 2 - 1.5;
function halfCur(t) { const k = ease(clamp01((t - ht0) / 1300)); return half0 + (halfT - half0) * k; }
function cambiaAsse() {
  const t = now(); lay = layout(extEl.checked);
  crePrima = cre; cre = calcolaCrescita(lay.vs);
  if (modo === 2) { colA.forEach(a => { a.from = 3; a.to = 2; a.t0 = t; a.dur = 1300; }); }
  colX.forEach((a, c) => { const cur = colXT(c, t); a.xf = cur.x; a.vf = cur.v; a.xt = lay.xs[c]; a.vt = lay.vs[c]; a.t0 = t; a.dur = 1300; });
  half0 = halfCur(t); halfT = halfFor(lay.n); ht0 = t;
  tgF = controls.target.x; tgT = targetX(lay.n);
  busyUntil = Math.max(busyUntil, t + 1400); lineaDirty = true;
  extEl.closest("label").classList.toggle("off", soloSanremo);
  sottotitolo(); salvaStato();
}
extEl.onchange = cambiaAsse;
const sanrEl = document.getElementById("sanr");
sanrEl.onchange = () => { soloSanremo = sanrEl.checked; cambiaAsse(); };

/* ordinamento */
const sortEl = document.getElementById("sort");
const sortLbl = [...document.querySelectorAll(".bz-sort [data-v]")];
function applicaOrdine() {
  const mode = Number(sortEl.value), t = now(), nuovo = ordine(mode);
  sortLbl.forEach(s => s.classList.toggle("on", Number(s.dataset.v) === mode));
  artisti.forEach((_, ai) => {
    const cur = rowZ(ai, t).z / DZ, a = rowA[ai];
    a.from = cur; a.to = nuovo[ai];
    a.t0 = t + nuovo[ai] * 28; a.dur = 900 + Math.abs(a.to - a.from) * 25;
  });
  rank = nuovo;
  busyUntil = Math.max(busyUntil, t + NA * 28 + 900 + NA * 25 + 100);
  salvaStato();
}
sortEl.oninput = applicaOrdine;
sortLbl.forEach(s => s.onclick = () => { sortEl.value = s.dataset.v; applicaOrdine(); });

/* legenda: accende/spegne le piattaforme */
document.getElementById("legend").innerHTML = PIATTAFORME.map((p, pi) =>
  `<button class="bz-chip" data-p="${pi}" style="--c:${p.col}"><i></i>${p.nome} <small>${p.metrica}</small></button>`).join("");
document.querySelectorAll(".bz-chip").forEach(b => b.onclick = () => {
  const m = meshes[b.dataset.p]; m.visible = !m.visible; b.classList.toggle("off", !m.visible); salvaStato();
});

/* le scelte restano quando si ricarica la pagina o si passa tra dati reali e simulati */
const STATO = "bz-buzz-stato";
function salvaStato() {
  try {
    sessionStorage.setItem(STATO, JSON.stringify({
      scala: modo, esteso: extEl.checked, sanremo: sanrEl.checked, ordine: Number(sortEl.value), zoom: zoomEl.checked,
      spenti: meshes.map((m, pi) => m.visible ? null : PIATTAFORME[pi].k).filter(Boolean),
      artista: focus != null ? artisti[focus].id : null,
    }));
  } catch { /* storage non disponibile: pazienza */ }
}
{
  let st = {}; try { st = JSON.parse(sessionStorage.getItem(STATO)) || {}; } catch { }
  modo = st.scala === true ? 1 : [0, 1, 2].includes(st.scala) ? st.scala : 0;
  colA.forEach(a => { a.from = a.to = modo; }); segnaModo();
  if (st.esteso) extEl.checked = true;
  if (st.sanremo) { sanrEl.checked = soloSanremo = true; extEl.closest("label").classList.add("off"); }
  if (st.esteso || st.sanremo) { lay = layout(extEl.checked); colX.forEach((a, c) => { a.xf = a.xt = lay.xs[c]; a.vf = a.vt = lay.vs[c]; }); }
  cre = crePrima = calcolaCrescita(lay.vs);
  if (st.ordine) { sortEl.value = st.ordine; rank = ordine(st.ordine); rowA.forEach((a, ai) => { a.from = a.to = rank[ai]; }); }
  sortLbl.forEach(x => x.classList.toggle("on", Number(x.dataset.v) === Number(sortEl.value)));
  if (st.zoom === false && zoomEl.tagName) zoomEl.checked = false;
  (st.spenti || []).forEach(k => { const pi = PIATTAFORME.findIndex(p => p.k === k); if (pi >= 0) { meshes[pi].visible = false; document.querySelector(`.bz-chip[data-p="${pi}"]`).classList.add("off"); } });
  const fi = artisti.findIndex(a => a.id === st.artista);
  if (fi >= 0) { focus = fi; lineaDirty = true; }
}

function sottotitolo() {

  document.getElementById("sub").textContent =
    `${NA} artisti · ${lastCol + 1} rilevazioni · ${soloSanremo ? "solo periodo Sanremo (dal 9 feb)" : `asse ${extEl.checked ? `esteso, tutte le ${NC} date` : "corto, alcune date intermedie"} fino al Festival`} · ultimo dato ${dayLabel(ultimo)} · ` +
    (modo === 2 ? `crescita %: altezza = crescita dal ${cre.d0 ? dayLabel(cre.d0) : "–"}, stessa scala per tutti i social (il più alto è +${Math.round(cre.gmax * 100)}%), sotto il pavimento chi cala`
      : (modo === 1 ? "scala reale: altezza proporzionale al valore" : "scala logaritmica: più compatta, le differenze grandi si leggono meglio") + " · ogni piattaforma ha la sua scala") +
    " · * esordiente";
}
sottotitolo();
if (demo) {
  const d = document.getElementById("demo"); d.hidden = false;
  d.innerHTML = `Dati simulati fino al Festival, solo per vedere l'effetto <a href="#" id="real">torna ai dati reali</a>`;
  document.getElementById("real").onclick = e => { e.preventDefault(); location.hash = ""; location.reload(); };
}

/* ---------- hover ---------- */
const tip = document.getElementById("tip");
const ray = new T.Raycaster(), mouse = new T.Vector2();
let mouseIn = false, lastMove = { x: 0, y: 0 };
renderer.domElement.addEventListener("pointermove", e => {
  const r = renderer.domElement.getBoundingClientRect();
  mouse.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
  lastMove = { x: e.clientX, y: e.clientY }; mouseIn = true;
});
renderer.domElement.addEventListener("pointerleave", () => { mouseIn = false; setHover(null); });
renderer.domElement.addEventListener("click", () => { if (hover) setFocus(focus === hover.ai ? null : hover.ai); });
function setHover(h) {
  const same = h && hover && h.m === hover.m && h.i === hover.i;
  if (same || (!h && !hover)) return;
  hover = h; coloriFocus();
  if (!h) { tip.classList.remove("on"); renderer.domElement.style.cursor = ""; return; }
  renderer.domElement.style.cursor = "pointer";
  const p = PIATTAFORME[h.pi], a = artisti[h.ai], v = valore[h.pi][h.ai][h.c];
  const f = cre.basi[h.pi]?.[h.ai], d0 = cre.d0;
  const pct = f && d0 && d0 < date[h.c] ? (v - f) / f * 100 : null;
  tip.style.setProperty("--c", p.col);
  tip.innerHTML = `<div class="t-a">${R.esc(a.nome)}</div><div class="t-p">${p.nome} · ${p.metrica}</div>
    <div class="t-v">${R.n(v)}</div>
    <div class="t-m">${dayLabel(date[h.c])}${pct != null ? ` · <span class="${R.cls(pct)}">${R.pct(pct)}</span> dal ${dayLabel(d0)}` : ""}</div>`;
  tip.classList.add("on");
}
function pick() {
  if (!mouseIn) return;
  ray.setFromCamera(mouse, camera);
  const hits = ray.intersectObjects(meshes.filter(m => m.visible), false);
  const h = hits.find(x => x.instanceId != null);
  if (!h) return setHover(null);
  const i = h.instanceId, ai = Math.floor(i / NC), c = i % NC, pi = h.object.userData.pi;
  if (valore[pi][ai][c] == null) return setHover(null);
  setHover({ m: h.object, i, ai, c, pi });
  const r = stage.getBoundingClientRect();
  const x = lastMove.x - r.left, flip = x > r.width - 240;
  tip.style.left = (flip ? x - 250 : x) + "px"; tip.style.top = (lastMove.y - r.top) + "px";
}

/* ---------- vista ---------- */
function inquadra(half) {
  const asp = stage.clientWidth / stage.clientHeight;
  half = Math.max(half, NA * DZ * 0.5 * asp);
  camera.left = -half; camera.right = half; camera.top = half / asp; camera.bottom = -half / asp;
  camera.updateProjectionMatrix();
}
function ridimensiona() {
  const w = stage.clientWidth, h = stage.clientHeight;
  inquadra(halfCur(now()));
  renderer.setSize(w, h); composer.setSize(w, h); labelR.setSize(w, h);
  bloom.resolution.set(w / 2, h / 2);
}
half0 = halfT = halfFor(lay.n);
target0.x = targetX(lay.n);
camera.position.copy(target0).addScaledVector(camDir, 80); controls.target.copy(target0); controls.update();
addEventListener("resize", ridimensiona);
ridimensiona();
controls.saveState();
document.getElementById("reset").onclick = () => {
  const p0 = camera.position.clone(), t0 = controls.target.clone(), z0 = camera.zoom, ts = now();
  target0.x = targetX(lay.n);
  const p1 = target0.clone().addScaledVector(camDir, 80);
  const step = () => {
    const k = ease(clamp01((now() - ts) / 900));
    camera.position.lerpVectors(p0, p1, k); controls.target.lerpVectors(t0, target0, k);
    camera.zoom = z0 + (1 - z0) * k; camera.updateProjectionMatrix();
    if (k < 1) requestAnimationFrame(step);
  };
  step(); vistaPrima = null; setFocus(null);
};

/* ---------- ciclo ---------- */
let bounds = false;
function loop() {
  const t = now();
  if (t < ht0 + 1350) {
    inquadra(halfCur(t));
    const k = ease(clamp01((t - ht0) / 1300)), dx = tgF + (tgT - tgF) * k - controls.target.x;
    controls.target.x += dx; camera.position.x += dx;
  }
  if (camAnim) {
    const k = ease(clamp01((t - camAnim.ts) / camAnim.dur));
    camera.position.lerpVectors(camAnim.p0, camAnim.p1, k); controls.target.lerpVectors(camAnim.t0, camAnim.t1, k);
    camera.zoom = camAnim.z0 + (camAnim.z1 - camAnim.z0) * k; camera.updateProjectionMatrix();
    if (k >= 1) camAnim = null;
  }
  if (focus != null && (t < busyUntil || lineaDirty)) { lineaCrescita(t); lineaDirty = false; }
  else if (focus == null && lineaDirty) { lineaCrescita(t); lineaDirty = false; }
  if (t < busyUntil) { aggiorna(); bounds = false; }
  else if (!bounds) { aggiorna(); meshes.forEach(m => { m.computeBoundingSphere(); m.computeBoundingBox?.(); }); bounds = true; }
  oggi.material.opacity = 0.06 + 0.05 * (0.5 + 0.5 * Math.sin(t / 700));
  controls.update();
  pick();
  composer.render();
  labelR.render(scene, camera);
  requestAnimationFrame(loop);
}
aggiorna();
coloriFocus();
sottotitolo();
loop();

/* ---------- dati simulati (solo anteprima: #demo) ---------- */
function simula() {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const giorni = []; for (let d = "2026-12-12"; d <= FESTIVAL.a; d = addDays(d, 1)) giorni.push(d);
  serie.forEach((ps, pi) => ps.forEach((s, ai) => {
    const v0 = s.length ? s[0][1] : null; if (!v0) return;
    const drift = 0.0004 + rnd() * 0.004 * (pi === 3 ? 2 : 1), boom = rnd() < 0.3 ? 1 + rnd() * 4 : 1;
    let v = v0; const out = [];
    giorni.forEach(d => {
      const fest = d >= FESTIVAL.da ? 0.02 + rnd() * 0.06 * boom : d >= "2027-02-09" ? 0.004 * boom : 0;
      v = v * (1 + drift * (0.4 + rnd()) + fest);
      out.push([d, Math.round(v)]);
    });
    serie[pi][ai] = out;
  }));
}
