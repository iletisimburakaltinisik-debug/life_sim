// =====================================================================
// UZAMSAL SES — her ses kameraya göre konumlanır (PannerNode, HRTF),
// uzaklıkla kısılır ve tizleri düşer (hava yutumu), bina arkasında boğuklaşır
// (örtme ışını). Ortam yankısı: kod içinde üretilen dürtü yanıtları (açık
// arazi, köy, orman, maden) kamera konumuna göre yumuşakça karışır.
// Ses havuzu: eş zamanlı ses sınırı, öncelik, tür başına sınır, sanallaştırma.
// =====================================================================
import { toCell, idx } from '../core/constants.js';
export const ENVS = { open: { dur: 0.7, pow: 4, dark: 0.15, early: 0, wet: 0.08 }, village: { dur: 1.3, pow: 3, dark: 0.3, early: 1, wet: 0.16 }, forest: { dur: 2.1, pow: 2.4, dark: 0.6, early: 0, wet: 0.2 }, mine: { dur: 2.8, pow: 1.8, dark: 0.45, early: 1, wet: 0.3 } };
export function makeIR(ctx, E) {
  const sr = ctx.sampleRate, len = Math.floor(sr * E.dur), b = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch); let lp = 0;
    for (let i = 0; i < len; i++) { const t = i / len, n = Math.random() * 2 - 1; lp = lp + (n - lp) * (1 - E.dark * 0.9); d[i] = lp * Math.pow(1 - t, E.pow); }
    if (E.early) for (let k = 0; k < 6; k++) { const at = Math.floor(sr * (0.008 + Math.random() * 0.045)); if (at < len) d[at] += (Math.random() < 0.5 ? -1 : 1) * (0.6 - k * 0.07); }
  }
  return b;
}
const LIMIT = { step: 6, land: 8, voice: 5, swing: 4, crackle: 4, animal: 3 };
export class Spatial {
  constructor(ctx, dest, { hrtf = true, reverb = true, max = 32 } = {}) {
    this.ctx = ctx; this.dest = dest; this.hrtf = hrtf; this.max = max; this.active = []; this.dropped = 0; this.L = { x: 0, y: 0, z: 0 }; this.world = null;
    this.revIn = ctx.createGain(); this.env = {}; this.envW = { open: 1, village: 0, forest: 0, mine: 0 };
    if (reverb) for (const k in ENVS) { const c = ctx.createConvolver(); c.buffer = makeIR(ctx, ENVS[k]); const g = ctx.createGain(); g.gain.value = k === 'open' ? ENVS[k].wet : 0; this.revIn.connect(c); c.connect(g); g.connect(dest); this.env[k] = g; }
  }
  setListener(pos, fwd, up) {
    const Ls = this.ctx.listener, t = this.ctx.currentTime; this.L = pos;
    if (Ls.positionX) { Ls.positionX.setTargetAtTime(pos.x, t, 0.05); Ls.positionY.setTargetAtTime(pos.y, t, 0.05); Ls.positionZ.setTargetAtTime(pos.z, t, 0.05); Ls.forwardX.setTargetAtTime(fwd.x, t, 0.05); Ls.forwardY.setTargetAtTime(fwd.y, t, 0.05); Ls.forwardZ.setTargetAtTime(fwd.z, t, 0.05); Ls.upX.value = up.x; Ls.upY.value = up.y; Ls.upZ.value = up.z; }
    else { Ls.setPosition(pos.x, pos.y, pos.z); Ls.setOrientation(fwd.x, fwd.y, fwd.z, up.x, up.y, up.z); }
  }
  setEnv(w) { const t = this.ctx.currentTime; this.envW = w; for (const k in this.env) this.env[k].gain.setTargetAtTime(ENVS[k].wet * (w[k] || 0), t, 0.8); }
  // örtme: dinleyici → kaynak çizgisinde bina hücresi var mı (4 örnek)
  occluded(x, z) {
    const W = this.world; if (!W) return 0; let n = 0;
    for (let k = 1; k <= 4; k++) { const f = k / 5, px = this.L.x + (x - this.L.x) * f, pz = this.L.z + (z - this.L.z) * f, c = idx(toCell(px), toCell(pz)); if (W.occ[c] >= 0) n++; }
    return Math.min(1, n / 2);
  }
  // konumlu ses girişi; null → çok uzak ya da havuz dolu
  voice(x, y, z, { type = 'sfx', prio = 1, maxDist = 90, dur = 1, gain = 1, ref = 7 } = {}) {
    const ctx = this.ctx, now = ctx.currentTime, d = Math.hypot(x - this.L.x, y - this.L.y, z - this.L.z);
    if (d > maxDist) return null;
    this.active = this.active.filter(v => v.end > now);
    const lim = LIMIT[type]; if (lim && this.active.filter(v => v.type === type).length >= lim) { this.dropped++; return null; }
    if (this.active.length >= this.max) { // en düşük öncelikliyi sustur (sanallaştırma)
      let lo = null; for (const v of this.active) if (!lo || v.prio < lo.prio) lo = v;
      if (!lo || lo.prio >= prio) { this.dropped++; return null; }
      lo.g.gain.setTargetAtTime(0, now, 0.02); lo.end = now; this.active = this.active.filter(v => v !== lo);
    }
    const g = ctx.createGain(), lp = ctx.createBiquadFilter(), pn = ctx.createPanner();
    const occ = this.occluded(x, z);
    g.gain.value = gain * (1 - occ * 0.35); lp.type = 'lowpass'; lp.frequency.value = Math.max(600, 18000 * Math.exp(-d / 55) * (1 - occ * 0.75));
    pn.panningModel = this.hrtf ? 'HRTF' : 'equalpower'; pn.distanceModel = 'inverse'; pn.refDistance = ref; pn.maxDistance = maxDist * 2; pn.rolloffFactor = 1.1;
    if (pn.positionX) { pn.positionX.value = x; pn.positionY.value = y; pn.positionZ.value = z; } else pn.setPosition(x, y, z);
    g.connect(lp); lp.connect(pn); pn.connect(this.dest); if (this.revIn) { const s = ctx.createGain(); s.gain.value = 0.9; pn.connect(s); s.connect(this.revIn); }
    this.active.push({ end: now + dur + 0.3, prio, type, g });
    setTimeout(() => { try { g.disconnect(); pn.disconnect(); } catch (e) { /* zaten koptu */ } }, (dur + 1.5) * 1000);
    return g;
  }
}
