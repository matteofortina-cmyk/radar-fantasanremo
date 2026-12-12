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
  const [cfg, post, cit, fol, meta] = await Promise.all([
    get("data/config.json", null), get("data/post.json", []), get("data/citazioni.json", []),
    get("data/follower.json", {}), get("data/meta.json", {}),
  ]);
  return { cfg, post, cit, fol, meta };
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

R.lineChart = s => {
  const W = 1000, H = 300, L = 70, Rm = 18, T = 16, B = 32;
  if (s.length < 2) {
    return `<div class="placeholder">Il grafico si popola dal secondo giorno di rilevazioni. Per ora c'è solo il punto di partenza del ${R.day(s[0]?.[0] || "2026-12-12")}.</div>`;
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
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Andamento follower">${grid}${xl}<path d="${area}" fill="rgba(232,176,74,.10)"/><path d="${path}" fill="none" stroke="#e8b04a" stroke-width="2"/>${dots}</svg>`;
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

R.footer = meta => `<footer>Radar FantaSanremo · Not So Fanta · dati Instagram aggiornati ogni 3 ore · ultimo aggiornamento ${R.date(meta.ultimo_aggiornamento)}. Le menzioni sono rilevate solo nelle didascalie dei post (non storie né commenti).</footer>`;
