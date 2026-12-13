/* Buzz radar 3D · Radar FantaSanremo 2027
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

const DX = 1.0, DZ = 1.0;          // passo della griglia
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
const target0 = new T.Vector3(CX - 1.5, 1.4, CZ + 1);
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

/* pavimento: griglia sottile */
{
  const pts = [];
  const x0 = -0.5 * DX, x1 = (NC - 0.5) * DX, z0 = -0.5 * DZ, z1 = (NA - 0.5) * DZ;
  for (let a = 0; a <= NA; a++) pts.push(x0, 0, z0 + a * DZ, x1, 0, z0 + a * DZ);
  for (let c = 0; c <= NC; c++) pts.push(x0 + c * DX, 0, z0, x0 + c * DX, 0, z1);
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(pts, 3));
  scene.add(new T.LineSegments(g, new T.LineBasicMaterial({ color: 0x15232b, transparent: true, opacity: 0.9 })));
  // bordo più marcato
  const b = new T.BufferGeometry().setFromPoints([[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]].map(([x, z]) => new T.Vector3(x, 0, z)));
  scene.add(new T.Line(b, new T.LineBasicMaterial({ color: 0x24404d })));
  // fascia del Festival
  const fc = date.map((d, i) => d >= FESTIVAL.da && d <= FESTIVAL.a ? i : -1).filter(i => i >= 0);
  if (fc.length) {
    const xa = (fc[0] - 0.5) * DX, xb = (fc[fc.length - 1] + 0.5) * DX;
    const plane = new T.Mesh(new T.PlaneGeometry(xb - xa, z1 - z0), new T.MeshBasicMaterial({ color: 0xe8b04a, transparent: true, opacity: 0.035, depthWrite: false }));
    plane.rotation.x = -Math.PI / 2; plane.position.set((xa + xb) / 2, 0.001, (z0 + z1) / 2);
    scene.add(plane);
    const e = new T.BufferGeometry().setFromPoints([[xa, z0], [xa, z1], [xb, z1], [xb, z0]].map(([x, z]) => new T.Vector3(x, 0.002, z)));
    scene.add(new T.LineLoop(e, new T.LineBasicMaterial({ color: 0x8a6a2c })));
    const el = document.createElement("div"); el.className = "bz-zone"; el.textContent = "Festival";
    const o = new CSS2DObject(el); o.position.set((xa + xb) / 2, 0, z0 - 0.9); scene.add(o);
  }
  // nodi futuri: puntini
  const fp = [];
  for (let c = 0; c < NC; c++) if (futura(c)) for (let a = 0; a < NA; a++) fp.push(c * DX, 0.01, a * DZ);
  if (fp.length) {
    const g2 = new T.BufferGeometry(); g2.setAttribute("position", new T.Float32BufferAttribute(fp, 3));
    scene.add(new T.Points(g2, new T.PointsMaterial({ color: 0x2c4350, size: 2, sizeAttenuation: false })));
  }
}

/* linea "oggi" sotto l'ultima rilevazione, pulsante */
const oggi = new T.Mesh(new T.PlaneGeometry(0.9 * DX, NA * DZ), new T.MeshBasicMaterial({ color: 0x5fc8e0, transparent: true, opacity: 0.08, depthWrite: false, blending: T.AdditiveBlending }));
oggi.rotation.x = -Math.PI / 2; oggi.position.set(lastCol * DX, 0.003, CZ);
scene.add(oggi);

