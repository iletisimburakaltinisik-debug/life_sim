// =====================================================================
// PPO (Proximal Policy Optimization) — maskeli ayrık eylemler, GAE,
// kırpılmış amaç, ayrı politika/değer ağları. Parametre paylaşımı:
// tüm PPO Sim'leri tek politikayı kullanır ve birlikte deneyim toplar.
// Eğitim Node'da (tools/train_ppo.mjs), çıkarım tarayıcıda yapılır.
// =====================================================================
import { MLP, Adam, maskedSoftmax } from './nn.js';

export class PPOTrainer {
  constructor(obsDim, nAct, o = {}) {
    this.o = Object.assign({ gamma: 0.96, lam: 0.92, clip: 0.2, epochs: 4, mb: 256, batch: 4096, lrPi: 3e-4, lrV: 1e-3, ent: 0.01, hidden: 64 }, o);
    const rng = o.rng || Math.random;
    this.pi = new MLP([obsDim, this.o.hidden, this.o.hidden, nAct], rng, 0.01);
    this.v = new MLP([obsDim, this.o.hidden, this.o.hidden, 1], rng, 1);
    this.optPi = new Adam(this.pi, this.o.lrPi); this.optV = new Adam(this.v, this.o.lrV);
    this.traj = new Map(); this.done = []; this.steps = 0; this.updates = 0; this.log = [];
  }
  act(obs, mask, greedy = false, temp = 1) {
    const logits = this.pi.predict(obs), p = maskedSoftmax(temp === 1 ? logits : logits.map(x => x / temp), mask);
    let a = 0;
    if (greedy) { let b = -1; for (let i = 0; i < p.length; i++) if (p[i] > b) { b = p[i]; a = i; } }
    else { let r = Math.random(); for (let i = 0; i < p.length; i++) { r -= p[i]; if (r <= 0 && mask[i]) { a = i; break; } a = mask[i] ? i : a; } }
    return { a, logp: Math.log(Math.max(1e-9, p[a])), v: this.v.predict(obs)[0], p };
  }
  // bir Sim'in yeni kararı: önceki adımın ödülünü kapat, yeni adımı aç
  record(id, obs, mask, a, logp, v, rewardForPrev) {
    let T = this.traj.get(id); if (!T) { T = []; this.traj.set(id, T); }
    if (T.length && T[T.length - 1].r == null) T[T.length - 1].r = rewardForPrev;
    T.push({ obs, mask, a, logp, v, r: null, done: false }); this.steps++;
  }
  terminal(id, r) { // ölüm: bölüm sonu
    const T = this.traj.get(id); if (!T || !T.length) return;
    const last = T[T.length - 1]; last.r = (last.r ?? 0) + r; last.done = true;
    this.done.push(T); this.traj.delete(id);
  }
  ready() { let n = 0; for (const T of this.done) n += T.length; for (const T of this.traj.values()) n += T.length; return n >= this.o.batch; }
  // GAE ile avantajlar; açık yörüngeler son değerle önyüklenir
  collect() {
    const S = [];
    const proc = (T, open) => {
      const steps = open ? T.slice(0, -1) : T; if (!steps.length) return;
      const lastV = open ? T[T.length - 1].v : 0; let gae = 0;
      for (let t = steps.length - 1; t >= 0; t--) {
        const st = steps[t], nv = t === steps.length - 1 ? (st.done ? 0 : lastV) : steps[t + 1].v, r = st.r ?? 0;
        const delta = r + this.o.gamma * nv * (st.done ? 0 : 1) - st.v; gae = delta + this.o.gamma * this.o.lam * (st.done ? 0 : 1) * gae;
        st.adv = gae; st.ret = gae + st.v; S.push(st);
      }
    };
    for (const T of this.done) proc(T, false);
    for (const [id, T] of this.traj) { if (T.length > 1 && T[T.length - 2].r != null) { proc(T, true); this.traj.set(id, [T[T.length - 1]]); } }
    this.done = [];
    return S;
  }
  update() {
    const S = this.collect(); if (S.length < 64) return null;
    let m = 0, sd = 0; for (const s of S) m += s.adv; m /= S.length; for (const s of S) sd += (s.adv - m) ** 2; sd = Math.sqrt(sd / S.length) + 1e-8;
    for (const s of S) s.nadv = (s.adv - m) / sd;
    let piLoss = 0, vLoss = 0, ent = 0, kl = 0, cnt = 0;
    for (let ep = 0; ep < this.o.epochs; ep++) {
      for (let i = S.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [S[i], S[j]] = [S[j], S[i]]; }
      for (let k = 0; k < S.length; k += this.o.mb) {
        const B = S.slice(k, k + this.o.mb), gP = this.pi.zeroGrad(), gV = this.v.zeroGrad();
        for (const st of B) {
          const acts = this.pi.forward(st.obs), logits = acts[acts.length - 1], p = maskedSoftmax(logits, st.mask);
          const lp = Math.log(Math.max(1e-9, p[st.a])), ratio = Math.exp(lp - st.logp), A = st.nadv;
          const clipped = (A >= 0 && ratio > 1 + this.o.clip) || (A < 0 && ratio < 1 - this.o.clip);
          // politika gradyanı (log-softmax türevi) + entropi bonusu
          const d = new Float64Array(logits.length);
          let H = 0; for (let i = 0; i < p.length; i++) if (st.mask[i] && p[i] > 0) H -= p[i] * Math.log(p[i]);
          for (let i = 0; i < p.length; i++) {
            if (!st.mask[i]) continue;
            const dlogp = (i === st.a ? 1 : 0) - p[i];
            const dH = -p[i] * (Math.log(Math.max(1e-9, p[i])) + H);
            d[i] = -(clipped ? 0 : A * ratio * dlogp) - this.o.ent * dH;
          }
          this.pi.backward(acts, d, gP);
          const va = this.v.forward(st.obs), vv = va[va.length - 1][0];
          this.v.backward(va, [vv - st.ret], gV);
          piLoss += -Math.min(ratio * A, Math.max(Math.min(ratio, 1 + this.o.clip), 1 - this.o.clip) * A); vLoss += 0.5 * (vv - st.ret) ** 2; ent += H; kl += st.logp - lp; cnt++;
        }
        this.optPi.step(gP, 1 / B.length); this.optV.step(gV, 1 / B.length);
      }
    }
    this.updates++;
    const R = S.reduce((a, s) => a + (s.r ?? 0), 0) / S.length;
    const info = { update: this.updates, samples: S.length, meanReward: R, piLoss: piLoss / cnt, vLoss: vLoss / cnt, entropy: ent / cnt, kl: kl / cnt };
    this.log.push(info); return info;
  }
  exportModel(meta = {}) { return { type: 'ppo-masked-mlp', pi: this.pi.toJSON(), v: this.v.toJSON(), meta: { ...meta, updates: this.updates, steps: this.steps } }; }
}
