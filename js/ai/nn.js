// =====================================================================
// KÜÇÜK SİNİR AĞI KÜTÜPHANESİ — tanh MLP, ileri/geri yayılım, Adam
// Bağımlılıksız; hem Node'da (eğitim) hem tarayıcıda (çıkarım) çalışır.
// =====================================================================
export class MLP {
  // sizes: [giriş, gizli..., çıkış]; son katman doğrusal
  constructor(sizes, rng = Math.random, outScale = 1) {
    this.sizes = sizes; this.W = []; this.b = [];
    for (let l = 0; l < sizes.length - 1; l++) {
      const n = sizes[l], m = sizes[l + 1], std = (l === sizes.length - 2 ? outScale : 1) * Math.sqrt(1 / n);
      const W = new Float64Array(n * m); for (let i = 0; i < W.length; i++) W[i] = (rng() * 2 - 1) * std * 1.7;
      this.W.push(W); this.b.push(new Float64Array(m));
    }
  }
  forward(x) { // önbellekli ileri geçiş (geri yayılım için)
    const acts = [Float64Array.from(x)];
    for (let l = 0; l < this.W.length; l++) {
      const a = acts[l], n = this.sizes[l], m = this.sizes[l + 1], W = this.W[l], out = new Float64Array(m);
      for (let j = 0; j < m; j++) { let s = this.b[l][j]; for (let i = 0; i < n; i++) s += a[i] * W[i * m + j]; out[j] = l < this.W.length - 1 ? Math.tanh(s) : s; }
      acts.push(out);
    }
    return acts;
  }
  predict(x) { const a = this.forward(x); return a[a.length - 1]; }
  zeroGrad() { return { W: this.W.map(w => new Float64Array(w.length)), b: this.b.map(b => new Float64Array(b.length)) }; }
  backward(acts, dOut, g) { // dOut: kayıp türevi (çıkışa göre); g'ye birikir
    let d = Float64Array.from(dOut);
    for (let l = this.W.length - 1; l >= 0; l--) {
      const a = acts[l], n = this.sizes[l], m = this.sizes[l + 1], W = this.W[l], gW = g.W[l], gb = g.b[l];
      for (let j = 0; j < m; j++) { gb[j] += d[j]; const dj = d[j]; if (dj === 0) continue; for (let i = 0; i < n; i++) gW[i * m + j] += a[i] * dj; }
      if (l > 0) { const nd = new Float64Array(n); for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < m; j++) s += W[i * m + j] * d[j]; nd[i] = s * (1 - a[i] * a[i]); } d = nd; }
    }
  }
  toJSON() { return { sizes: this.sizes, W: this.W.map(w => Array.from(w, v => +v.toFixed(5))), b: this.b.map(b => Array.from(b, v => +v.toFixed(5))) }; }
  static fromJSON(o) { const m = Object.create(MLP.prototype); m.sizes = o.sizes; m.W = o.W.map(w => Float64Array.from(w)); m.b = o.b.map(b => Float64Array.from(b)); return m; }
}

export class Adam {
  constructor(net, lr = 3e-4) { this.net = net; this.lr = lr; this.t = 0; this.m = net.zeroGrad(); this.v = net.zeroGrad(); }
  step(g, scale = 1, clip = 0.5) {
    // küresel gradyan normu kırpma
    let norm = 0; for (const arr of [...g.W, ...g.b]) for (const x of arr) norm += (x * scale) ** 2; norm = Math.sqrt(norm);
    const k = norm > clip ? clip / norm : 1; this.t++;
    const b1 = 0.9, b2 = 0.999, lr = this.lr * Math.sqrt(1 - b2 ** this.t) / (1 - b1 ** this.t);
    const upd = (P, G, M, V) => { for (let i = 0; i < P.length; i++) { const gi = G[i] * scale * k; M[i] = b1 * M[i] + (1 - b1) * gi; V[i] = b2 * V[i] + (1 - b2) * gi * gi; P[i] -= lr * M[i] / (Math.sqrt(V[i]) + 1e-8); } };
    for (let l = 0; l < this.net.W.length; l++) { upd(this.net.W[l], g.W[l], this.m.W[l], this.v.W[l]); upd(this.net.b[l], g.b[l], this.m.b[l], this.v.b[l]); }
  }
}

// maskeli softmax: maske dışı eylemlerin olasılığı 0
export function maskedSoftmax(logits, mask) {
  let mx = -Infinity; for (let i = 0; i < logits.length; i++) if (mask[i]) mx = Math.max(mx, logits[i]);
  const p = new Float64Array(logits.length); let s = 0;
  for (let i = 0; i < logits.length; i++) if (mask[i]) { p[i] = Math.exp(logits[i] - mx); s += p[i]; }
  for (let i = 0; i < p.length; i++) p[i] /= s || 1;
  return p;
}
