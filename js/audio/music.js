// =====================================================================
// UYARLANABİLİR MÜZİK — kod içinde üretilir. Ortaçağ modları (Dorian,
// Mixolydian, Aeolian, Phrygian); çalgılar: drone, Karplus-Strong lavta,
// flüt, çerçeve davul. Durumlar: gündüz, gece, savaş, yas, şenlik;
// geçişler ölçü sonunda. Ezgi motiflerden üretilir, hiçbir zaman aynı tekrar etmez.
// =====================================================================
import { noiseBuf } from './synth.js';
const MODES = { dorian: [0, 2, 3, 5, 7, 9, 10], mixo: [0, 2, 4, 5, 7, 9, 10], aeolian: [0, 2, 3, 5, 7, 8, 10], phrygian: [0, 1, 3, 5, 7, 8, 10] };
export const STATES = {
  day:      { mode: 'dorian', root: 50, bpm: 84, lute: 1, flute: 0.8, drum: 0, drone: 0.5, density: 0.7 },
  night:    { mode: 'aeolian', root: 45, bpm: 60, lute: 0.7, flute: 0.25, drum: 0, drone: 0.35, density: 0.35 },
  war:      { mode: 'phrygian', root: 40, bpm: 108, lute: 0.5, flute: 0.5, drum: 1, drone: 0.8, density: 0.6 },
  funeral:  { mode: 'aeolian', root: 43, bpm: 50, lute: 0.2, flute: 0.9, drum: 0, drone: 0.9, density: 0.3 },
  festival: { mode: 'mixo', root: 55, bpm: 124, lute: 1, flute: 1, drum: 0.7, drone: 0.3, density: 0.95 },
};
const PROG = [[0, 3, 4, 0], [0, 6, 3, 4], [0, 4, 5, 3], [0, 2, 3, 0]]; // derece ilerlemeleri
const midi = n => 440 * Math.pow(2, (n - 69) / 12);
export class MusicDirector {
  constructor(ctx, out) {
    this.ctx = ctx; this.out = out; this.state = 'day'; this.next = 'day'; this.t = 0; this.step = 0; this.bar = 0; this.ks = new Map(); this.motif = null; this.prog = PROG[0];
    this.droneG = ctx.createGain(); this.droneG.gain.value = 0; const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520; this.droneG.connect(lp); lp.connect(out);
    this.dr = [0, 7, -12].map(iv => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.detune.value = (Math.random() - 0.5) * 12; const g = ctx.createGain(); g.gain.value = iv === -12 ? 0.5 : 0.35; o.connect(g); g.connect(this.droneG); o.start(); return { o, iv }; });
    this.setDrone(true);
  }
  scale(deg) { const S = STATES[this.state], M = MODES[S.mode], o = Math.floor(deg / 7), d = ((deg % 7) + 7) % 7; return S.root + M[d] + 12 * o; }
  setDrone(now) { const S = STATES[this.state], t = this.ctx.currentTime; for (const d of this.dr) d.o.frequency.setTargetAtTime(midi(S.root - 12 + d.iv), t, now ? 0.01 : 1.5); this.droneG.gain.setTargetAtTime(0.05 * S.drone, t, 2); }
  // Karplus-Strong: koparılan tel (önbellekli tampon)
  ksBuf(n) {
    if (this.ks.has(n)) return this.ks.get(n);
    const sr = this.ctx.sampleRate, len = Math.floor(sr * 1.6), b = this.ctx.createBuffer(1, len, sr), d = b.getChannelData(0), P = Math.max(2, Math.round(sr / midi(n)));
    const ring = new Float32Array(P); for (let i = 0; i < P; i++) ring[i] = Math.random() * 2 - 1;
    let k = 0; for (let i = 0; i < len; i++) { const a = ring[k], b2 = ring[(k + 1) % P]; d[i] = a; ring[k] = (a + b2) * 0.4965; k = (k + 1) % P; }
    this.ks.set(n, b); return b;
  }
  pluck(n, t, vol) { const s = this.ctx.createBufferSource(), g = this.ctx.createGain(); s.buffer = this.ksBuf(n); g.gain.value = vol; s.connect(g); g.connect(this.out); s.start(t); s.stop(t + 1.6); }
  flute(n, t, dur, vol) {
    const c = this.ctx, o = c.createOscillator(), o2 = c.createOscillator(), vib = c.createOscillator(), vg = c.createGain(), g = c.createGain(), f = midi(n);
    o.frequency.value = f; o2.type = 'triangle'; o2.frequency.value = f * 2; vib.frequency.value = 5 + Math.random(); vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(f * 0.006, t + Math.min(0.25, dur * 0.5));
    vib.connect(vg); vg.connect(o.frequency); vg.connect(o2.frequency);
    const g2 = c.createGain(); g2.gain.value = 0.12; o2.connect(g2); g2.connect(g); o.connect(g);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.07); g.gain.setValueAtTime(vol, t + dur * 0.8); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const s = c.createBufferSource(), bf = c.createBiquadFilter(), bg = c.createGain(); s.buffer = noiseBuf(c); bf.type = 'bandpass'; bf.frequency.value = f * 2; bf.Q.value = 3; bg.gain.value = vol * 0.25; s.connect(bf); bf.connect(bg); bg.connect(g);
    g.connect(this.out); for (const x of [o, o2, vib, s]) { x.start(t); x.stop(t + dur + 0.05); }
  }
  drum(t, vol, low = true) { const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(low ? 95 : 180, t); o.frequency.exponentialRampToValueAtTime(low ? 50 : 110, t + 0.18); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3); o.connect(g); g.connect(this.out); o.start(t); o.stop(t + 0.35); }
  newMotif() { const len = 4 + (Math.random() * 3 | 0); let d = Math.random() < 0.5 ? 4 : 2; const m = []; for (let i = 0; i < len; i++) { d += [-2, -1, -1, 1, 1, 2, 0, 3][Math.random() * 8 | 0]; d = Math.max(0, Math.min(11, d)); m.push({ d, l: [1, 1, 2, 2, 1, 3][Math.random() * 6 | 0] }); } return m; }
  setState(s) { if (STATES[s]) this.next = s; }
  // her kare çağrılır: 0,4 sn ileriye nota planlar
  update(enabled, horizon = 0.4) {
    const c = this.ctx, now = c.currentTime;
    if (!enabled) { this.droneG.gain.setTargetAtTime(0, now, 0.5); this.t = 0; return; }
    if (this.t < now) { this.t = now + 0.1; this.step = 0; }
    while (this.t < now + horizon) {
      const S = STATES[this.state], e8 = 60 / S.bpm / 2, st = this.step % 8;
      if (st === 0) { // ölçü başı: durum geçişi, akor, motif
        if (this.next !== this.state) { this.state = this.next; this.setDrone(false); this.motif = null; }
        if (this.bar % 4 === 0) this.prog = PROG[Math.random() * PROG.length | 0];
        if (!this.motif || this.bar % 4 === 0 && Math.random() < 0.6) this.motif = this.newMotif();
        else if (Math.random() < 0.5) this.motif = this.motif.map(n => ({ ...n, d: Math.max(0, n.d + (Math.random() < 0.5 ? 1 : -1)) })); // varyasyon
        this.mi = 0; this.wait = 0; this.chord = this.prog[this.bar % 4];
      }
      const S2 = STATES[this.state], t = this.t + (st % 2 ? (Math.random() - 0.5) * 0.015 : 0);
      if (S2.lute && Math.random() < S2.density + 0.15) { const arp = [0, 2, 4, 7, 4, 2, 0, 4][st]; this.pluck(this.scale(this.chord + arp), t, 0.16 * S2.lute * (st === 0 ? 1.3 : 1)); }
      if (S2.flute && this.motif && this.bar % 2 === 1 || S2.flute > 0.8 && this.motif) {
        if (this.wait <= 0 && this.mi < this.motif.length) { const n = this.motif[this.mi++]; this.flute(this.scale(n.d + 7), t, e8 * n.l * 0.95, 0.07 * S2.flute); this.wait = n.l; }
        this.wait--;
      }
      if (S2.drum) { const pat = this.state === 'war' ? [1, 0, 0.5, 0, 1, 0.5, 0, 0.3] : [1, 0, 0, 0.5, 0, 0, 0.7, 0]; if (pat[st]) this.drum(t, 0.18 * S2.drum * pat[st], pat[st] >= 0.7); }
      this.t += e8; this.step++; if (this.step % 8 === 0) this.bar++;
    }
  }
}
