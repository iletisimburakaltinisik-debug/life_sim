// =====================================================================
// SENTEZ KÜTÜPHANESİ — her fonksiyon (ctx, out, t0, opts) alır ve sesin
// süresini (sn) döndürür. Canlı AudioContext'te de OfflineAudioContext'te
// (test) de çalışır. Ses dosyası yok; her çalış küçük rastgele sapmalarla gelir.
// =====================================================================
import { modalModes } from './modal.js';
const NOISE = new WeakMap();
const rnd = (a, b) => a + Math.random() * (b - a);
export function noiseBuf(ctx) {
  let b = NOISE.get(ctx); if (b) return b;
  const len = ctx.sampleRate * 2; b = ctx.createBuffer(1, len, ctx.sampleRate); const d = b.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1; NOISE.set(ctx, b); return b;
}
const env = (g, t0, a, peak, dur) => { g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + a); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur); };
export function tone(ctx, out, t0, { f = 440, dur = 0.3, type = 'sine', vol = 0.2, slide = 0, attack = 0.005 } = {}) {
  const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, f + slide), t0 + dur);
  env(g, t0, attack, vol, dur); o.connect(g); g.connect(out); o.start(t0); o.stop(t0 + dur + 0.05); return dur;
}
export function noise(ctx, out, t0, { dur = 0.2, f = 1000, q = 1, vol = 0.2, type = 'bandpass', attack = 0.002, sweep = 0, rate = 1 } = {}) {
  const s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf(ctx); s.playbackRate.value = rate * rnd(0.85, 1.15); fl.type = type; fl.frequency.setValueAtTime(f, t0); fl.Q.value = q;
  if (sweep) fl.frequency.exponentialRampToValueAtTime(Math.max(40, f + sweep), t0 + dur);
  env(g, t0, attack, vol, dur); s.connect(fl); fl.connect(g); g.connect(out); s.start(t0, Math.random() * 1.5); s.stop(t0 + dur + 0.05); return dur;
}
// modal darbe: titreşim kipleri (sönen sinüsler) + temas tıkırtısı (süzgeçli gürültü)
export function modal(ctx, out, t0, { mat = 'wood', strength = 1, seed = 0, size = 1, vol = 0.3 } = {}) {
  const P = modalModes(mat, strength, seed, size), g = ctx.createGain(); g.gain.value = vol * P.gain; g.connect(out);
  let dur = 0.05;
  for (const m of P.modes) {
    const o = ctx.createOscillator(), mg = ctx.createGain(); o.frequency.value = m.f;
    mg.gain.setValueAtTime(0.0001, t0); mg.gain.exponentialRampToValueAtTime(m.a * 0.5, t0 + 0.002); mg.gain.exponentialRampToValueAtTime(0.0001, t0 + m.d * 3);
    o.connect(mg); mg.connect(g); o.start(t0); o.stop(t0 + m.d * 3 + 0.05); dur = Math.max(dur, m.d * 3);
  }
  noise(ctx, g, t0, { dur: 0.03 + P.noise * 0.05, f: P.click, q: P.clickQ, vol: P.noise * 0.9 });
  return dur;
}
export function swoosh(ctx, out, t0, { v = 1, vol = 0.12 } = {}) {
  const d = 0.16 + 0.08 / Math.max(0.4, v);
  return noise(ctx, out, t0, { dur: d, f: 350 * rnd(0.8, 1.2), q: 2.2, vol: vol * Math.min(1.5, v), sweep: 1600 * v, attack: d * 0.6 });
}
export function footstep(ctx, out, t0, { surface = 'grass', run = 0, kid = false, vol = 0.12 } = {}) {
  const k = vol * (run ? 1.4 : 1) * (kid ? 0.6 : 1), pr = kid ? 1.4 : 1;
  switch (surface) {
    case 'wood': modal(ctx, out, t0, { mat: 'wood', strength: 0.5 + run * 0.4, seed: 77, size: 1.8, vol: k * 1.6 }); return 0.25;
    case 'stone': noise(ctx, out, t0, { dur: 0.05, f: 1900 * pr, q: 1.5, vol: k * 1.2 }); noise(ctx, out, t0, { dur: 0.07, f: 180, type: 'lowpass', vol: k * 0.9 }); return 0.1;
    case 'snow': for (let i = 0; i < 5; i++) noise(ctx, out, t0 + i * rnd(0.012, 0.03), { dur: 0.025, f: rnd(1800, 3600) * pr, q: 2, vol: k * 0.7 }); return 0.2;
    case 'mud': noise(ctx, out, t0, { dur: 0.16, f: 300, q: 4, vol: k * 1.4, sweep: 600, attack: 0.03 }); return 0.2;
    case 'dirt': noise(ctx, out, t0, { dur: 0.08, f: 260 * pr, type: 'lowpass', vol: k * 1.3 }); noise(ctx, out, t0, { dur: 0.05, f: 2400, q: 0.8, vol: k * 0.3 }); return 0.1;
    default: noise(ctx, out, t0, { dur: 0.1, f: 3200 * pr, q: 0.7, vol: k * 0.55, attack: 0.02 }); noise(ctx, out, t0, { dur: 0.06, f: 200, type: 'lowpass', vol: k * 0.5 }); return 0.12; // çimen hışırtısı
  }
}
export function creak(ctx, out, t0, { vol = 0.18 } = {}) { // devrilmeden önce lif gıcırtısı
  const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(), d = rnd(0.9, 1.4); o.type = 'sawtooth';
  o.frequency.setValueAtTime(rnd(70, 95), t0); for (let i = 1; i < 8; i++) o.frequency.linearRampToValueAtTime(rnd(60, 140), t0 + d * i / 8);
  f.type = 'bandpass'; f.frequency.value = rnd(500, 800); f.Q.value = 6; env(g, t0, d * 0.3, vol, d);
  o.connect(f); f.connect(g); g.connect(out); o.start(t0); o.stop(t0 + d + 0.05); return d;
}
export function crack(ctx, out, t0, { vol = 0.35 } = {}) { // lif kopma çatırtıları
  let t = t0; const n = 5 + (Math.random() * 4 | 0);
  for (let i = 0; i < n; i++) { t += rnd(0.02, 0.09); noise(ctx, out, t, { dur: 0.03, f: rnd(1500, 3500), q: 1.2, vol: vol * rnd(0.4, 1) }); }
  modal(ctx, out, t0 + 0.05, { mat: 'wood', strength: 1.4, seed: Math.random() * 1e4, size: 2, vol: vol * 0.8 }); return t - t0 + 0.3;
}
export function boom(ctx, out, t0, { v = 5, vol = 0.5, leaves = true } = {}) { // gövde yere çarpar + yapraklar hışırdar
  const k = Math.min(1.3, v / 6);
  noise(ctx, out, t0, { dur: 1.4, f: 160, type: 'lowpass', vol: vol * k }); tone(ctx, out, t0, { f: 62, dur: 0.6, vol: vol * 0.6 * k, slide: -25 });
  modal(ctx, out, t0, { mat: 'wood', strength: 1.6, seed: Math.random() * 1e4, size: 3.5, vol: vol * 0.7 * k });
  if (leaves) noise(ctx, out, t0 + 0.02, { dur: 1.3, f: 3800, q: 0.6, vol: vol * 0.35, attack: 0.1 }); return 1.5;
}
export function splash(ctx, out, t0, { v = 3, vol = 0.18 } = {}) {
  const k = Math.min(1.2, 0.3 + v / 8); noise(ctx, out, t0, { dur: 0.22, f: 1300, q: 0.9, vol: vol * k });
  for (let i = 0; i < 3; i++) tone(ctx, out, t0 + 0.04 + i * rnd(0.02, 0.06), { f: rnd(380, 700), dur: 0.05, vol: vol * 0.25 * k, slide: rnd(300, 700) }); return 0.3;
}
export function thud(ctx, out, t0, { v = 3, vol = 0.3 } = {}) {
  const k = Math.min(1.2, v / 4); noise(ctx, out, t0, { dur: 0.2, f: 220, type: 'lowpass', vol: vol * k }); tone(ctx, out, t0, { f: 75, dur: 0.18, vol: vol * 0.7 * k, slide: -30 });
  modal(ctx, out, t0, { mat: 'flesh', strength: k, seed: 3, vol: vol * 0.6 }); return 0.3;
}
export function bell(ctx, out, t0, { f = 196, vol = 0.22 } = {}) { // kilise çanı: uyumsuz kısmi sesler, uzun sönüm
  const parts = [[0.5, 4, 0.5], [1, 3.4, 1], [1.19, 2.6, 0.55], [1.56, 2.2, 0.4], [2, 1.8, 0.45], [2.51, 1.3, 0.25], [2.66, 1.2, 0.2], [3.01, 1.0, 0.18]];
  for (const [r, d, a] of parts) tone(ctx, out, t0, { f: f * r * rnd(0.998, 1.002), dur: d, vol: vol * a, attack: 0.003 });
  noise(ctx, out, t0, { dur: 0.05, f: 2500, q: 1, vol: vol * 0.4 }); return 4;
}
export function drum(ctx, out, t0, { f = 70, vol = 0.35 } = {}) {
  tone(ctx, out, t0, { f: f * 1.6, dur: 0.35, vol, slide: -f * 0.9 }); noise(ctx, out, t0, { dur: 0.08, f: 900, q: 0.8, vol: vol * 0.35 }); return 0.4;
}
export function crackle(ctx, out, t0, { vol = 0.05 } = {}) { return noise(ctx, out, t0, { dur: rnd(0.02, 0.06), f: rnd(2200, 5000), q: 3, vol }); }

