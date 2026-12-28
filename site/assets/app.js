/* Radar FantaSanremo - logica condivisa tra le pagine */
const R = {};

/* I dati si leggono direttamente dal repository GitHub (sempre aggiornati senza ripubblicare il sito).
   Se GitHub non risponde, si usano le copie pubblicate con il sito. */
R.DATA_REMOTE = "https://raw.githubusercontent.com/matteofortina-cmyk/radar-fantasanremo/main/site/data/";
R.load = async () => {
  const tryFetch = async url => { try { const r = await fetch(url, { cache: "no-store" }); return r.ok ? await r.json() : undefined; } catch { return undefined; } };
  const get = async (p, fallback) => {
    const name = p.replace("data/", "");
    const remote = location.protocol.startsWith("http") && !location.hostname.match(/^(localhost|127\.)/) ? await tryFetch(R.DATA_REMOTE + name) : undefined;
    return remote ?? (await tryFetch(p + "?v=" + Date.now())) ?? fallback;
  };
  const [cfg, post, cit, fol, meta, soc, quo, sto, x] = await Promise.all([
    get("data/config.json", null), get("data/post.json", []), get("data/citazioni.json", []),
    get("data/follower.json", {}), get("data/meta.json", {}), get("data/social.json", {}),
    get("data/quote.json", {}), get("data/storie.json", { fili: [] }), get("data/x.json", {}),
  ]);
  return { cfg, post, cit, fol, meta, soc, quo, sto, x };
};

R.esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
R.n = v => v == null ? "–" : Number(v).toLocaleString("it-IT");
R.compact = v => {
  if (v == null) return "–";
  if (v >= 1e6) return (v / 1e6).toLocaleString("it-IT", { maximumFractionDigits: 2 }) + " Mln";
  if (v >= 1e4) return (v / 1e3).toLocaleString("it-IT", { maximumFractionDigits: 1 }) + "k";
  return R.n(v);
};
R.pct = v => v == null ? "–" : (v > 0 ? "+" : "") + v.toLocaleString("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + "%";
R.signed = v => v == null ? "–" : (v > 0 ? "+" : "") + R.n(v);
R.cls = v => v == null || v === 0 ? "flat" : v > 0 ? "up" : "down";
R.date = iso => iso ? new Date(iso).toLocaleString("it-IT", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" }) : "–";
R.day = d => new Date(d + "T12:00:00").toLocaleDateString("it-IT", { day: "2-digit", month: "short" });
R.highlight = (text, rx) => R.esc(text).replace(rx, m => `<mark>${m}</mark>`);
R.RX_FANTA = /fanta[\s_\-]?sanremo/gi;

/* serie storica di un artista: somma degli account per giorno */
R.series = (artist, fol) => {
  const byDay = {};
  for (const acc of artist.account) {
    for (const [d, f] of (fol[acc.ig] || [])) {
      if (f == null) continue;
      byDay[d] = byDay[d] || { tot: 0, n: 0 };
      byDay[d].tot += f; byDay[d].n += 1;
    }
  }
  return Object.keys(byDay).sort()
    .filter(d => byDay[d].n === artist.account.length)
    .map(d => [d, byDay[d].tot]);
};

R.stats = (artist, fol) => {
  const s = R.series(artist, fol);
  if (!s.length) return { base: null, now: null, delta: null, pct: null, s };
  const base = s[0][1], now = s[s.length - 1][1];
  const delta = s.length > 1 ? now - base : null;
  return { base, now, delta, pct: delta == null ? null : (delta / base) * 100, s, baseDay: s[0][0], nowDay: s[s.length - 1][0] };
};

R.sparkline = (s, w = 96, h = 26) => {
  if (s.length < 2) return `<span class="flat" style="font-size:12px">in attesa</span>`;
  const vals = s.map(x => x[1]), min = Math.min(...vals), max = Math.max(...vals), span = max - min || 1;
  const pts = vals.map((v, i) => `${(i / (vals.length - 1) * (w - 4) + 2).toFixed(1)},${(h - 3 - (v - min) / span * (h - 6)).toFixed(1)}`).join(" ");
  const col = vals[vals.length - 1] >= vals[0] ? "var(--up)" : "var(--down)";
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="${col}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
};

R.lineChart = (s, opts = {}) => {
  const W = 1000, H = 300, L = 70, Rm = 18, T = 16, B = 32;
  if (s.length < 2) {
    return `<div class="placeholder">Il grafico si popola dal secondo giorno di rilevazioni. ${s.length ? `Per ora c'è solo il punto di partenza del ${R.day(s[0][0])}.` : (opts.vuoto || "")}</div>`;
  }
  const vals = s.map(x => x[1]); let min = Math.min(...vals), max = Math.max(...vals);
  const pad = (max - min) * 0.12 || max * 0.01; min -= pad; max += pad;
  const x = i => L + i / (s.length - 1) * (W - L - Rm);
  const y = v => T + (1 - (v - min) / (max - min)) * (H - T - B);
  const ticks = [0, 0.5, 1].map(t => min + t * (max - min));
  const grid = ticks.map(v => `<line x1="${L}" x2="${W - Rm}" y1="${y(v)}" y2="${y(v)}" stroke="#2a2a2a"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" fill="#9a978f" font-size="11">${R.compact(Math.round(v))}</text>`).join("");
  const step = Math.max(1, Math.ceil(s.length / 6));
  const xl = s.map((p, i) => (i % step === 0 || i === s.length - 1) ? `<text x="${x(i)}" y="${H - 8}" text-anchor="middle" fill="#9a978f" font-size="11">${R.day(p[0])}</text>` : "").join("");
  const path = s.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p[1]).toFixed(1)}`).join(" ");
  const area = `${path} L${x(s.length - 1).toFixed(1)},${H - B} L${L},${H - B} Z`;
  const dots = s.map((p, i) => `<circle cx="${x(i)}" cy="${y(p[1])}" r="3" fill="#e8b04a"><title>${R.day(p[0])}: ${R.n(p[1])}</title></circle>`).join("");
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${opts.label || "Andamento follower"}">${grid}${xl}<path d="${area}" fill="rgba(232,176,74,.10)"/><path d="${path}" fill="none" stroke="#e8b04a" stroke-width="2"/>${dots}</svg>`;
};

