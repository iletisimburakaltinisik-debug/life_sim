// =====================================================================
// GRAFİK ÇİZİCİ (canvas; çizgi, yatay çubuk, histogram, gruplu çubuk) + fareyle ipucu
// Koyu tema kategorik paleti sabit sırada kullanılır; ahlak için ıraksak mavi↔kırmızı.
// =====================================================================
export const VIZ = { s1: '#338ced', s2: '#e76624', s3: '#00a888', s4: '#d28e05', s5: '#e24d8b', grid: 'rgba(255,255,255,0.07)', axis: '#8f8778', text: '#efe6d2', text2: '#a89f8c', surface: '#1b1916' };

export class ChartKit {
  constructor() {
    this.hover = {}; this.tipEl = document.getElementById('vizTip'); this.bound = new Set(); this.redraw = {};
  }
  bind(c, redraw) {
    this.redraw[c.id] = redraw;
    if (this.bound.has(c)) return; this.bound.add(c);
    c.addEventListener('mousemove', ev => { const r = c.getBoundingClientRect(); this.hover[c.id] = { x: ev.clientX - r.left, y: ev.clientY - r.top }; this.redraw[c.id]?.(); });
    c.addEventListener('mouseleave', () => { this.hover[c.id] = null; this.redraw[c.id]?.(); this.tip(null); });
  }
  prep(c) {
    const dpr = window.devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight;
    if (!w || !h) return null;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h); g.font = '11px Inter, system-ui, sans-serif'; return { g, w, h };
  }
  tip(html, x, y) {
    const t = this.tipEl; if (!html) { t.style.display = 'none'; return; }
    t.innerHTML = html; t.style.display = 'block';
    const tw = t.offsetWidth, th = t.offsetHeight;
    t.style.left = Math.min(window.innerWidth - tw - 8, x + 14) + 'px'; t.style.top = Math.min(window.innerHeight - th - 8, y + 14) + 'px';
  }
  empty(g, w, h, msg) { g.fillStyle = VIZ.text2; g.textAlign = 'center'; g.fillText(msg, w / 2, h / 2); }
  // Zaman serisi: S = örnek dizisi, series = [{name, v(s), col}]
  line(c, S, series, xl, fmt, opt = {}) {
    const P = this.prep(c); if (!P) return; const { g, w, h } = P;
    if (!S.length) return this.empty(g, w, h, 'Henüz veri yok.');
    let mx = -Infinity, mn = Infinity; for (const s of S) for (const se of series) { const v = se.v(s); if (v > mx) mx = v; if (v < mn) mn = v; }
    if (!isFinite(mx)) return; if (opt.min != null) mn = Math.min(opt.min, mn); else mn = Math.min(0, mn); if (opt.max != null) mx = Math.max(opt.max, mx); if (mx === mn) mx = mn + 1; if (opt.max == null) mx += (mx - mn) * 0.08;
    let lw = 0; for (let k = 0; k <= 4; k++) lw = Math.max(lw, g.measureText(fmt(mn + (mx - mn) * k / 4)).width);
    const L = Math.max(30, Math.ceil(lw) + 10), Rr = series.length > 1 ? 74 : 16, T = 10, B = 20, pw = w - L - Rr, ph = h - T - B;
    const X = i => L + (S.length === 1 ? pw / 2 : i / (S.length - 1) * pw), Y = v => T + ph - (v - mn) / (mx - mn) * ph;
    g.fillStyle = VIZ.text2; g.strokeStyle = VIZ.grid; g.lineWidth = 1;
    for (let k = 0; k <= 4; k++) { const v = mn + (mx - mn) * k / 4, y = Y(v); g.beginPath(); g.moveTo(L, y); g.lineTo(L + pw, y); g.stroke(); g.textAlign = 'right'; g.fillText(fmt(v), L - 6, y + 4); }
    if (opt.zero && mn < 0 && mx > 0) { g.strokeStyle = VIZ.axis; g.beginPath(); g.moveTo(L, Y(0)); g.lineTo(L + pw, Y(0)); g.stroke(); }
    g.fillStyle = VIZ.text2; g.textAlign = 'left'; g.fillText(xl(S[0]), L, h - 5); g.textAlign = 'right'; g.fillText(xl(S[S.length - 1]), L + pw, h - 5);
    const labels = [];
    for (const se of series) {
      g.strokeStyle = se.col; g.lineWidth = 2; g.lineJoin = 'round'; g.beginPath();
      S.forEach((s, i) => { const x = X(i), y = Y(se.v(s)); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke();
      const ly = Y(se.v(S[S.length - 1])); g.fillStyle = se.col; g.beginPath(); g.arc(L + pw, ly, 3, 0, 7); g.fill();
      labels.push({ y: ly, name: se.name });
    }
    if (series.length > 1) { // çakışmayan doğrudan etiketler
      labels.sort((a, b) => a.y - b.y); for (let i = 1; i < labels.length; i++) if (labels[i].y - labels[i - 1].y < 12) labels[i].y = labels[i - 1].y + 12;
      g.fillStyle = VIZ.text; g.textAlign = 'left'; for (const lb of labels) g.fillText(lb.name, L + pw + 8, Math.min(h - B, lb.y) + 4);
    }
    const hv = this.hover[c.id];
    if (hv && hv.x >= L && hv.x <= L + pw) {
      const i = Math.max(0, Math.min(S.length - 1, Math.round((hv.x - L) / pw * (S.length - 1)))), x = X(i);
      g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x, T); g.lineTo(x, T + ph); g.stroke();
      for (const se of series) { g.fillStyle = se.col; g.strokeStyle = VIZ.surface; g.lineWidth = 2; g.beginPath(); g.arc(x, Y(se.v(S[i])), 4.5, 0, 7); g.fill(); g.stroke(); }
      const r = c.getBoundingClientRect();
      this.tip(`<b>${xl(S[i])}</b>` + series.map(se => `<div><i style="background:${se.col}"></i>${se.name}<span>${fmt(se.v(S[i]))}</span></div>`).join(''), r.left + x, r.top + hv.y);
    }
  }
  // Yatay çubuklar: list = [{label, v, sub, col?}]
  hbars(c, list, fmt, diverging, emptyMsg = 'Henüz veri yok.', unit = '') {
    const P = this.prep(c); if (!P) return; const { g, w, h } = P;
    if (!list.length) return this.empty(g, w, h, emptyMsg);
    const L = Math.min(160, w * 0.38), Rr = 62, T = 4, rowH = Math.min(20, (h - T * 2) / list.length), bh = Math.max(4, rowH - 6);
    const mx = Math.max(1e-6, ...list.map(o => Math.abs(o.v))), pw = w - L - Rr, zero = diverging ? L + pw / 2 : L, scale = diverging ? pw / 2 / mx : pw / mx;
    if (diverging) { g.strokeStyle = VIZ.axis; g.beginPath(); g.moveTo(zero, T); g.lineTo(zero, T + rowH * list.length); g.stroke(); }
    const hv = this.hover[c.id]; let hi = -1; if (hv) hi = Math.floor((hv.y - T) / rowH);
    list.forEach((o, i) => {
      const y = T + i * rowH + (rowH - bh) / 2, len = Math.max(1, Math.abs(o.v) * scale), x = o.v >= 0 ? zero : zero - len;
      g.fillStyle = VIZ.text2; g.textAlign = 'right'; const maxCh = Math.floor(L / 6.4); const lab = o.label.length > maxCh ? o.label.slice(0, maxCh - 1) + '…' : o.label; g.fillText(lab, L - 8, y + bh / 2 + 4);
      g.fillStyle = o.col || (diverging ? (o.v >= 0 ? VIZ.s1 : VIZ.s2) : VIZ.s1); g.globalAlpha = hi === i ? 1 : 0.88;
      const rr = Math.min(4, bh / 2, len / 2); g.beginPath();
      if (o.v >= 0) { g.moveTo(x, y); g.lineTo(x + len - rr, y); g.arcTo(x + len, y, x + len, y + rr, rr); g.lineTo(x + len, y + bh - rr); g.arcTo(x + len, y + bh, x + len - rr, y + bh, rr); g.lineTo(x, y + bh); }
      else { g.moveTo(x + len, y); g.lineTo(x + rr, y); g.arcTo(x, y, x, y + rr, rr); g.lineTo(x, y + bh - rr); g.arcTo(x, y + bh, x + rr, y + bh, rr); g.lineTo(x + len, y + bh); }
      g.closePath(); g.fill(); g.globalAlpha = 1;
      g.fillStyle = VIZ.text; g.textAlign = 'left'; g.fillText(fmt(o.v), o.v >= 0 ? x + len + 5 : zero + 5, y + bh / 2 + 4);
    });
    if (hv && hi >= 0 && hi < list.length) { const r = c.getBoundingClientRect(), o = list[hi]; this.tip(`<b>${o.label}</b><div>${fmt(o.v)}${unit}</div>${o.sub ? `<div class="sub">${o.sub}</div>` : ''}`, r.left + hv.x, r.top + hv.y); }
  }
  // Dikey histogram: bins = [{label, v, col}]
  columns(c, bins, fmtV, opt = {}) {
    const P = this.prep(c); if (!P) return; const { g, w, h } = P;
    if (!bins.length) return this.empty(g, w, h, 'Henüz veri yok.');
    const L = 34, Rr = 8, T = 10, B = 22, pw = w - L - Rr, ph = h - T - B, n = bins.length, gap = 2, bw = Math.max(2, pw / n - gap);
    const mx = Math.max(1, ...bins.map(b => b.v));
    g.strokeStyle = VIZ.grid; g.fillStyle = VIZ.text2; g.lineWidth = 1;
    for (let k = 0; k <= 3; k++) { const v = mx * k / 3, y = T + ph - v / mx * ph; g.beginPath(); g.moveTo(L, y); g.lineTo(L + pw, y); g.stroke(); g.textAlign = 'right'; g.fillText(fmtV(v), L - 5, y + 4); }
    const hv = this.hover[c.id]; let hi = -1; if (hv && hv.x >= L) hi = Math.floor((hv.x - L) / (pw / n));
    bins.forEach((b, i) => {
      const x = L + i * (pw / n) + gap / 2, bh = b.v / mx * ph, y = T + ph - bh;
      g.fillStyle = b.col || VIZ.s1; g.globalAlpha = hi === i ? 1 : 0.88;
      const rr = Math.min(4, bw / 2, bh); g.beginPath(); g.moveTo(x, T + ph); g.lineTo(x, y + rr); g.arcTo(x, y, x + rr, y, rr); g.lineTo(x + bw - rr, y); g.arcTo(x + bw, y, x + bw, y + rr, rr); g.lineTo(x + bw, T + ph); g.closePath(); g.fill(); g.globalAlpha = 1;
    });
    g.fillStyle = VIZ.text2; const sparse = bins.filter(b => b.short != null).length < n / 2, step = sparse ? 1 : Math.ceil(n / (pw / 46));
    bins.forEach((b, i) => { if (i % step === 0 && b.short != null) { g.textAlign = 'center'; g.fillText(b.short, L + (i + 0.5) * (pw / n), h - 6); } });
    if (hv && hi >= 0 && hi < n) { const r = c.getBoundingClientRect(), b = bins[hi]; this.tip(`<b>${b.label}</b><div><i style="background:${b.col || VIZ.s1}"></i>${opt.what || 'Değer'}<span>${fmtV(b.v)}</span></div>${b.sub ? `<div class="sub">${b.sub}</div>` : ''}`, r.left + hv.x, r.top + hv.y); }
  }
  // Gruplu sütunlar: groups = [{label, vals:[...]}], series=[{name,col}]
  grouped(c, groups, series, fmtV) {
    const P = this.prep(c); if (!P) return; const { g, w, h } = P;
    if (!groups.length) return this.empty(g, w, h, 'İlk gün tamamlanınca dolacak.');
    const L = 34, Rr = 8, T = 10, B = 22, pw = w - L - Rr, ph = h - T - B, n = groups.length, gw = pw / n, k = series.length, bw = Math.max(2, Math.min(18, (gw - 6) / k - 2));
    const mx = Math.max(1, ...groups.flatMap(gr => gr.vals));
    g.strokeStyle = VIZ.grid; g.fillStyle = VIZ.text2; g.lineWidth = 1;
    for (let q = 0; q <= 3; q++) { const v = mx * q / 3, y = T + ph - v / mx * ph; g.beginPath(); g.moveTo(L, y); g.lineTo(L + pw, y); g.stroke(); g.textAlign = 'right'; g.fillText(fmtV(v), L - 5, y + 4); }
    const hv = this.hover[c.id]; let hi = -1; if (hv && hv.x >= L) hi = Math.floor((hv.x - L) / gw);
    groups.forEach((gr, i) => {
      const x0 = L + i * gw + (gw - (bw + 2) * k) / 2;
      gr.vals.forEach((v, j) => {
        const x = x0 + j * (bw + 2), bh = v / mx * ph, y = T + ph - bh, rr = Math.min(3, bw / 2, bh);
        g.fillStyle = series[j].col; g.globalAlpha = hi === i ? 1 : 0.88;
        g.beginPath(); g.moveTo(x, T + ph); g.lineTo(x, y + rr); g.arcTo(x, y, x + rr, y, rr); g.lineTo(x + bw - rr, y); g.arcTo(x + bw, y, x + bw, y + rr, rr); g.lineTo(x + bw, T + ph); g.closePath(); g.fill(); g.globalAlpha = 1;
      });
    });
    g.fillStyle = VIZ.text2; const step = Math.ceil(n / (pw / 40));
    groups.forEach((gr, i) => { if (i % step === 0) { g.textAlign = 'center'; g.fillText(gr.label, L + (i + 0.5) * gw, h - 6); } });
    if (hv && hi >= 0 && hi < n) { const r = c.getBoundingClientRect(), gr = groups[hi]; this.tip(`<b>${gr.title || gr.label}</b>` + series.map((s, j) => `<div><i style="background:${s.col}"></i>${s.name}<span>${fmtV(gr.vals[j])}</span></div>`).join(''), r.left + hv.x, r.top + hv.y); }
  }
}