// ---- formant sentezi: insan ve ork sesleri ----
const VOWEL = { a: [730, 1090, 2440], e: [530, 1840, 2480], i: [270, 2290, 3010], o: [570, 840, 2410], u: [300, 870, 2240] };
// kind: grunt | pain | surprise | laugh | shout | groan; who: { sex, kid, orc }
export function voice(ctx, out, t0, { kind = 'grunt', who = {}, vol = 0.16 } = {}) {
  const fem = who.sex === 'f', kid = !!who.kid, orc = !!who.orc;
  const f0 = (orc ? 82 : fem ? 205 : 115) * (kid ? 1.55 : 1) * rnd(0.9, 1.12), fs = (orc ? 0.84 : fem ? 1.16 : 1) * (kid ? 1.25 : 1);
  const plan = { grunt: [['u', 0.17, 1, 0.82]], pain: [['a', 0.38, 1.25, 0.8]], surprise: [['o', 0.28, 0.95, 1.35]], groan: [['o', 0.9, 1, 0.7]], shout: [['a', 0.75, 1.1, 0.95]],
    laugh: Array.from({ length: 4 + (Math.random() * 3 | 0) }, (_, i) => ['a', 0.09, 1.2 - i * 0.04, 1.1 - i * 0.05]) }[kind] || [['u', 0.2, 1, 0.9]];
  let t = t0;
  for (const [vw, d, p0, p1] of plan) {
    const src = ctx.createOscillator(), vib = ctx.createOscillator(), vg = ctx.createGain(), mix = ctx.createGain(), g = ctx.createGain();
    src.type = 'sawtooth'; src.frequency.setValueAtTime(f0 * p0, t); src.frequency.exponentialRampToValueAtTime(f0 * p1, t + d);
    vib.frequency.value = rnd(5, 7); vg.gain.value = f0 * 0.02; vib.connect(vg); vg.connect(src.frequency);
    const F = VOWEL[vw]; for (let i = 0; i < 3; i++) { const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = F[i] * fs * rnd(0.95, 1.05); bp.Q.value = [5, 8, 10][i]; const bg = ctx.createGain(); bg.gain.value = [1, 0.6, 0.3][i]; src.connect(bp); bp.connect(bg); bg.connect(mix); }
    noise(ctx, mix, t, { dur: d, f: 1800 * fs, q: 0.7, vol: kind === 'grunt' ? 0.5 : 0.18, attack: 0.01 }); // nefes
    mix.connect(g); g.connect(out); env(g, t, Math.min(0.04, d * 0.2), vol * (kind === 'laugh' ? 0.8 : 1), d);
    src.start(t); vib.start(t); src.stop(t + d + 0.05); vib.stop(t + d + 0.05);
    t += kind === 'laugh' ? d + rnd(0.05, 0.08) : d;
  }
  return t - t0 + 0.1;
}
// ---- hayvanlar ----
export function howl(ctx, out, t0, { vol = 0.14 } = {}) {
  const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), vib = ctx.createOscillator(), vg = ctx.createGain(), d = rnd(2.2, 3.2), b = rnd(330, 420);
  o.type = 'sine'; o2.type = 'triangle'; for (const x of [o, o2]) { x.frequency.setValueAtTime(b, t0); x.frequency.exponentialRampToValueAtTime(b * 1.6, t0 + 0.6); x.frequency.exponentialRampToValueAtTime(b * 1.35, t0 + d * 0.8); x.frequency.exponentialRampToValueAtTime(b * 0.9, t0 + d); }
  o2.detune.value = 1200; vib.frequency.value = 5.5; vg.gain.value = 8; vib.connect(vg); vg.connect(o.frequency); vg.connect(o2.frequency);
  const g2 = ctx.createGain(); g2.gain.value = 0.15; o2.connect(g2); g2.connect(g); o.connect(g); env(g, t0, 0.35, vol, d); g.connect(out);
  for (const x of [o, o2, vib]) { x.start(t0); x.stop(t0 + d + 0.05); } return d;
}
export function moo(ctx, out, t0, { vol = 0.13 } = {}) {
  const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(), d = rnd(1.1, 1.7); o.type = 'sawtooth';
  o.frequency.setValueAtTime(rnd(105, 125), t0); o.frequency.linearRampToValueAtTime(rnd(90, 100), t0 + d);
  f.type = 'lowpass'; f.Q.value = 6; f.frequency.setValueAtTime(300, t0); f.frequency.linearRampToValueAtTime(900, t0 + d * 0.35); f.frequency.linearRampToValueAtTime(380, t0 + d);
  env(g, t0, 0.15, vol, d); o.connect(f); f.connect(g); g.connect(out); o.start(t0); o.stop(t0 + d + 0.05); return d;
}
export function cluck(ctx, out, t0, { vol = 0.06 } = {}) {
  const n = 2 + (Math.random() * 3 | 0); let t = t0;
  for (let i = 0; i < n; i++) { const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(); o.type = 'square'; o.frequency.setValueAtTime(rnd(560, 900), t); o.frequency.exponentialRampToValueAtTime(rnd(380, 500), t + 0.06); f.type = 'bandpass'; f.frequency.value = 1500; f.Q.value = 3; env(g, t, 0.005, vol, 0.07); o.connect(f); f.connect(g); g.connect(out); o.start(t); o.stop(t + 0.1); t += rnd(0.09, 0.16); }
  return t - t0;
}
export function bark(ctx, out, t0, { vol = 0.1 } = {}) {
  const n = 1 + (Math.random() * 2 | 0); let t = t0;
  for (let i = 0; i < n; i++) { const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(rnd(360, 440), t); o.frequency.exponentialRampToValueAtTime(rnd(220, 270), t + 0.11); f.type = 'bandpass'; f.frequency.value = 950; f.Q.value = 2; env(g, t, 0.01, vol, 0.13); o.connect(f); f.connect(g); g.connect(out); o.start(t); o.stop(t + 0.15); noise(ctx, out, t, { dur: 0.08, f: 1200, q: 1, vol: vol * 0.4 }); t += rnd(0.22, 0.32); }
  return t - t0;
}