R.postItem = (p, artistsById, opts = {}) => {
  const names = (p.artisti || [p.artista]).map(id => artistsById[id]).filter(Boolean);
  const tags = names.map(a => `<a class="tag acc" href="artista.html?id=${a.id}">${R.esc(a.nome)}</a>`).join(" ");
  const who = opts.official ? `<b>@fantasanremo</b>` : `<b>${R.esc(names[0]?.nome || p.ig)}</b> <span>@${R.esc(p.ig)}</span>`;
  const removed = p.rimosso ? `<span class="tag">rimosso</span>` : "";
  return `<div class="item ${p.rimosso ? "removed" : ""}">
    <div class="meta">${who}<span>·</span><span>${R.date(p.timestamp)}</span><span>·</span><span>❤ ${R.compact(p.like_count)}</span><span>💬 ${R.compact(p.comments_count)}</span>${opts.official ? tags : ""}${removed}
      <a class="open" href="${R.esc(p.permalink)}" target="_blank" rel="noopener">Apri su Instagram ↗</a></div>
    <div class="caption">${R.highlight(p.caption || "", opts.official ? R.nameRx(names) : R.RX_FANTA)}</div>
  </div>`;
};

R.nameRx = names => {
  const words = names.flatMap(a => a.parole.map(w => w.replace(/^#/, ""))).filter(Boolean)
    .map(w => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return words.length ? new RegExp(words.join("|"), "gi") : /$^/;
};

/* ---- Storie Instagram inserite a mano (pagina admin-storie.html) ----
   storie.json: { fili: [{ id, artista, titolo, tipo, nota, inserito, immagini: [{ file, data, didascalia }] }] }
   Un "filo" raccoglie una o più storie collegate (es. sondaggio + esito). Le immagini stanno in data/storie/. */
R.STORIE_TIPI = { menzione: "Menzione", promessa: "Promessa di bonus", sondaggio: "Sondaggio", altro: "Altro" };
R.storiaSrc = file => {
  if (/^(https?:|data:)/.test(file)) return file;
  const remote = location.protocol.startsWith("http") && !location.hostname.match(/^(localhost|127\.)/);
  return (remote ? R.DATA_REMOTE : "data/") + file;
};
R.filoGiorni = f => f.immagini.map(i => i.data).filter(Boolean).sort();
R.fili = (sto, artista) => (sto?.fili || []).filter(f => !artista || f.artista === artista)
  .sort((x, y) => (R.filoGiorni(y).at(-1) || "").localeCompare(R.filoGiorni(x).at(-1) || "") || (y.inserito || "").localeCompare(x.inserito || ""));
R.filoItem = (f, artistsById, opts = {}) => {
  const a = artistsById[f.artista];
  const g = R.filoGiorni(f);
  const quando = !g.length ? "" : g[0] === g.at(-1) ? R.day(g[0]) : `${R.day(g[0])} → ${R.day(g.at(-1))}`;
  const who = opts.artista ? "" : `<b>${R.esc(a?.nome || f.artista)}</b>${a ? ` <a class="tag acc" href="artista.html?id=${a.id}">pagina artista</a>` : ""}<span>·</span>`;
  const n = f.immagini.length;
  return `<div class="item filo">
    <div class="meta">${who}<span>${quando}</span><span>·</span><span>${n} ${n === 1 ? "storia" : "storie"}</span>${f.tipo ? `<span class="tag${f.tipo === "promessa" ? " acc" : ""}">${R.esc(R.STORIE_TIPI[f.tipo] || f.tipo)}</span>` : ""}</div>
    ${f.titolo ? `<div class="filo-tit">${R.esc(f.titolo)}</div>` : ""}
    ${f.nota ? `<div class="caption">${R.esc(f.nota)}</div>` : ""}
    <div class="strip">${f.immagini.map((im, i) => `
      <button class="shot" data-filo="${R.esc(f.id)}" data-i="${i}" aria-label="Apri storia ${i + 1}">
        <img src="${R.esc(R.storiaSrc(im.file))}" alt="Storia di ${R.esc(a?.nome || "")} del ${R.esc(im.data || "")}" loading="lazy">
        <span class="shot-cap">${n > 1 ? `<b>${i + 1}/${n}</b> ` : ""}${im.data ? R.day(im.data) : ""}${im.didascalia ? " · " + R.esc(im.didascalia) : ""}</span>
      </button>`).join("")}</div>
  </div>`;
};
/* visore a tutto schermo: frecce, tastiera, swipe */
R.visore = sto => {
  if (R._visore) return;
  R._visore = true;
  const box = document.createElement("div");
  box.className = "lb"; box.hidden = true;
  box.innerHTML = `<button class="lb-x" aria-label="Chiudi">×</button><button class="lb-p" aria-label="Precedente">‹</button>
    <figure><img alt=""><figcaption></figcaption></figure><button class="lb-n" aria-label="Successiva">›</button>`;
  document.body.appendChild(box);
  let filo = null, i = 0;
  const show = () => {
    const im = filo.immagini[i], n = filo.immagini.length;
    box.querySelector("img").src = R.storiaSrc(im.file);
    box.querySelector("figcaption").innerHTML = `${n > 1 ? `<b>${i + 1}/${n}</b> · ` : ""}${im.data ? R.day(im.data) : ""}${im.didascalia ? " · " + R.esc(im.didascalia) : ""}${filo.titolo ? `<br><span>${R.esc(filo.titolo)}</span>` : ""}`;
    box.querySelector(".lb-p").style.visibility = i > 0 ? "visible" : "hidden";
    box.querySelector(".lb-n").style.visibility = i < n - 1 ? "visible" : "hidden";
  };
  const go = d => { const j = i + d; if (filo && j >= 0 && j < filo.immagini.length) { i = j; show(); } };
  const close = () => { box.hidden = true; document.body.style.overflow = ""; };
  document.addEventListener("click", e => {
    const b = e.target.closest(".shot");
    if (!b) return;
    filo = (sto?.fili || []).find(f => f.id === b.dataset.filo); i = +b.dataset.i;
    if (!filo) return;
    box.hidden = false; document.body.style.overflow = "hidden"; show();
  });
  box.querySelector(".lb-x").onclick = close;
  box.querySelector(".lb-p").onclick = () => go(-1);
  box.querySelector(".lb-n").onclick = () => go(1);
  box.onclick = e => { if (e.target === box) close(); };
  document.addEventListener("keydown", e => { if (box.hidden) return; if (e.key === "Escape") close(); if (e.key === "ArrowLeft") go(-1); if (e.key === "ArrowRight") go(1); });
  let x0 = null;
  box.addEventListener("touchstart", e => x0 = e.touches[0].clientX, { passive: true });
  box.addEventListener("touchend", e => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1); x0 = null; });
};

R.footer = meta => `<footer>Radar FantaSanremo · Not So Fanta · dati Instagram aggiornati ogni 3 ore · ultimo aggiornamento ${R.date(meta.ultimo_aggiornamento)}. Le menzioni nei post sono rilevate in automatico dalle didascalie; le storie e le menzioni su X sono inserite a mano.</footer>`;

/* ---- Altri social (Spotify, YouTube, TikTok, …) ----
   In config.json ogni artista può avere "profili": { "spotify": "<link>", "youtube": "<link>", ... }.
   I numeri arrivano da social.json: { "<piattaforma>": { "<id artista>": [[data, valore], ...] } }. */
R.ICONS = {
  instagram: `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="17.3" cy="6.7" r="1.2" fill="currentColor"/></svg>`,
  spotify: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="currentColor"/><path d="M6.8 9.3c3.6-1.1 7.6-.8 10.6.9M7.4 12.4c3-.9 6.3-.6 8.8.8M7.9 15.3c2.4-.7 4.9-.5 6.9.6" fill="none" stroke="#111" stroke-width="1.7" stroke-linecap="round"/></svg>`,
  youtube: `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="4" fill="currentColor"/><path d="M10 9v6l5.2-3z" fill="#111"/></svg>`,
  tiktok: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3v11.5a3.5 3.5 0 1 1-3.5-3.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M14 3c.4 2.6 2.2 4.4 5 4.6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>`,
  x: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4l16 16M20 4L4 20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>`,
  link: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`,
};
R.PIATTAFORME = {
  instagram: { nome: "Instagram", metrica: "follower", colore: "#e1306c" },
  spotify: { nome: "Spotify", metrica: "ascoltatori mensili", colore: "#1ed760" },
  youtube: { nome: "YouTube", metrica: "iscritti", colore: "#ff3d3d" },
  tiktok: { nome: "TikTok", metrica: "follower", colore: "#f2f0eb" },
};
/* ---- X (ex Twitter), letto a mano ----
   x.json: { aggiornato, account: { "<id>": [{ handle, etichetta, follower }] }, menzioni: [{ id, artista, handle, data, testo, contesto, like, tipo (diretta|indiretta) }] }
   Resta fuori da PIATTAFORME: non ha una serie storica, quindi non entra in crescita, posizioni e Skyline. */
R.xRows = (x, id) => (x?.account?.[id] || []).map(acc => `<a class="soc" href="https://x.com/${R.esc(acc.handle)}" target="_blank" rel="noopener" style="--c:var(--ink)">
    <span class="soc-ico">${R.ICONS.x}</span>
    <span class="soc-name">X${acc.etichetta ? " " + R.esc(acc.etichetta) : ""} <span class="soc-handle">@${R.esc(acc.handle)}</span></span>
    <span class="soc-val" title="Letto a mano il ${R.day(x.aggiornato)}"><b>${R.compact(acc.follower)}</b> follower</span><span class="soc-go">↗</span></a>`).join("");
R.xMenzioni = (x, id) => (x?.menzioni || []).filter(m => !id || m.artista === id).sort((a, b) => b.data.localeCompare(a.data));
R.xItem = (m, artistsById) => `<div class="item">
    <div class="meta">${artistsById?.[m.artista] ? `<b>${R.esc(artistsById[m.artista].nome)}</b> <span>@${R.esc(m.handle)}</span> <a class="tag acc" href="artista.html?id=${m.artista}">pagina artista</a>` : `<b>@${R.esc(m.handle)}</b>`}<span>·</span><span>${R.day(m.data)}</span><span>·</span><span>❤ ${R.compact(m.like)}</span>${m.tipo === "indiretta" ? `<span class="tag" title="Parla del gioco senza nominarlo">Indiretta</span>` : ""}
      <a class="open" href="https://x.com/${R.esc(m.handle)}/status/${R.esc(m.id)}" target="_blank" rel="noopener">Apri su X ↗</a></div>
    <div class="caption">${R.highlight(m.testo, R.RX_FANTA)}</div>
    ${m.contesto ? `<div class="sub">${R.esc(m.contesto)}</div>` : ""}
  </div>`;
/* testo breve da mostrare accanto all'icona, ricavato dal link */
R.handle = (tipo, url) => {
  const u = String(url || "");
  if (/\/channel\//.test(u)) return "canale";
  const m = u.match(/(?:youtube\.com|tiktok\.com|instagram\.com)\/(@?[\w.\-]+)/i);
  if (m) return m[1].startsWith("@") ? m[1] : "@" + m[1];
  if (tipo === "spotify") return "profilo artista";
  return u.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
};
R.socialSeries = (soc, tipo, id) => (soc?.[tipo]?.[id] || []).filter(r => r[1] != null);
R.socialRow = ({ tipo, url, etichetta, valore, delta, pct }) => {
  const p = R.PIATTAFORME[tipo] || { nome: tipo, metrica: "" };
  const num = valore == null
    ? `<span class="soc-val flat">dato in arrivo</span>`
    : `<span class="soc-val"><b>${R.compact(valore)}</b> ${p.metrica}${pct != null ? ` <span class="${R.cls(pct)}">${R.pct(pct)}</span>` : ""}</span>`;
  return `<a class="soc" href="${R.esc(url)}" target="_blank" rel="noopener" style="--c:${p.colore || "var(--mute)"}">
    <span class="soc-ico">${R.ICONS[tipo] || R.ICONS.link}</span>
    <span class="soc-name">${R.esc(p.nome)}${etichetta ? " " + R.esc(etichetta) : ""} <span class="soc-handle">${R.esc(R.handle(tipo, url))}</span></span>
    ${num}<span class="soc-go">↗</span></a>`;
};

/* ---- Navigazione tra le schede ---- */
R.SCHEDE = [["index.html", "Radar"], ["buzz.html", "Skyline 3D"], ["quote.html", "Quote"], ["artisti.html", "Artisti"]];
R.nav = cur => `<nav class="nav">${R.SCHEDE.map(([h, t]) => `<a href="${h}"${h === cur ? ` class="on"` : ""}>${t}</a>`).join("")}</nav>`;

/* ---- Crescita social di tutti gli artisti (per il box centrale della pagina artista) ---- */
R.crescita = (cfg, fol, soc) => {
  const out = {};
  const calc = s => {
    if (!s.length) return null;
    const v0 = s[0][1], v1 = s[s.length - 1][1], last = s[s.length - 1][0];
    const lim = new Date(new Date(last + "T12:00:00") - 7 * 864e5).toISOString().slice(0, 10);
    const p7 = s.find(r => r[0] >= lim) || s[0];
    return { v0, v1, d0: s[0][0], d1: last, delta: s.length > 1 ? v1 - v0 : null, pct: s.length > 1 && v0 ? (v1 - v0) / v0 * 100 : null,
      d7: s[0][0] < lim ? v1 - p7[1] : null };
  };
  for (const tipo of Object.keys(R.PIATTAFORME)) {
    out[tipo] = {};
    for (const a of cfg.artisti) out[tipo][a.id] = calc(tipo === "instagram" ? R.series(a, fol) : R.socialSeries(soc, tipo, a.id));
  }
  return out;
};
R.socialRecap = (cr, id, n) => {
  const righe = Object.keys(R.PIATTAFORME).map(tipo => {
    const c = cr[tipo]?.[id];
    if (!c) return "";
    const p = R.PIATTAFORME[tipo];
    const tutti = Object.values(cr[tipo]).filter(x => x?.pct != null).map(x => x.pct);
    const pos = c.pct == null ? null : tutti.filter(x => x > c.pct).length + 1;
    return `<div class="rc" style="--c:${p.colore}">
      <span class="soc-ico">${R.ICONS[tipo]}</span>
      <div class="rc-main"><b class="${R.cls(c.delta)}">${R.signed(c.delta)}</b> <span>${p.metrica}</span>
        <div class="rc-sub">${c.d7 != null ? `ultimi 7 giorni ${R.signed(c.d7)}` : `dal ${R.day(c.d0)}`}</div></div>
      <div class="rc-r"><b class="${R.cls(c.pct)}">${R.pct(c.pct)}</b><div class="rc-sub">${pos ? `${pos}° su ${tutti.length}` : "in attesa"}</div></div>
    </div>`;
  }).join("");
  const pcts = Object.keys(R.PIATTAFORME).map(t => cr[t]?.[id]?.pct).filter(x => x != null);
  const media = pcts.length ? Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length * 10) / 10 || 0 : null;
  const medie = Object.keys(cr.instagram).map(aid => {
    const v = Object.keys(R.PIATTAFORME).map(t => cr[t]?.[aid]?.pct).filter(x => x != null);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  }).filter(x => x != null);
  const pos = media == null ? null : medie.filter(x => x > media).length + 1;
  return `<div class="recap">
    <div class="odds-top">
      <div><div class="label">Crescita media social</div><div class="num-big ${R.cls(media)}">${R.pct(media)}</div><div class="sub">media delle piattaforme dal 12 dic</div></div>
      <div class="odds-pos"><div class="label">Posizione</div><div class="num-big">${pos ? pos + "°" : "–"}</div><div class="sub">su ${medie.length || n}</div></div>
    </div>
    <div class="rc-list">${righe}</div>
    <div class="odds-src">Variazione dalla prima rilevazione · posizione = classifica per crescita % tra i 25 Big</div>
  </div>`;
};

/* ---- Quote (data/quote.json, letto dai siti dei bookmaker a giri) ----
   I bookmaker compaiono solo con la sigla. "riferimento" in quote.json: data fissa oppure "precedente". La rilevazione di riferimento non si mostra:
   serve solo per le frecce (verde giù = quota scesa = più probabile, rossa su = meno probabile).
   Media = media delle quote; posizione = classifica per quota media (più bassa = più probabile). */
R.quoteMedia = q => { const v = Object.values(q || {}).filter(x => x > 0); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
R.quota = v => v == null ? "–" : Number(v).toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
R.freccia = (ora, rif, giorno) => {
  if (ora == null || rif == null || Math.abs(ora - rif) < 0.005) return "";
  const giu = ora < rif;
  return `<span class="trend ${giu ? "t-down" : "t-up"}" title="${giu ? "Quota scesa" : "Quota salita"} rispetto al ${R.day(giorno)} (${R.quota(rif)}): ${giu ? "più" : "meno"} probabile">${giu ? "↓" : "↑"}</span>`;
};
R.qRil = quo => {
  const ril = quo?.rilevazioni || [];
  const last = ril[ril.length - 1];
  // riferimento per le frecce: una data fissa (es. "2026-12-13") oppure "precedente" = il giro prima dell'ultimo
  const rif = quo?.riferimento === "precedente" ? ril[ril.length - 2] : ril.find(r => r.data === quo.riferimento) || ril[0];
  return { last, rif: rif !== last ? rif : null };
};
R.qInfo = (quo, mercato, id) => {
  const { last, rif } = R.qRil(quo);
  const tab = last?.quote?.[mercato];
  const q = tab?.[id];
  if (!q) return null;
  const q0 = rif?.quote?.[mercato]?.[id] || {};
  const media = R.quoteMedia(q), media0 = rif ? R.quoteMedia(q0) : null;
  const medie = Object.values(tab).map(R.quoteMedia).filter(x => x != null);
  const pos = medie.filter(x => x < media - 1e-9).length + 1;
  const pari = medie.filter(x => Math.abs(x - media) < 1e-9).length > 1;
  return { q, q0, media, media0, pos, pari, n: medie.length, last, rif };
};
R.qProb = m => m ? (100 / m).toLocaleString("it-IT", { maximumFractionDigits: 1 }) + "%" : "–";
/* box quote: stesso box nella scheda Artisti e a destra nella pagina artista */
R.quoteBox = (quo, cfg, a, opts = {}) => {
  const v = R.qInfo(quo, "vincente", a.id);
  const testa = opts.testa ? `<a class="qb-head" href="artista.html?id=${a.id}">
      <div><div class="qb-nome">${R.esc(a.nome)}${a.esordiente ? `<span class="star">*</span>` : ""}</div><div class="artist-song">«${R.esc(a.brano)}»</div></div>
      <span class="soc-go">↗</span></a>` : "";
  if (!v) return `<div class="qbox">${testa}<div class="label">Quote vincente</div><div class="empty" style="padding:14px 0">Quote non ancora disponibili.</div></div>`;
  const giorno = v.rif?.data;
  const vals = Object.values(v.q), best = Math.min(...vals) === Math.max(...vals) ? null : Math.max(...vals);
  const tiles = (quo.bookmaker || []).filter(b => v.q[b] != null).map(b =>
    `<div class="qt${v.q[b] === best ? " best" : ""}"><span>${R.esc(b)}</span><b>${R.quota(v.q[b])}</b>${R.freccia(v.q[b], v.q0[b], giorno) || `<i class="trend"></i>`}</div>`).join("");
  const nomi = Object.fromEntries(cfg.artisti.map(x => [x.id, x.nome]));
  const pills = [];
  const pod = R.qInfo(quo, "podio", a.id);
  if (pod) pills.push(`<span class="pill" title="Quota media per piazzarsi tra i primi 3">Podio <b>${R.quota(pod.media)}</b>${R.freccia(pod.media, pod.media0, giorno)}</span>`);
  const ult = R.qInfo(quo, "ultimo", a.id);
  if (ult) pills.push(`<span class="pill" title="Quota per arrivare ultimo (${Object.keys(ult.q).join(", ")})">Ultimo <b>${R.quota(ult.media)}</b>${R.freccia(ult.media, ult.media0, giorno)}</span>`);
  for (const t of v.last.testa_a_testa || []) {
    if (t.a !== a.id && t.b !== a.id) continue;
    const io = t.a === a.id, altro = io ? t.b : t.a;
    pills.push(`<span class="pill" title="Testa a testa (${R.esc(t.bk)}): chi arriva più in alto in classifica">T/T vs ${R.esc(nomi[altro] || altro)} <b>${R.quota(io ? t.qa : t.qb)}</b> <small>${R.esc(t.bk)}</small></span>`);
  }
  return `<div class="qbox">${testa}
    <div class="odds-top">
      <div><div class="label">Quota media vincente</div><div class="num-big">${R.quota(v.media)}${R.freccia(v.media, v.media0, giorno)}</div><div class="sub">probabilità implicita ${R.qProb(v.media)}</div></div>
      <div class="odds-pos"><div class="label">Favorito</div><div class="num-big">${v.pos}°${v.pari ? `<small>a pari</small>` : ""}</div><div class="sub">su ${v.n}</div></div>
    </div>
    <div class="qtiles">${tiles}</div>
    ${pills.length ? `<div class="pills">${pills.join("")}</div>` : ""}
    ${opts.fonte === false ? "" : `<div class="odds-src">Quote del ${R.day(v.last.data)}${v.last.ora ? `, ore ${R.esc(v.last.ora)}` : ""}${v.rif ? ` · frecce rispetto al ${R.day(v.rif.data)}` : ""}</div>`}
  </div>`;
};
