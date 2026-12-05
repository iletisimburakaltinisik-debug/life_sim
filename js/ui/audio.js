// =====================================================================
// SES MOTORU 2.0 — tamamen Web Audio ile sentezlenir (ses dosyası yok)
// - Uzamsal: her olay kameraya göre konumlanır (HRTF), uzaklıkla kısılır ve
//   boğuklaşır, bina arkasında örtülür; ortama göre yankı (açık/köy/orman/maden)
// - Fiziğe dayalı: vuruşlar malzeme + darbe gücüyle modal sentezlenir
// - Zemin türüne göre adımlar, savuruş, ağaç gıcırtısı/çatırtısı/gümbürtüsü,
//   yere düşen parçalar, su sıçraması, insan/ork sesleri, hayvanlar, çan, davul
// - Ortam katmanları: rüzgâr, yağmur (çatıda ayrı), fırtına, deniz, nehir,
//   yaprak hışırtısı, kalabalık uğultusu, ateş çıtırtısı
// - Uyarlanabilir müzik; önemli olaylarda ortam kısılır (ducking)
// =====================================================================
import * as SY from '../audio/synth.js';
import { Spatial } from '../audio/spatial.js';
import { MusicDirector } from '../audio/music.js';
import { toCell, idx } from '../core/constants.js';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const rnd = (a, b) => a + Math.random() * (b - a);
const KEEP = new Set(['treeFall', 'collapse', 'loot', 'crime', 'creak', 'crack', 'hit', 'block']);