/* candele */
const geo = new T.BoxGeometry(1, 1, 1); geo.translate(0, 0.5, 0);
{
  const pos = geo.attributes.position, cols = [];
  for (let i = 0; i < pos.count; i++) { const y = pos.getY(i); const k = 0.12 + 0.68 * Math.pow(y, 1.4) + (y > 0.99 ? 0.1 : 0); cols.push(k, k, k); }
  geo.setAttribute("color", new T.Float32BufferAttribute(cols, 3));
}
const meshes = PIATTAFORME.map((p, pi) => {
  const m = new T.InstancedMesh(geo, new T.MeshBasicMaterial({ vertexColors: true }), NA * NC);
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
date.forEach((d, c) => {
  const el = document.createElement("div");
  el.className = "bz-date" + (c === lastCol ? " now" : futura(c) ? " future" : "") + (d >= FESTIVAL.da && d <= FESTIVAL.a ? " fest" : "");
  const ex = EXTRA.find(e => e.d === d);
  const sp = document.createElement("span"); sp.textContent = ex ? `${dayLabel(d)} · ${ex.nome}` : dayLabel(d);
  el.appendChild(sp);
  const o = new CSS2DObject(el); o.position.set(c * DX, 0, (NA - 0.5) * DZ + 0.6); o.center.set(0.5, 0);
  scene.add(o);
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
function colT(c, t) { const a = colA[c], k = clamp01((t - a.t0) / a.dur); return a.from + (a.to - a.from) * ease(k); }

const M = new T.Matrix4(), Q = new T.Quaternion(), S = new T.Vector3(), P = new T.Vector3();
function aggiorna() {
  const t = now();
  for (let ai = 0; ai < NA; ai++) {
    const { z, lift } = rowZ(ai, t);
    artistLbl[ai].position.set(-0.75 * DX, lift, z);
    const g = ease(grow(ai, 0));
    for (let c = 0; c < NC; c++) {
      const gc = ease(grow(ai, c)), st = colT(c, t);
      for (let pi = 0; pi < 4; pi++) {
        const v = valore[pi][ai][c], i = ai * NC + c;
        if (v == null || v <= 0) { S.set(0, 0, 0); P.set(0, -10, 0); }
        else {
          const h = (hLog(pi, v) * (1 - st) + hLin(pi, v) * st) * gc;
          S.set(W, Math.max(h, 0.0001), W);
          P.set(c * DX + OFF[pi][0], lift, z + OFF[pi][1]);
        }
        M.compose(P, Q, S); meshes[pi].setMatrixAt(i, M);
      }
    }
    void g;
  }
  meshes.forEach(m => { m.instanceMatrix.needsUpdate = true; });
}
function coloriFocus() {
  const tmp = new T.Color();
  meshes.forEach(m => {
    for (let ai = 0; ai < NA; ai++) for (let c = 0; c < NC; c++) {
      const i = ai * NC + c;
      tmp.copy(m.userData.base);
      if (focus != null && focus !== ai) tmp.multiplyScalar(0.1);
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
function setFocus(ai) { focus = ai; coloriFocus(); }

/* scala reale / log: onda che parte da sinistra */
document.getElementById("scale").onchange = e => {
  const to = e.target.checked ? 1 : 0, t = now();
  colA.forEach((a, c) => { a.from = colT(c, t); a.to = to; a.t0 = t + c * 35; a.dur = 1100; });
  busyUntil = Math.max(busyUntil, t + NC * 35 + 1200);
  sottotitolo();
};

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
}
sortEl.oninput = applicaOrdine;
sortLbl.forEach(s => s.onclick = () => { sortEl.value = s.dataset.v; applicaOrdine(); });
sortLbl.forEach(s => s.classList.toggle("on", Number(s.dataset.v) === 0));

/* legenda: accende/spegne le piattaforme */
document.getElementById("legend").innerHTML = PIATTAFORME.map((p, pi) =>
  `<button class="bz-chip" data-p="${pi}" style="--c:${p.col}"><i></i>${p.nome} <small>${p.metrica}</small></button>`).join("");
document.querySelectorAll(".bz-chip").forEach(b => b.onclick = () => {
  const m = meshes[b.dataset.p]; m.visible = !m.visible; b.classList.toggle("off", !m.visible);
});

function sottotitolo() {
  const reale = document.getElementById("scale").checked;
  document.getElementById("sub").textContent =
    `${NA} artisti · ${lastCol + 1} rilevazioni su ${NC} fino al Festival · ultimo dato ${dayLabel(ultimo)} · ` +
    (reale ? "scala reale: altezza proporzionale al valore" : "scala logaritmica: più compatta, le differenze grandi si leggono meglio") +
    " · ogni piattaforma ha la sua scala · * esordiente";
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
  const [f] = primoUltimo(h.pi, h.ai);
  const s0 = serie[h.pi][h.ai][0];
  const pct = f && s0 && s0[0] < date[h.c] ? (v - f) / f * 100 : null;
  tip.style.setProperty("--c", p.col);
  tip.innerHTML = `<div class="t-a">${R.esc(a.nome)}</div><div class="t-p">${p.nome} · ${p.metrica}</div>
    <div class="t-v">${R.n(v)}</div>
    <div class="t-m">${dayLabel(date[h.c])}${pct != null ? ` · <span class="${R.cls(pct)}">${R.pct(pct)}</span> dal ${dayLabel(s0[0])}` : ""}</div>`;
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
function ridimensiona() {
  const w = stage.clientWidth, h = stage.clientHeight, asp = w / h;
  const half = Math.max(NC * 0.66, (NA * 1.25) * asp / 2);
  camera.left = -half; camera.right = half; camera.top = half / asp; camera.bottom = -half / asp;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h); composer.setSize(w, h); labelR.setSize(w, h);
  bloom.resolution.set(w / 2, h / 2);
}
addEventListener("resize", ridimensiona);
ridimensiona();
controls.saveState();
document.getElementById("reset").onclick = () => {
  const p0 = camera.position.clone(), t0 = controls.target.clone(), z0 = camera.zoom, ts = now();
  const p1 = target0.clone().addScaledVector(camDir, 80);
  const step = () => {
    const k = ease(clamp01((now() - ts) / 900));
    camera.position.lerpVectors(p0, p1, k); controls.target.lerpVectors(t0, target0, k);
    camera.zoom = z0 + (1 - z0) * k; camera.updateProjectionMatrix();
    if (k < 1) requestAnimationFrame(step);
  };
  step(); setFocus(null);
};

/* ---------- ciclo ---------- */
let bounds = false;
function loop() {
  const t = now();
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
