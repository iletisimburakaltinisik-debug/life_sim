// =====================================================================
// SES MOTORU — tamamen Web Audio ile sentezlenir (ses dosyası yok)
// Ortam: rüzgâr, yağmur, cırcır böcekleri, kuşlar, ateş çıtırtısı
// Yakın kaynaklar: örs, balta, çekiç (kameraya en yakın faal binalar)
// Olaylar: suç, yakalanma, iyilik, açılış, iflas, mevsim, gök gürültüsü
// =====================================================================
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

export class AudioManager {
  constructor(cfg) {
    this.cfg = cfg; this.ctx = null; this.muted = !cfg.enabled; this.last = {}; this.t = 0; this.prevFlash = 0; this.srcT = 0;
  }
  // Tarayıcılar sesi yalnızca bir kullanıcı etkileşiminden sonra başlatır
  init() {
    if (this.ctx) return; const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC();
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.connect(c.destination);
    this.master = c.createGain(); this.master.connect(comp);
    this.amb = c.createGain(); this.amb.connect(this.master); this.sfx = c.createGain(); this.sfx.connect(this.master);
    this.applyVolume();
    const len = c.sampleRate * 2, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;
    const loop = (filters, gain) => { const s = c.createBufferSource(); s.buffer = buf; s.loop = true; let n = s; for (const f of filters) { n.connect(f); n = f; } const g = c.createGain(); g.gain.value = 0; n.connect(g); g.connect(gain); s.start(); return g; };
    const bp = (f, q) => { const x = c.createBiquadFilter(); x.type = 'bandpass'; x.frequency.value = f; x.Q.value = q; return x; };
    const lp = f => { const x = c.createBiquadFilter(); x.type = 'lowpass'; x.frequency.value = f; return x; };
    const hp = f => { const x = c.createBiquadFilter(); x.type = 'highpass'; x.frequency.value = f; return x; };
    this.windF = bp(400, 0.7); this.wind = loop([this.windF], this.amb);
    this.rain = loop([hp(900), lp(7000)], this.amb);
    this.rumble = loop([lp(160)], this.amb); // fırtına uğultusu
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
  }
  setMuted(m) { this.muted = m; if (!m) this.init(); this.applyVolume(); }
  // ---- sentez yapı taşları ----
  tone(freq, dur, { type = 'sine', vol = 0.2, at = 0, slide = 0, attack = 0.005, bus = this.sfx } = {}) {
    const c = this.ctx, t0 = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t0); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + attack); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(bus); o.start(t0); o.stop(t0 + dur + 0.05);
  }
  burst(dur, { f = 1000, q = 1, vol = 0.2, at = 0, type = 'bandpass', bus = this.sfx, decay = true } = {}) {
    const c = this.ctx, t0 = c.currentTime + at, s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; s.playbackRate.value = 0.7 + Math.random() * 0.6; fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    g.gain.setValueAtTime(decay ? vol : 0.0001, t0); if (!decay) g.gain.exponentialRampToValueAtTime(vol, t0 + dur * 0.15);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(fl); fl.connect(g); g.connect(bus); s.start(t0, Math.random() * 1.5); s.stop(t0 + dur + 0.05);
  }
  // ---- olay sesleri ----
  play(type, k = 1, gap = 0.7) {
    if (!this.ctx || this.muted) return;
    const now = performance.now() / 1000; if (now - (this.last[type] || 0) < gap) return; this.last[type] = now;
    const T = (f, d, o) => this.tone(f, d, { ...o, vol: (o?.vol ?? 0.2) * k });
    const Bn = (d, o) => this.burst(d, { ...o, vol: (o?.vol ?? 0.2) * k });
    switch (type) {
      case 'good': T(1046.5, 1.2, { vol: 0.12 }); T(1568, 1.0, { vol: 0.07, at: 0.06 }); T(2093, 0.8, { vol: 0.04, at: 0.12 }); break;
      case 'crime': T(220, 0.35, { type: 'sawtooth', vol: 0.07, slide: -60 }); T(233, 0.35, { type: 'sawtooth', vol: 0.06, at: 0.02, slide: -60 }); break;
      case 'caught': for (let k = 0; k < 3; k++) T(880, 0.22, { type: 'triangle', vol: 0.12, at: k * 0.16 }); break;
      case 'opened': [523.3, 659.3, 784, 1046.5].forEach((f, k) => T(f, 0.5, { type: 'triangle', vol: 0.09, at: k * 0.09 })); break;
      case 'bankrupt': [392, 311.1, 261.6].forEach((f, k) => T(f, 0.6, { type: 'triangle', vol: 0.1, at: k * 0.16 })); break;
      case 'season': [261.6, 329.6, 392, 523.3].forEach(f => T(f, 2.2, { vol: 0.05, attack: 0.4 })); break;
      case 'exile': T(110, 0.5, { vol: 0.2, slide: -40 }); this.burst(0.4, { f: 200, vol: 0.15, type: 'lowpass' }); break;
      case 'warn': T(659.3, 0.18, { type: 'square', vol: 0.05 }); T(523.3, 0.25, { type: 'square', vol: 0.05, at: 0.15 }); break;
      case 'alert': T(880, 0.12, { vol: 0.06 }); break;
      case 'warhorn': T(110, 2.2, { type: 'sawtooth', vol: 0.09, attack: 0.25, slide: -8 }); T(165, 2.0, { type: 'sawtooth', vol: 0.05, attack: 0.3, at: 0.05 }); this.burst(2, { f: 300, vol: 0.05, type: 'lowpass', decay: false }); break;
      case 'clash': T(2400 + Math.random() * 900, 0.18, { type: 'square', vol: 0.03 }); T(3300 + Math.random() * 600, 0.12, { vol: 0.03 }); this.burst(0.05, { f: 5000, q: 2, vol: 0.08 }); break;
      case 'death': T(196, 2.4, { vol: 0.12 }); T(293.7, 2.0, { vol: 0.05, at: 0.02 }); break;
      case 'burial': this.burst(0.25, { f: 280, vol: 0.18, type: 'lowpass' }); T(392, 1.4, { vol: 0.04, at: 0.2 }); break;
      case 'peace': [392, 493.9, 587.3, 784].forEach((f, k) => T(f, 1.2, { type: 'triangle', vol: 0.07, at: k * 0.14 })); break;
      case 'thunk': Bn(0.09, { f: 650, q: 1.2, vol: 0.32 }); T(150 + Math.random() * 30, 0.12, { vol: 0.16, slide: -60 }); break; // balta odunda
      case 'clink': T(2200 + Math.random() * 600, 0.16, { type: 'triangle', vol: 0.07 }); Bn(0.05, { f: 3500, q: 2, vol: 0.12 }); break; // kazma taşta
      case 'knock': Bn(0.05, { f: 1100, q: 2.5, vol: 0.2 }); T(220, 0.06, { vol: 0.06 }); break; // çekiç
      case 'dirt': Bn(0.14, { f: 420, q: 0.8, vol: 0.18, type: 'lowpass' }); break; // kürek
      case 'hit': T(2600 + Math.random() * 900, 0.14, { type: 'square', vol: 0.035 }); Bn(0.06, { f: 4200, q: 2, vol: 0.12 }); Bn(0.08, { f: 300, vol: 0.1, type: 'lowpass' }); break; // kılıç darbesi
      case 'treeFall': Bn(1.6, { f: 180, vol: 0.45, type: 'lowpass' }); T(320, 0.9, { type: 'sawtooth', vol: 0.03, slide: -200 }); break; // gıcırtı + gümbürtü
      case 'thunder': this.burst(3.2, { f: 140, vol: 0.55, type: 'lowpass', bus: this.amb }); this.burst(1.2, { f: 400, vol: 0.25, type: 'lowpass', at: 0.05, bus: this.amb }); break;
    }
  }
  // ---- her kare: ortam katmanları ve yakın kaynaklar ----
  update(dt, r3, engine) {
    if (!this.ctx || this.muted) return;
    const c = this.ctx, now = c.currentTime, wx = r3.wx, night = r3.night || 0;
    const cam = r3.camera.position, tgt = r3.camCtl.controls.target, dist = cam.distanceTo(tgt), near = clamp(1.3 - dist / 120, 0.15, 1);
    this.t += dt;
    // rüzgâr: hava ve kamera yüksekliğiyle güçlenir
    this.wind.gain.setTargetAtTime(0.05 + wx.wind * 0.12 + clamp(cam.y / 300, 0, 0.12), now, 0.5);
    this.windF.frequency.setTargetAtTime(300 + Math.sin(this.t * 0.23) * 120 + wx.wind * 250, now, 0.8);
    this.rain.gain.setTargetAtTime(clamp(wx.rain, 0, 1.4) * 0.16, now, 0.6);
    this.rumble.gain.setTargetAtTime(wx.storm * 0.18, now, 0.8);
    // şimşek → gecikmeli gök gürültüsü
    const fl = r3.flashV || 0; if (fl > 0.8 && this.prevFlash < 0.5) setTimeout(() => this.play('thunder'), 300 + Math.random() * 1500); this.prevFlash = fl;
    const p = dt * near;
    // gece cırcır böcekleri (soğukta ve yağmurda susarlar)
    if (night > 0.6 && engine.season !== 3 && wx.rain < 0.3 && Math.random() < p * 2.5) { const f = 4200 + Math.random() * 600; for (let k = 0; k < 3; k++) this.tone(f, 0.04, { vol: 0.02, at: k * 0.07, bus: this.amb }); }
    // gündüz kuşlar
    if (night < 0.3 && engine.season !== 3 && wx.rain < 0.3 && Math.random() < p * 0.7) { const f = 1800 + Math.random() * 1600, n = 1 + Math.floor(Math.random() * 3); for (let k = 0; k < n; k++) this.tone(f * (1 + k * 0.05), 0.09, { vol: 0.025, at: k * 0.13, slide: 700, bus: this.amb }); }
    // kamp ateşi çıtırtısı (yakınlığa göre)
    const W = engine.world, fd = Math.hypot(tgt.x - W.tc.x, tgt.z - W.tc.z);
    const fireK = clamp(1 - fd / 35, 0, 1) * near * (0.4 + night);
    if (fireK > 0.02 && Math.random() < dt * 9 * fireK) this.burst(0.03 + Math.random() * 0.05, { f: 2500 + Math.random() * 2500, q: 3, vol: 0.05 * fireK, bus: this.amb });
    // animasyonla eşzamanlı vuruş sesleri (uzaklığa göre kısılır)
    const SND = { chop: 'thunk', mine: 'clink', hammer: 'knock', build: 'knock', dig: 'dirt', farm: 'dirt', attack: 'hit', treeFall: 'treeFall' };
    for (const im of r3.lastImpacts || []) { const snd = SND[im.type]; if (!snd) continue; const dd = Math.hypot(im.x - tgt.x, im.z - tgt.z), kk = clamp(1 - dd / 55, 0, 1) * near; if (kk > 0.05) this.play(snd, kk, snd === 'treeFall' ? 0.5 : 0.06); }
    // yakın atölyeler (simülasyon çalışıyorsa)
    this.srcT -= dt;
    if (this.srcT <= 0 && r3.running) {
      this.srcT = 0.35 + Math.random() * 0.5;
      let best = null, bd = 45;
      for (const v of r3.views.values()) {
        const b = v.b; if (!v.active && b.state !== 'construction') continue;
        if (b.state === 'construction' && engine.time - (b._lastWork || -99) > 3) continue;
        const d = Math.hypot(b.cx - tgt.x, b.cz - tgt.z); if (d < bd) { bd = d; best = b; }
      }
      if (best) {
        const k = clamp(1 - bd / 45, 0, 1) * near;
        if (best.kind === 'blacksmith') { this.tone(1760, 0.5, { type: 'triangle', vol: 0.05 * k }); this.tone(2637, 0.35, { vol: 0.03 * k }); }
        else if (best.kind === 'lumberMill') this.burst(0.12, { f: 500, q: 1.5, vol: 0.18 * k });
        else if (best.state === 'construction') { this.burst(0.06, { f: 900, q: 2, vol: 0.16 * k }); this.tone(180, 0.08, { vol: 0.06 * k }); }
        else if (best.kind === 'mine') this.burst(0.08, { f: 1300, q: 4, vol: 0.12 * k });
      }
    }
  }
}