export class AudioManager {
  constructor(cfg) {
    this.cfg = cfg; this.ctx = null; this.muted = !cfg.enabled; this.last = {}; this.t = 0; this.prevFlash = 0; this.srcT = 0;
    this.scanT = 0; this.scan = { trees: 0, bld: 0, sea: 0, river: 0, talk: 0, roofs: 0, farms: [], houses: [], fires: [], smiths: [], mine: 0, near: [] };
    this.tm = { animal: rnd(3, 8), moo: rnd(8, 16), dog: rnd(15, 30), howl: 2, laugh: 1, crowd: 0, drum: 0, fire: 0 };
    this.prev = { min: -1, buried: -1, deaths: -1, raid: null, deathT: -99 }; this.stats = { voices: 0, dropped: 0 };
  }
  // Tarayıcılar sesi yalnızca bir kullanıcı etkileşiminden sonra başlatır
  init() {
    if (this.ctx) return; const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC();
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.connect(c.destination);
    this.master = c.createGain(); this.master.connect(comp);
    this.amb = c.createGain(); this.amb.connect(this.master); this.sfx = c.createGain(); this.sfx.connect(this.master); this.mus = c.createGain(); this.mus.connect(this.master);
    this.duckG = c.createGain(); this.duckG.connect(this.amb); // ortam katmanları duck üzerinden
    this.applyVolume();
    const buf = SY.noiseBuf(c);
    const loop = (filters, bus = this.duckG) => { const s = c.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = 0.9 + Math.random() * 0.2; let n = s; for (const f of filters) { n.connect(f); n = f; } const g = c.createGain(); g.gain.value = 0; n.connect(g); g.connect(bus); s.start(0, Math.random() * 2); return g; };
    const F = (type, f, q = 0.7) => { const x = c.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q; return x; };
    this.windF = F('bandpass', 400); this.wind = loop([this.windF]);
    this.rain = loop([F('highpass', 900), F('lowpass', 7000)]); this.roof = loop([F('bandpass', 2600, 1.2)]);
    this.rumble = loop([F('lowpass', 160)]);
    this.sea = loop([F('lowpass', 600)]); this.wash = loop([F('bandpass', 1800, 0.5)]); this.river = loop([F('bandpass', 900, 0.6)]);
    this.leaves = loop([F('highpass', 3500)]);
    this.crowdF = [F('bandpass', 600, 6), F('bandpass', 1200, 8), F('bandpass', 2400, 9)]; this.crowd = c.createGain(); this.crowd.gain.value = 0; this.crowd.connect(this.duckG);
    for (const f of this.crowdF) { const s = c.createBufferSource(); s.buffer = buf; s.loop = true; s.connect(f); const g = c.createGain(); g.gain.value = 0.6; f.connect(g); g.connect(this.crowd); s.start(0, Math.random() * 2); }
    this.sp = new Spatial(c, this.sfx, { hrtf: this.cfg.spatial !== false, reverb: this.cfg.reverb !== false, max: 32 });
    this.music = new MusicDirector(c, this.mus);
    if (c.state === 'suspended') {
      c.resume();
      const wake = () => { c.resume(); window.removeEventListener('pointerdown', wake); window.removeEventListener('keydown', wake); };
      window.addEventListener('pointerdown', wake); window.addEventListener('keydown', wake);
    }
  }
  applyVolume() {
    if (!this.ctx) return; const C = this.cfg, now = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.muted ? 0 : C.master, now, 0.1);
    this.amb.gain.setTargetAtTime(C.ambient, now, 0.1); this.sfx.gain.setTargetAtTime(C.sfx, now, 0.1);
    this.mus.gain.setTargetAtTime(C.musicOn === false ? 0 : (C.music ?? 0.35) * 0.6, now, 0.3);
  }
  setMuted(m) { this.muted = m; if (!m) this.init(); this.applyVolume(); }
  duck(k = 0.4, dur = 1.5) { if (!this.ctx) return; const t = this.ctx.currentTime; for (const g of [this.duckG, this.mus]) { const v = g === this.mus ? (this.cfg.musicOn === false ? 0 : (this.cfg.music ?? 0.35) * 0.6) : 1; g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(v * k, t, 0.05); g.gain.setTargetAtTime(v, t + dur, 0.6); } }
  // ---- konumsuz arayüz/olay sesleri (bildirimler) ----
  play(type, k = 1, gap = 0.7) {
    if (!this.ctx || this.muted) return;
    const now = performance.now() / 1000; if (now - (this.last[type] || 0) < gap) return; this.last[type] = now;
    const c = this.ctx, o = this.sfx, t0 = c.currentTime;
    const T = (f, d, p = {}) => SY.tone(c, o, t0 + (p.at || 0), { f, dur: d, type: p.type, vol: (p.vol ?? 0.2) * k, slide: p.slide, attack: p.attack });
    const B = (d, p = {}) => SY.noise(c, o, t0 + (p.at || 0), { dur: d, f: p.f, q: p.q, vol: (p.vol ?? 0.2) * k, type: p.type, attack: p.decay === false ? d * 0.15 : 0.002 });
    switch (type) {
      case 'good': T(1046.5, 1.2, { vol: 0.12 }); T(1568, 1.0, { vol: 0.07, at: 0.06 }); T(2093, 0.8, { vol: 0.04, at: 0.12 }); break;
      case 'crime': T(220, 0.35, { type: 'sawtooth', vol: 0.07, slide: -60 }); T(233, 0.35, { type: 'sawtooth', vol: 0.06, at: 0.02, slide: -60 }); break;
      case 'caught': for (let i = 0; i < 3; i++) T(880, 0.22, { type: 'triangle', vol: 0.12, at: i * 0.16 }); break;
      case 'opened': [523.3, 659.3, 784, 1046.5].forEach((f, i) => T(f, 0.5, { type: 'triangle', vol: 0.09, at: i * 0.09 })); break;
      case 'bankrupt': [392, 311.1, 261.6].forEach((f, i) => T(f, 0.6, { type: 'triangle', vol: 0.1, at: i * 0.16 })); break;
      case 'season': [261.6, 329.6, 392, 523.3].forEach(f => T(f, 2.2, { vol: 0.05, attack: 0.4 })); break;
      case 'exile': T(110, 0.5, { vol: 0.2, slide: -40 }); B(0.4, { f: 200, vol: 0.15, type: 'lowpass' }); break;
      case 'warn': T(659.3, 0.18, { type: 'square', vol: 0.05 }); T(523.3, 0.25, { type: 'square', vol: 0.05, at: 0.15 }); break;
      case 'alert': T(880, 0.12, { vol: 0.06 }); break;
      case 'warhorn': T(110, 2.2, { type: 'sawtooth', vol: 0.09, attack: 0.25, slide: -8 }); T(165, 2.0, { type: 'sawtooth', vol: 0.05, attack: 0.3, at: 0.05 }); B(2, { f: 300, vol: 0.05, type: 'lowpass', decay: false }); this.duck(0.5, 2); break;
      case 'clash': T(2400 + Math.random() * 900, 0.18, { type: 'square', vol: 0.03 }); B(0.05, { f: 5000, q: 2, vol: 0.08 }); break;
      case 'death': T(196, 2.4, { vol: 0.12 }); T(293.7, 2.0, { vol: 0.05, at: 0.02 }); break;
      case 'burial': B(0.25, { f: 280, vol: 0.18, type: 'lowpass' }); T(392, 1.4, { vol: 0.04, at: 0.2 }); break;
      case 'peace': [392, 493.9, 587.3, 784].forEach((f, i) => T(f, 1.2, { type: 'triangle', vol: 0.07, at: i * 0.14 })); break;
      case 'thunder': SY.noise(c, this.amb, t0, { dur: 3.2, f: 140, vol: 0.55 * k, type: 'lowpass' }); SY.noise(c, this.amb, t0 + 0.05, { dur: 1.2, f: 400, vol: 0.25 * k, type: 'lowpass' }); break;
    }
  }
  // ---- konumlu ses: dinleyiciye göre yerleşir ----
  at(x, y, z, fn, opt = {}) { const g = this.sp.voice(x, y, z, opt); if (!g) return false; fn(this.ctx, g, this.ctx.currentTime + (opt.delay || 0)); return true; }
  who(s) { return s ? { sex: s.sex, kid: s.age < 16, orc: s.look && s.look.orc } : {}; }
  event(im, speed, E) {
    const y = im.y ?? E.world.heightAt(im.x, im.z) + 0.5, A = (fn, o) => this.at(im.x, y, im.z, fn, o), V = this.cfg.voices !== false;
    const say = (kind, s, p = 1) => { if (V && s && Math.random() < p) this.at(im.x, y + 0.4, im.z, (c, g, t) => SY.voice(c, g, t + rnd(0.02, 0.08), { kind, who: this.who(s), vol: 0.14 }), { type: 'voice', prio: 2, dur: 1, maxDist: 45 }); };
    switch (im.type) {
      case 'chop': A((c, g, t) => SY.modal(c, g, t, { mat: 'wood', strength: im.v || 1, seed: im.seed || 0, size: 1.6, vol: 0.55 }), { type: 'impact', prio: 2, dur: 0.6 }); if (im.grunt) say('grunt', im.sim); break;
      case 'mine': A((c, g, t) => { SY.modal(c, g, t, { mat: 'stone', strength: im.v || 1, seed: im.seed || 0, size: 1.2, vol: 0.45 }); SY.modal(c, g, t, { mat: 'metal', strength: 0.35, seed: 5, size: 0.3, vol: 0.1 }); }, { type: 'impact', prio: 2, dur: 1 }); if (im.grunt) say('grunt', im.sim); break;
      case 'hammer': case 'build': A((c, g, t) => { SY.modal(c, g, t, { mat: 'wood', strength: 0.8, seed: im.sim ? im.sim.id : 1, size: 0.7, vol: 0.32 }); SY.modal(c, g, t, { mat: 'metal', strength: 0.3, seed: 11, size: 0.25, vol: 0.06 }); }, { type: 'impact', prio: 1, dur: 0.9 }); break;
      case 'dig': case 'farm': A((c, g, t) => { SY.modal(c, g, t, { mat: 'dirt', strength: 1, vol: 0.4 }); SY.noise(c, g, t, { dur: 0.14, f: 420, type: 'lowpass', vol: 0.18 }); }, { type: 'impact', prio: 1, dur: 0.3 }); break;
      case 'swing': A((c, g, t) => SY.swoosh(c, g, t, { v: im.v || 1, vol: im.miss ? 0.16 : 0.1 }), { type: 'swing', prio: 0.5, dur: 0.3, maxDist: 40 }); break;
      case 'hit': A((c, g, t) => { SY.modal(c, g, t, { mat: 'flesh', strength: im.v || 1, seed: 2, vol: 0.45 }); SY.modal(c, g, t, { mat: 'metal', strength: 0.5, seed: 9, size: 0.6, vol: 0.12 }); }, { type: 'impact', prio: 3, dur: 1.2 }); say('pain', im.sim, 0.55); if (im.attacker) say('grunt', im.attacker, 0.3); break;
      case 'block': A((c, g, t) => { SY.modal(c, g, t, { mat: 'wood', strength: 1.3, seed: 21, size: 1, vol: 0.45 }); SY.modal(c, g, t, { mat: 'metal', strength: 0.8, seed: 23, size: 0.5, vol: 0.2 }); }, { type: 'impact', prio: 3, dur: 1.5 }); break;
      case 'step': A((c, g, t) => SY.footstep(c, g, t, { surface: im.surface, run: im.run, kid: im.kid, vol: 0.12 }), { type: 'step', prio: 0, dur: 0.25, maxDist: 32, ref: 4 }); break;
      case 'land': A((c, g, t) => SY.modal(c, g, t, { mat: im.mat, strength: clamp(im.v / 7, 0.1, 1.2), seed: Math.random() * 1e4, size: im.big ? 0.9 : 0.22, vol: im.big ? 0.3 : 0.16 }), { type: 'land', prio: 0, dur: 0.4, maxDist: 40, ref: 4 }); break;
      case 'splash': A((c, g, t) => SY.splash(c, g, t, { v: im.v }), { type: 'land', prio: 0, dur: 0.4, maxDist: 50 }); break;
      case 'creak': A((c, g, t) => SY.creak(c, g, t), { prio: 3, dur: 1.5, maxDist: 110, ref: 10 }); break;
      case 'crack': A((c, g, t) => SY.crack(c, g, t), { prio: 3, dur: 1, maxDist: 120, ref: 10 }); break;
      case 'treeFall': if (A((c, g, t) => SY.boom(c, g, t, { v: im.v || 6, leaves: im.first !== false, vol: im.first === false ? 0.25 : 0.5 }), { prio: 4, dur: 1.6, maxDist: 150, ref: 12 }) && im.first !== false) this.duck(0.55, 1.2); break;
      case 'bodyfall': A((c, g, t) => SY.thud(c, g, t, { v: im.v }), { prio: 2, dur: 0.4, maxDist: 60 }); break;
      case 'collapse': A((c, g, t) => { SY.boom(c, g, t, { v: 7, leaves: false, vol: 0.5 }); for (let i = 0; i < 4; i++) SY.modal(c, g, t + rnd(0.05, 0.6), { mat: 'wood', strength: 1.5, seed: i * 99, size: 2.5, vol: 0.3 }); }, { prio: 4, dur: 2, maxDist: 160, ref: 14 }); this.duck(0.5, 1.5); break;
      case 'loot': A((c, g, t) => { for (let i = 0; i < 3; i++) SY.modal(c, g, t + i * rnd(0.05, 0.12), { mat: 'wood', strength: 1.4, seed: i * 31 + 7, size: 1.2, vol: 0.35 }); SY.noise(c, g, t, { dur: 0.5, f: 900, q: 0.6, vol: 0.15 }); }, { prio: 3, dur: 1, maxDist: 90 }); break;
      case 'crime': say('surprise', E.sims.find(s => !s.hidden && Math.hypot(s.x - im.x, s.z - im.z) < 4), 0.6); break;
    }
  }
  // ---- her kare: dinleyici, ortam katmanları, olaylar, hayvan/çan/davul, müzik ----
  update(dt, r3, engine, speed = 1) {
    if (!this.ctx || this.muted) return;
    const c = this.ctx, now = c.currentTime, wx = r3.wx, night = r3.night || 0, W = engine.world;
    const cam = r3.camera.position, tgt = r3.camCtl.controls.target, dist = cam.distanceTo(tgt), near = clamp(1.3 - dist / 120, 0.15, 1);
    this.t += dt;
    // dinleyici: hedefle kamera arasında, hedefe en fazla 22 m (uzak kamerada da sahne duyulur)
    const k = Math.min(1, 22 / Math.max(1, dist)), L = { x: tgt.x + (cam.x - tgt.x) * k, y: tgt.y + (cam.y - tgt.y) * k, z: tgt.z + (cam.z - tgt.z) * k };
    const fl = Math.max(1e-3, dist), fwd = { x: (tgt.x - cam.x) / fl, y: (tgt.y - cam.y) / fl, z: (tgt.z - cam.z) / fl };
    this.sp.world = W; this.sp.setListener(L, fwd, { x: 0, y: 1, z: 0 });
    // ortam taraması (0,5 sn'de bir): yankı türü, deniz/nehir, ağaç, bina, kalabalık, çiftlik, ateş
    if ((this.scanT -= dt) <= 0) { this.scanT = 0.5; this.doScan(L, r3, engine); }
    const S = this.scan, wind = r3.wind || { strength: wx.wind, gust: 0.5 };
    const set = (g, v, tc = 0.5) => g.gain.setTargetAtTime(v, now, tc);
    set(this.wind, 0.04 + wind.strength * 0.13 + clamp(cam.y / 300, 0, 0.12)); this.windF.frequency.setTargetAtTime(280 + wind.gust * 260 + wind.strength * 200, now, 0.6);
    set(this.rain, clamp(wx.rain, 0, 1.4) * 0.15, 0.6); set(this.roof, clamp(wx.rain, 0, 1.2) * S.roofs * 0.09, 0.6); set(this.rumble, wx.storm * 0.18, 0.8);
    const swell = 0.55 + 0.3 * Math.sin(this.t * 0.42) + 0.15 * Math.sin(this.t * 0.13 + 1);
    set(this.sea, S.sea * swell * 0.16, 0.4); set(this.wash, S.sea * swell * swell * 0.06, 0.3); set(this.river, S.river * (0.07 + 0.01 * Math.sin(this.t * 3.1)), 0.4);
    set(this.leaves, S.trees * (0.2 + wind.gust) * wind.strength * 0.08 * (engine.season === 3 ? 0.3 : 1), 0.3);
    set(this.crowd, clamp(S.talk / 8, 0, 1) * 0.06, 0.6);
    if ((this.tm.crowd -= dt) <= 0) { this.tm.crowd = 0.15; const vw = [[700, 1200], [500, 1800], [350, 900], [600, 1000]][Math.random() * 4 | 0]; this.crowdF[0].frequency.setTargetAtTime(vw[0], now, 0.08); this.crowdF[1].frequency.setTargetAtTime(vw[1], now, 0.08); this.crowdF[2].frequency.setTargetAtTime(2300 + Math.random() * 400, now, 0.1); }
    // şimşek → gecikmeli gök gürültüsü
    const flash = r3.flashV || 0; if (flash > 0.8 && this.prevFlash < 0.5) setTimeout(() => { this.play('thunder'); this.duck(0.6, 2); }, 300 + Math.random() * 1500); this.prevFlash = flash;
    const p = dt * near;
    if (night > 0.6 && engine.season !== 3 && wx.rain < 0.3 && Math.random() < p * 2.5) { const f = 4200 + Math.random() * 600; for (let i = 0; i < 3; i++) SY.tone(c, this.duckG, now + i * 0.07, { f, dur: 0.04, vol: 0.02 }); }
    if (night < 0.3 && engine.season !== 3 && wx.rain < 0.3 && Math.random() < p * 0.7 * (0.4 + S.trees)) { const f = 1800 + Math.random() * 1600, n = 1 + Math.floor(Math.random() * 3); for (let i = 0; i < n; i++) SY.tone(c, this.duckG, now + i * 0.11, { f: f * (1 + i * 0.06), dur: 0.09, vol: 0.025, slide: 300 }); }
    // ateş çıtırtısı: kamp ateşi + faal fırın/demirhaneler (konumlu)
    if ((this.tm.fire -= dt) <= 0) { this.tm.fire = rnd(0.05, 0.16); for (const f of S.fires) if (Math.random() < 0.5) this.at(f.x, f.y, f.z, (cc, g, t) => SY.crackle(cc, g, t, { vol: 0.06 * (0.5 + night) }), { type: 'crackle', prio: 0, dur: 0.1, maxDist: 30 }); }
    // olay hattı (animasyon ve fizikle eşzamanlı); yüksek hızda inceltilir
    for (const im of r3.lastImpacts || []) { if (speed > 2 && !KEEP.has(im.type) && Math.random() > 2 / speed) continue; this.event(im, speed, engine); }
    // yakın atölyeler (demirci örsü, kereste, maden)
    this.srcT -= dt;
    if (this.srcT <= 0 && r3.running) {
      this.srcT = 0.4 + Math.random() * 0.5;
      for (const b of S.smiths) if (Math.random() < 0.6) {
        if (b.kind === 'blacksmith') this.at(b.cx, b.y + 1, b.cz, (cc, g, t) => SY.modal(cc, g, t, { mat: 'metal', strength: rnd(0.8, 1.3), seed: b.id, size: 0.8, vol: 0.22 }), { prio: 1, dur: 2, maxDist: 60 });
        else if (b.kind === 'lumberMill') this.at(b.cx, b.y + 1, b.cz, (cc, g, t) => SY.noise(cc, g, t, { dur: 0.3, f: 500, q: 1.5, vol: 0.2, sweep: 300 }), { prio: 1, dur: 0.4, maxDist: 50 });
        else if (b.kind === 'mine') this.at(b.cx, b.y + 0.5, b.cz, (cc, g, t) => SY.modal(cc, g, t, { mat: 'stone', strength: 1, seed: b.id, vol: 0.2 }), { prio: 1, dur: 0.6, maxDist: 50 });
      }
    }
    this.living(dt, L, engine);
    // müzik durumu
    const R = engine.diplo && engine.diplo.raid, ev = engine.events && engine.events.history, lastF = ev && [...ev].reverse().find(h => h.k === 'festival');
    const st = R ? 'war' : performance.now() / 1000 - this.prev.deathT < 45 ? 'funeral' : lastF && engine.time - lastF.t < 600 ? 'festival' : night > 0.6 ? 'night' : 'day';
    this.music.setState(st); this.music.update(this.cfg.musicOn !== false && speed > 0);
    this.stats.voices = this.sp.active.length; this.stats.dropped = this.sp.dropped; this.stats.music = this.music.state; this.stats.env = Object.entries(this.sp.envW).filter(([, v]) => v > 0.05).map(([k, v]) => k + ':' + v.toFixed(2)).join(' ');
  }
  doScan(L, r3, e) {
    const W = e.world, S = this.scan; let trees = 0, bld = 0, sea = 0, river = 0, wcount = 0, mine = 0; S.farms = []; S.houses = []; S.fires = []; S.smiths = [];
    for (const n of W.nodes) if (n.type === 'tree' && n.alive && Math.abs(n.x - L.x) < 18 && Math.abs(n.z - L.z) < 18) trees++;
    for (const v of r3.views.values()) {
      const b = v.b, d = Math.hypot(b.cx - L.x, b.cz - L.z); if (d > 45) continue; const y = W.heightAt(b.cx, b.cz);
      if (d < 20) bld++; if (b.kind === 'mine' && d < 18) mine = 1;
      if (b.state !== 'operational') continue;
      if (b.kind === 'farm') S.farms.push({ x: b.cx, y: y + 0.6, z: b.cz, cows: b.id % 2 === 0 }); else if (b.kind === 'house') { if (d < 35) S.houses.push({ x: b.door ? b.door.x : b.cx, y: y + 0.5, z: b.door ? b.door.z : b.cz }); }
      if (v.active && (b.kind === 'blacksmith' || b.kind === 'lumberMill' || b.kind === 'mine') && d < 40) S.smiths.push({ ...b, y, kind: b.kind, cx: b.cx, cz: b.cz, id: b.id });
      for (const em of v.emitters) if ((em.kind === 'forge' || em.kind === 'oven') && v.active && d < 30) S.fires.push({ x: em.x, y: em.y, z: em.z });
    }
    if (Math.hypot(W.tc.x - L.x, W.tc.z - L.z) < 30) S.fires.push({ x: W.tc.x, y: W.heightAt(W.tc.x, W.tc.z) + 0.5, z: W.tc.z });
    if (e.cfg.orcs.enabled && Math.hypot(W.oc.x - L.x, W.oc.z - L.z) < 30) S.fires.push({ x: W.oc.x, y: W.heightAt(W.oc.x, W.oc.z) + 0.5, z: W.oc.z });
    for (let i = -10; i <= 10; i++) for (let j = -10; j <= 10; j++) { const x = L.x + i * 4, z = L.z + j * 4, c = idx(toCell(x), toCell(z)); wcount++; if (W.water[c] && !W.bridge[c]) { const w = 1 / (1 + Math.hypot(i, j) * 0.25); if (Math.abs(x - W.riverX(z)) < 16) river += w; else sea += w; } }
    let talk = 0; S.near = []; for (const s of e.sims) { if (s.hidden) continue; const d = Math.hypot(s.x - L.x, s.z - L.z); if (d < 16) { if (s.anim === 'talk' || s.anim === 'sell' || s.anim === 'buy') talk++; if (d < 25) S.near.push(s); } }
    S.trees = clamp(trees / 22, 0, 1); S.bld = bld; S.sea = clamp(sea / 12, 0, 1); S.river = clamp(river / 6, 0, 1); S.talk = talk; S.roofs = clamp(bld / 5, 0, 1); S.mine = mine; void wcount;
    const forest = S.trees, village = clamp(bld / 6, 0, 1) * (1 - mine), m = mine, open = Math.max(0.1, 1 - forest - village - m), sum = forest + village + m + open;
    this.sp.setEnv({ open: open / sum, village: village / sum, forest: forest / sum, mine: m / sum });
  }
  // canlı dünya sesleri: hayvanlar, kahkaha, çan, savaş davulu ve narası, ölüm iniltisi
  living(dt, L, e) {
    const S = this.scan, W = e.world, tm = this.tm, V = this.cfg.voices !== false, run = e.cfg ? true : true;
    const ev = e.events && e.events.history, wolves = ev && [...ev].reverse().find(h => h.k === 'wolves');
    if (wolves && e.time - wolves.t < 240 && (tm.howl -= dt) <= 0) { tm.howl = rnd(6, 14); const a = Math.random() * 6.28, r = rnd(45, 80); this.at(L.x + Math.cos(a) * r, W.heightAt(L.x + Math.cos(a) * r, L.z + Math.sin(a) * r) + 2, L.z + Math.sin(a) * r, (c, g, t) => SY.howl(c, g, t), { type: 'animal', prio: 2, dur: 3.5, maxDist: 220, ref: 30 }); }
    if (S.farms.length && (tm.animal -= dt) <= 0) { tm.animal = rnd(3, 8); const f = S.farms[Math.random() * S.farms.length | 0]; this.at(f.x + rnd(-3, 3), f.y, f.z + rnd(-3, 3), (c, g, t) => SY.cluck(c, g, t), { type: 'animal', prio: 0.5, dur: 0.6, maxDist: 45 }); }
    const cows = S.farms.filter(f => f.cows); if (cows.length && (tm.moo -= dt) <= 0) { tm.moo = rnd(9, 20); const f = cows[Math.random() * cows.length | 0]; this.at(f.x, f.y, f.z, (c, g, t) => SY.moo(c, g, t), { type: 'animal', prio: 0.5, dur: 1.8, maxDist: 70 }); }
    if (S.houses.length && (tm.dog -= dt) <= 0) { tm.dog = rnd(15, 40); const h = S.houses[Math.random() * S.houses.length | 0]; this.at(h.x, h.y, h.z, (c, g, t) => SY.bark(c, g, t), { type: 'animal', prio: 0.5, dur: 0.8, maxDist: 60 }); }
    if (V && (tm.laugh -= dt) <= 0) { tm.laugh = 1; for (const s of S.near) if ((s.anim === 'cheer' || s.anim === 'play' || s.anim === 'talk') && Math.random() < 0.05) { this.at(s.x, W.heightAt(s.x, s.z) + 1.6, s.z, (c, g, t) => SY.voice(c, g, t, { kind: 'laugh', who: this.who(s), vol: 0.1 }), { type: 'voice', prio: 1, dur: 1, maxDist: 35 }); break; } }
    // çanlar: şafak (06:00) ve öğle (12:00); obada davul işareti
    const m = e.minuteOfDay, pm = this.prev.min; this.prev.min = m;
    const crossed = h => pm >= 0 && pm !== m && ((pm < h && m >= h) || (pm > m && (m >= h || pm < h)));
    if (crossed(360) || crossed(720)) {
      const n = crossed(720) ? 4 : 3, ty = W.heightAt(W.tc.x, W.tc.z) + 8;
      for (let i = 0; i < n; i++) this.at(W.tc.x, ty, W.tc.z, (c, g, t) => SY.bell(c, g, t, { f: 196 }), { prio: 3, dur: 4.5, maxDist: 600, ref: 60, delay: i * 2.2 });
      if (e.cfg.orcs.enabled) for (let i = 0; i < 3; i++) this.at(W.oc.x, W.heightAt(W.oc.x, W.oc.z) + 1, W.oc.z, (c, g, t) => SY.drum(c, g, t, { f: 55, vol: 0.5 }), { prio: 2, dur: 0.6, maxDist: 400, ref: 40, delay: i * 0.55 });
    }
    // cenaze çanı
    const H = e.health; if (this.prev.buried >= 0 && H.buried > this.prev.buried) for (let i = 0; i < 2; i++) this.at(W.tc.x, W.heightAt(W.tc.x, W.tc.z) + 8, W.tc.z, (c, g, t) => SY.bell(c, g, t, { f: 147, vol: 0.18 }), { prio: 3, dur: 4.5, maxDist: 600, ref: 60, delay: i * 3.2 });
    this.prev.buried = H.buried;
    if (this.prev.deaths >= 0 && H.totalDeaths > this.prev.deaths) { this.prev.deathT = performance.now() / 1000; const cp = H.corpses[H.corpses.length - 1]; if (cp && V) this.at(cp.x, W.heightAt(cp.x, cp.z) + 0.5, cp.z, (c, g, t) => SY.voice(c, g, t, { kind: 'groan', who: { sex: cp.sex, orc: cp.faction === 'orc' }, vol: 0.12 }), { type: 'voice', prio: 2, dur: 1.2, maxDist: 50 }); }
    this.prev.deaths = H.totalDeaths;
    // baskın: savaş davulu baskıncıların ortasında; başlangıçta savaş naraları
    const R = e.diplo && e.diplo.raid;
    if (R && R !== this.prev.raid && V) { const rs = [...R.raiders].map(id => e.simById(id)).filter(Boolean).slice(0, 4); rs.forEach((s, i) => this.at(s.x, W.heightAt(s.x, s.z) + 1.6, s.z, (c, g, t) => SY.voice(c, g, t, { kind: 'shout', who: this.who(s), vol: 0.16 }), { type: 'voice', prio: 3, dur: 1, maxDist: 120, ref: 12, delay: i * rnd(0.15, 0.4) })); }
    this.prev.raid = R;
    if (R && run && (tm.drum -= dt) <= 0) {
      tm.drum = 60 / 100; let x = 0, z = 0, n = 0; for (const id of R.raiders) { const s = e.simById(id); if (s) { x += s.x; z += s.z; n++; } }
      if (n) { x /= n; z /= n; const beat = (this.beat = ((this.beat || 0) + 1) % 4); this.at(x, W.heightAt(x, z) + 1, z, (c, g, t) => { SY.drum(c, g, t, { f: beat === 0 ? 50 : 70, vol: beat === 0 ? 0.55 : 0.35 }); if (beat === 2) SY.drum(c, g, t + 0.15, { f: 70, vol: 0.25 }); }, { prio: 2, dur: 0.6, maxDist: 250, ref: 25 }); }
    }
  }
  // ---- kendi kendini sınama: her sentezi OfflineAudioContext'te çizip tepe/NaN denetler ----
  async selfTest() {
    const OC = window.OfflineAudioContext || window.webkitOfflineAudioContext; if (!OC) return { error: 'OfflineAudioContext yok' };
    const sr = 22050, tests = {
      modalWood: (c, o) => SY.modal(c, o, 0.05, { mat: 'wood', strength: 1.5 }), modalStone: (c, o) => SY.modal(c, o, 0.05, { mat: 'stone' }), modalMetal: (c, o) => SY.modal(c, o, 0.05, { mat: 'metal', strength: 2 }),
      modalFlesh: (c, o) => SY.modal(c, o, 0.05, { mat: 'flesh' }), swoosh: (c, o) => SY.swoosh(c, o, 0.05, { v: 1.4 }), creak: (c, o) => SY.creak(c, o, 0.05), crack: (c, o) => SY.crack(c, o, 0.05),
      boom: (c, o) => SY.boom(c, o, 0.05, { v: 8 }), splash: (c, o) => SY.splash(c, o, 0.05), thud: (c, o) => SY.thud(c, o, 0.05), bell: (c, o) => SY.bell(c, o, 0.05), drum: (c, o) => SY.drum(c, o, 0.05),
      howl: (c, o) => SY.howl(c, o, 0.05), moo: (c, o) => SY.moo(c, o, 0.05), cluck: (c, o) => SY.cluck(c, o, 0.05), bark: (c, o) => SY.bark(c, o, 0.05),
      ...Object.fromEntries(['grass', 'dirt', 'stone', 'wood', 'snow', 'mud'].map(s => ['step_' + s, (c, o) => SY.footstep(c, o, 0.05, { surface: s, run: 1 })])),
      ...Object.fromEntries(['grunt', 'pain', 'surprise', 'laugh', 'shout', 'groan'].map(k => ['voice_' + k, (c, o) => SY.voice(c, o, 0.05, { kind: k, who: { sex: 'f' } })])),
      voiceOrc: (c, o) => SY.voice(c, o, 0.05, { kind: 'shout', who: { orc: true } }),
      spatialReverb: (c, o) => { const sp = new Spatial(c, o, { reverb: true }); sp.setListener({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 }, { x: 0, y: 1, z: 0 }); sp.setEnv({ open: 0.3, village: 0.3, forest: 0.2, mine: 0.2 }); const g = sp.voice(5, 0, -3, { dur: 1 }); SY.modal(c, g, 0.05, { mat: 'wood' }); },
      music: (c, o) => { const m = new MusicDirector(c, o); for (const s of ['day', 'war', 'festival']) { m.setState(s); m.t = 0.05; } m.update(true, 4); },
    };
    const out = {};
    for (const [name, fn] of Object.entries(tests)) {
      try {
        const c = new OC(2, sr * 4.5, sr), g = c.createGain(); g.connect(c.destination); fn(c, g);
        const buf = await c.startRendering(); let peak = 0, nan = false;
        for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < d.length; i++) { const v = d[i]; if (v !== v) { nan = true; break; } const a = v < 0 ? -v : v; if (a > peak) peak = a; } }
        out[name] = { peak: +peak.toFixed(3), nan, ok: !nan && peak > 1e-4 && peak < 4 };
      } catch (err) { out[name] = { ok: false, error: String(err.message || err) }; }
    }
    return out;
  }
}
