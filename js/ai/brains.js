// =====================================================================
// BEYİN SİSTEMİ — her Sim'in karar modelini seçer ve etiketler.
//   rules   : Kural tabanlı (if-else + elle ayarlanmış skorlar) — eski sistem, değişmedi
//   utility : Utility AI (tepki eğrileri, çarpımsal değerlendirmeler, atalet)
//   goap    : GOAP (hedef seçimi + A* ile sembolik eylem planlama)
//   ppo     : PPO pekiştirmeli öğrenme (önceden eğitilmiş politika ağı, çıkarım)
//   bandit  : LinUCB bağlamsal haydut (simülasyon sırasında anında öğrenir)
// Tüm beyinler aynı "uygulanabilir eylem" listesinden (maske) seçer.
// =====================================================================
import { ACTIONS, A_INDEX, OBS_DIM, observe, wellbeing, wealthOf, maskFrom } from './features.js';
import { MLP, maskedSoftmax } from './nn.js';

export const BRAINS = {
  rules:   { name: 'Kural tabanlı', short: 'IF-ELSE', color: '#a89f8c', learn: 'Öğrenmez', desc: 'Klasik if-else kuralları ve elle ayarlanmış sabit skorlar (orijinal sistem).' },
  utility: { name: 'Utility AI', short: 'UTILITY', color: '#338ced', learn: 'Öğrenmez', desc: 'Her eylem için ihtiyaç eğrileri çarpılır; en yüksek fayda seçilir, mevcut işe atalet bonusu verilir.' },
  goap:    { name: 'GOAP', short: 'GOAP', color: '#e76624', learn: 'Öğrenmez (planlar)', desc: 'En acil hedefi seçer (tokluk, dinlenme, barınak, servet…) ve A* ile eylem zinciri planlar.' },
  ppo:     { name: 'PPO (RL)', short: 'PPO', color: '#00a888', learn: 'Önceden eğitildi', desc: 'Hedefi iyilik hâli (tokluk, enerji, barınma, para, iş, ev). Simülasyondan önce PPO ile eğitildi; burada yalnızca çıkarım yapar.' },
  ppoWealth: { name: 'PPO-Servet', short: 'PPO-₺', color: '#e24d8b', learn: 'Önceden eğitildi', desc: 'Hedefi azami servet: ödül net servetin (para + mal + işletme + ev) logaritmik büyümesi. Ahlak ve konfor ödülde yok; yalnızca ölüm (−10) ve açlık sınırı (tokluk < 20) cezalı — çünkü ölü biri servet biriktiremez.' },
  bandit:  { name: 'LinUCB bandit', short: 'BANDIT', color: '#d28e05', learn: 'Anında öğrenir', desc: 'Doğrusal bağlamsal haydut: Utility AI ön bilgisinin üstüne, her kararın iyilik hâline etkisinden simülasyon sırasında düzeltme öğrenir (halk başına ortak model).' },
};
export const BRAIN_KEYS = Object.keys(BRAINS);

const clamp01 = x => x < 0 ? 0 : x > 1 ? 1 : x;
const logistic = (x, k, m) => 1 / (1 + Math.exp(-k * (x - m)));

// ---------------- LinUCB ----------------
class LinUCB {
  constructor(d, nA, alpha = 0.25, lambda = 2) {
    this.d = d; this.alpha = alpha; this.Ainv = []; this.bv = []; this.n = new Array(nA).fill(0);
    for (let a = 0; a < nA; a++) { const M = new Float64Array(d * d); for (let i = 0; i < d; i++) M[i * d + i] = 1 / lambda; this.Ainv.push(M); this.bv.push(new Float64Array(d)); }
  }
  score(a, x) {
    const d = this.d, A = this.Ainv[a], b = this.bv[a]; let mean = 0, var_ = 0;
    const Ax = new Float64Array(d); for (let i = 0; i < d; i++) { let s = 0; for (let j = 0; j < d; j++) s += A[i * d + j] * x[j]; Ax[i] = s; }
    for (let i = 0; i < d; i++) { mean += Ax[i] * b[i]; var_ += x[i] * Ax[i]; } // θ = A⁻¹b → θ·x = (A⁻¹x)·b
    return { mean, ucb: mean + this.alpha * Math.sqrt(Math.max(0, var_)) };
  }
  update(a, x, r) { // Sherman-Morrison ile A⁻¹ güncellemesi
    const d = this.d, A = this.Ainv[a]; const Ax = new Float64Array(d); let den = 1;
    for (let i = 0; i < d; i++) { let s = 0; for (let j = 0; j < d; j++) s += A[i * d + j] * x[j]; Ax[i] = s; den += x[i] * s; }
    for (let i = 0; i < d; i++) for (let j = 0; j < d; j++) A[i * d + j] -= Ax[i] * Ax[j] / den;
    for (let i = 0; i < d; i++) this.bv[a][i] += r * x[i]; this.n[a]++;
  }
}

// ---------------- GOAP: sembolik dünya ve eylemler ----------------
const GOAP_ACTIONS = [
  { k: 'eat', pre: ['hasFood'], eff: ['fed'], c: 1 }, { k: 'buyFood', pre: ['hasMoney'], eff: ['hasFood'], c: 2 }, { k: 'forage', pre: [], eff: ['hasFood'], c: 4 },
  { k: 'sleep', pre: [], eff: ['rested'], c: 1 }, { k: 'rest', pre: [], eff: ['rested'], c: 2 }, { k: 'sickRest', pre: [], eff: ['healthy'], c: 1 },
  { k: 'work', pre: ['employed'], eff: ['hasMoney', 'wealthy'], c: 3 }, { k: 'ownerWork', pre: [], eff: ['hasMoney', 'wealthy'], c: 3 }, { k: 'manageSite', pre: [], eff: ['wealthy'], c: 3 },
  { k: 'findJob', pre: [], eff: ['employed'], c: 3 }, { k: 'gather', pre: [], eff: ['hasGoods'], c: 3 }, { k: 'sell', pre: ['hasGoods'], eff: ['hasMoney'], c: 1 },
  { k: 'rent', pre: ['hasMoney'], eff: ['housed'], c: 1 }, { k: 'foundHouse', pre: ['hasMoney'], eff: ['housed'], c: 6 }, { k: 'buildHouse', pre: [], eff: ['housed'], c: 4 },
  { k: 'socialize', pre: [], eff: ['social'], c: 1 }, { k: 'firewood', pre: [], eff: ['warm'], c: 2 },
  { k: 'found', pre: ['hasMoney'], eff: ['wealthy'], c: 5 }, { k: 'invest', pre: ['hasMoney'], eff: ['wealthy'], c: 4 }, { k: 'rental', pre: ['hasMoney'], eff: ['wealthy'], c: 5 }, { k: 'inject', pre: ['hasMoney'], eff: ['wealthy'], c: 4 },
  { k: 'learn', pre: [], eff: ['employed'], c: 5 }, { k: 'charity', pre: ['hasMoney'], eff: ['virtue'], c: 1 }, { k: 'feed', pre: ['hasFood'], eff: ['virtue'], c: 1 },
  { k: 'volunteer', pre: [], eff: ['virtue'], c: 2 }, { k: 'donate', pre: ['hasMoney'], eff: ['virtue'], c: 2 },
  { k: 'steal', pre: [], eff: ['hasMoney', 'greed'], c: 3 }, { k: 'rob', pre: [], eff: ['hasMoney', 'hasGoods', 'greed'], c: 4 }, { k: 'assault', pre: [], eff: ['greed'], c: 3 }, { k: 'idle', pre: [], eff: [], c: 9 },
];
const GOAL_TR = { fed: 'Karnını doyurmak', rested: 'Dinlenmek', healthy: 'İyileşmek', housed: 'Barınak bulmak', wealthy: 'Servet edinmek', social: 'Arkadaş edinmek', warm: 'Evi ısıtmak', virtue: 'İyilik yapmak', greed: 'Hırsını tatmin etmek' };
const ACT_TR = { sleep: 'uyu', rest: 'dinlen', eat: 'ye', buyFood: 'yiyecek al', forage: 'topla', work: 'çalış', manageSite: 'şantiye yönet', ownerWork: 'işletmede çalış', buildHouse: 'ev yap', findJob: 'iş bul', gather: 'hammadde topla', sell: 'sat', found: 'işletme kur', invest: 'yatırım yap', rent: 'kirala', foundHouse: 'arsa al', firewood: 'odun getir', inject: 'sermaye aktar', rental: 'kiralık ev yap', socialize: 'sohbet et', learn: 'çırak ol', idle: 'bekle', steal: 'çal', rob: 'soy', assault: 'saldır', charity: 'sadaka ver', feed: 'doyur', volunteer: 'gönüllü çalış', donate: 'bağış yap', sickRest: 'hasta yat' };
export const actName = k => ACT_TR[k] || k;

export class BrainSystem {
  constructor(engine) {
    this.e = engine; this.models = {}; this.metas = {}; this.trainers = {}; this.temp = 0.6;
    this.bandits = { human: new LinUCB(OBS_DIM, ACTIONS.length), orc: new LinUCB(OBS_DIM, ACTIONS.length) };
    this.deaths = Object.fromEntries(BRAIN_KEYS.map(k => [k, 0])); this.history = [];
    // doğal seçilim: beyin türü soydan geçer; doğum, ölüm, mutasyon ve günlük nüfus kaydı
    this.births = Object.fromEntries(BRAIN_KEYS.map(k => [k, 0])); this.mutations = 0; this.evo = []; this.extinct = {}; this.founders = null;
  }
  get cfg() { return this.e.cfg.ai; }
  get model() { return this.models.ppo || null; } get modelMeta() { return this.metas.ppo || null; }
  get trainer() { return this.trainers.ppo || null; } set trainer(t) { this.trainers.ppo = t; }
  loadModel(json, key = 'ppo') { if (!json || !json.pi) return false; this.models[key] = MLP.fromJSON(json.pi); this.metas[key] = json.meta || {}; return true; }
  isPPO(b) { return b === 'ppo' || b === 'ppoWealth'; }
  assign(s, parent) {
    const rng = this.e.rng, I = this.e.cfg.chaos.individuality;
    // bireysellik: kalıcı kişisel eylem eğilimleri ve mizaç (karar sıcaklığı); çocuk ebeveyninkine benzer
    s.quirks = ACTIONS.map((_, i) => (parent?.quirks ? parent.quirks[i] * 0.5 : 0) + rng.normal() * 0.35 * I);
    s.temperament = Math.max(0.35, (parent?.temperament ?? 0.8) * (parent ? 0.5 : 0) + (parent ? 0.4 : 0.8) + rng.normal() * 0.22 * I);
    s.exp = new Float32Array(ACTIONS.length); s.recentActs = [];
    s.gen = parent ? (parent.gen || 0) + 1 : 0; // nesil: kurucular 0
    if (parent && parent.brain) {
      if (rng.chance(this.cfg.inherit ?? 1)) { s.brain = parent.brain; return; }
      this.mutations++; // mutasyon: başlangıç dağılımından rastgele bir beyin
    }
    s.brain = rng.weighted(this.cfg.mix);
  }
  onBirth(c) { this.births[c.brain || 'rules']++; }
  // nüfus sayımı (çocuklar dahil): soyların yarışı
  census() {
    const n = Object.fromEntries(BRAIN_KEYS.map(k => [k, 0])), gen = Object.fromEntries(BRAIN_KEYS.map(k => [k, 0])), maxGen = { ...gen }, fac = { human: { ...n }, orc: { ...n } };
    for (const s of this.e.sims) { const b = s.brain || 'rules'; n[b]++; gen[b] += s.gen || 0; maxGen[b] = Math.max(maxGen[b], s.gen || 0); (fac[s.faction] || fac.human)[b]++; }
    for (const k of BRAIN_KEYS) gen[k] = n[k] ? gen[k] / n[k] : 0;
    return { n, gen, maxGen, fac, total: this.e.sims.length };
  }
  // günlük kayıt (uzun simülasyonlar için seyrekleştirilir: en fazla ~1500 nokta)
  evoSnap() {
    const c = this.census(), day = this.e.day;
    if (!this.founders) this.founders = { ...c.n };
    for (const k of BRAIN_KEYS) if (!c.n[k] && this.founders[k] && this.extinct[k] == null) this.extinct[k] = day;
    this.evo.push({ day, n: c.n, total: c.total, births: { ...this.births }, deaths: { ...this.deaths }, maxGen: Math.max(0, ...Object.values(c.maxGen)) });
    if (this.evo.length > 1500) this.evo = this.evo.filter((_, i) => i % 2 === 0 || i === this.evo.length - 1);
  }
  // ruh hâli: aç, hasta ya da mağdur Sim'ler daha düzensiz (keşifçi) karar verir
  moodTemp(s) { return s.temperament * (1 + 0.9 * Math.max(0, 0.45 - s.hunger / 100) + (s.sick > 30 ? 0.3 : 0) + (s.energy < 20 ? 0.2 : 0)); }
  // kişisel deneyim + sıkılma: organik tercih düzeltmesi
  organic(s, i) {
    const I = this.e.cfg.chaos.individuality; if (!I || !s.quirks) return 0;
    const k = ACTIONS[i], rep = s.recentActs.filter(x => x === k).length;
    const bored = ['socialize', 'idle', 'learn', 'gather', 'rest', 'forage'].includes(k) ? rep * 0.18 : 0;
    return (s.quirks[i] * 0.4 + s.exp[i] * 1.5 - bored) * I;
  }
  // ---- ana giriş: aday listesini seçilen beyne göre sırala ----
  rank(s, C, ctx) {
    const best = new Map(); for (const c of C) { const o = best.get(c.key); if (!o || c.score > o.score) best.set(c.key, c); }
    const uniq = [...best.values()].sort((a, b) => b.score - a.score); // kural tabanlı sıralama (yedek)
    const brain = s.brain || 'rules';
    if (brain === 'rules' || uniq.length < 2) { s.brainInfo = { brain, top: uniq.slice(0, 4).map(c => ({ k: c.key, v: c.score })) }; return uniq; }
    let chosen, info = { brain };
    if (brain === 'utility' || brain === 'goap') { // bunlar da kendi deneyimini hatırlar (organik tercih)
      const W = wellbeing(s); if (s._lastW != null && s._lastAct != null && s.exp) s.exp[s._lastAct] = s.exp[s._lastAct] * 0.85 + Math.max(-0.5, Math.min(0.5, (W - s._lastW) * 10)) * 0.15; s._lastW = W;
    }
    if (brain === 'utility') {
      const sc = uniq.map(c => ({ c, v: this.utility(s, c.key, ctx) + this.organic(s, A_INDEX[c.key] ?? 0) * 0.25 })).sort((a, b) => b.v - a.v);
      chosen = sc.map(o => o.c); info.top = sc.slice(0, 4).map(o => ({ k: o.c.key, v: o.v }));
    } else if (brain === 'goap') {
      const r = this.goap(s, uniq, ctx);
      chosen = r.order; info.goal = r.goal; info.plan = r.plan; info.top = r.goals;
    } else { // öğrenen beyinler: gözlem, maske, ödül
      const obs = observe(s, this.e, ctx), mask = maskFrom(uniq);
      let reward;
      if (brain === 'ppoWealth') { const W = Math.log1p(wealthOf(s, this.e)); reward = s._lastW != null ? (W - s._lastW) * 6 + 0.005 - (s.hunger < 20 ? 0.06 : 0) - (s.sick > 50 ? 0.03 : 0) : 0; s._lastW = W; info.wealth = Math.expm1(W); } // servet + hayatta kalma kısıtı
      else { const W = wellbeing(s); reward = s._lastW != null ? (W - s._lastW) * 10 + 0.02 : 0; s._lastW = W; }
      let a, probs = null;
      if (brain === 'bandit') {
        const B = this.bandits[s.faction] || this.bandits.human;
        if (s._lastObs && s._lastAct != null) B.update(s._lastAct, s._lastObs, Math.max(-1, Math.min(1, reward)));
        let bi = -1, bv = -Infinity; const sc = [];
        // Utility AI ön bilgisi + öğrenilen düzeltme (artık): kısa görüşlü öğrenmenin felakete yol açmasını önler
        for (let i = 0; i < ACTIONS.length; i++) if (mask[i]) { const o = B.score(i, obs), v = this.utility(s, ACTIONS[i], ctx) + 0.5 * o.ucb + this.organic(s, i) * 0.2; sc.push({ k: ACTIONS[i], v, m: o.mean }); if (v > bv) { bv = v; bi = i; } }
        a = bi; info.top = sc.sort((x, y) => y.v - x.v).slice(0, 4); info.samples = B.n.reduce((x, y) => x + y, 0);
      } else { // ppo / ppoWealth: her biri kendi modeli ve eğiticisi
        const T = this.trainers[brain], M = this.models[brain];
        if (T) { const r = T.act(obs, mask); T.record(s.id, obs, mask, r.a, r.logp, r.v, reward); a = r.a; probs = r.p; info.value = r.v; }
        else if (M) { const tt = this.temp * this.moodTemp(s); probs = maskedSoftmax(M.predict(obs).map((x, i) => (x + this.organic(s, i)) / tt), mask); let rr = this.e.rng.next(); a = -1; for (let i = 0; i < probs.length; i++) if (mask[i]) { a = i; rr -= probs[i]; if (rr <= 0) break; } }
        else { info.fallback = true; const sc = uniq.map(c => ({ c, v: this.utility(s, c.key, ctx) })).sort((x, y) => y.v - x.v); a = A_INDEX[sc[0].c.key]; }
        if (probs) info.top = ACTIONS.map((k, i) => ({ k, v: probs[i] })).filter(o => o.v > 0).sort((x, y) => y.v - x.v).slice(0, 4);
      }
      if (s._lastAct != null && s.exp) s.exp[s._lastAct] = s.exp[s._lastAct] * 0.85 + Math.max(-0.5, Math.min(0.5, reward)) * 0.15; // kişisel deneyim
      if (s.recentActs) { s.recentActs.push(ACTIONS[a]); if (s.recentActs.length > 6) s.recentActs.shift(); }
      info.temp = this.moodTemp(s);
      s._lastObs = obs; s._lastAct = a; info.reward = reward; s.rewardSum = (s.rewardSum || 0) + reward;
      const key = ACTIONS[a]; chosen = [best.get(key), ...uniq.filter(c => c.key !== key)].filter(Boolean);
    }
    if ((brain === 'utility' || brain === 'goap') && chosen[0]) { s._lastAct = A_INDEX[chosen[0].key]; if (s.recentActs) { s.recentActs.push(chosen[0].key); if (s.recentActs.length > 6) s.recentActs.shift(); } }
    s.brainInfo = info;
    return chosen;
  }
  onDeath(s) {
    this.deaths[s.brain || 'rules']++;
    if (this.isPPO(s.brain) && this.trainers[s.brain]) this.trainers[s.brain].terminal(s.id, s.brain === 'ppoWealth' ? -10 : -3);
    if (s.brain === 'bandit' && s._lastObs && s._lastAct != null) (this.bandits[s.faction] || this.bandits.human).update(s._lastAct, s._lastObs, -3);
  }
  // ---------------- Utility AI ----------------
  utility(s, k, ctx) {
    const e = this.e, t = e.minuteOfDay, night = t >= 22 * 60 || t < 5.5 * 60, work = t >= 7 * 60 && t < 18 * 60;
    const hunger = 1 - s.hunger / 100, tired = 1 - s.energy / 100, lonely = 1 - s.social / 100, food = Math.min(1, s.foodCount() / 4);
    const poor = 1 - clamp01(Math.log1p(Math.max(0, s.money)) / Math.log1p(150)), tr = s.tr, homeless = s.homeId == null ? 1 : 0;
    const evil = Math.max(0, -s.morality) / 100, good = Math.max(0, s.morality) / 100, winter = e.season === 3 ? 1 : 0;
    let sellable = 0; for (const g in s.inv) if (g !== 'bread' && g !== 'berries') sellable += s.inv[g];
    const U = {
      sleep: night ? 0.95 : logistic(tired, 12, 0.8), rest: logistic(tired, 10, 0.62) * (night ? 0.3 : 0.75), sickRest: logistic(s.sick / 100, 8, 0.45),
      eat: food > 0 ? logistic(hunger, 9, 0.38) : 0, buyFood: logistic(hunger, 8, 0.3) * (1 - food * 0.8) * clamp01(s.money / 12), forage: logistic(hunger, 8, 0.4) * (1 - food) * (0.35 + poor * 0.65),
      work: work ? 0.55 + 0.35 * poor + 0.1 * tr.work - 0.3 * tired : 0, ownerWork: work ? 0.6 : 0, manageSite: work ? 0.65 : 0, buildHouse: 0.35 + 0.45 * homeless,
      findJob: 0.45 + 0.4 * poor - 0.2 * tr.lazy, gather: 0.25 + 0.35 * poor, sell: 0.4 + Math.min(0.5, sellable / 10),
      found: 0.25 + 0.4 * tr.found, invest: 0.2 + 0.3 * tr.risk, inject: 0.5, rental: 0.25 + 0.3 * tr.ambition, learn: 0.2 + 0.3 * tr.ambition,
      rent: homeless * (0.55 + 0.35 * (1 - s.shelter / 100)), foundHouse: homeless * 0.5, firewood: 0.4 + 0.35 * winter,
      socialize: lonely * lonely * 0.8 + tr.social * 0.2, idle: 0.06,
      steal: 0.15 + 0.6 * evil * (0.5 + poor * 0.5), rob: 0.15 + 0.55 * evil, assault: 0.1 + 0.5 * evil,
      charity: 0.15 + 0.6 * good * (1 - poor), feed: 0.2 + 0.6 * good, volunteer: 0.15 + 0.5 * good, donate: 0.1 + 0.5 * good * (1 - poor),
    };
    let v = U[k] ?? 0.1;
    if (k === s.lastKey) v *= 1.12; // atalet: işi yarıda bırakmama eğilimi
    return v + this.e.rng.next() * 0.02;
  }
  // ---------------- GOAP ----------------
  goap(s, uniq, ctx) {
    const e = this.e, t = e.minuteOfDay, night = t >= 22 * 60 || t < 5.5 * 60;
    let sellable = 0; for (const g in s.inv) if (g !== 'bread' && g !== 'berries') sellable += s.inv[g];
    const facts = { fed: s.hunger > 65, hasFood: s.foodCount() > 0, hasMoney: s.money > 15, rested: s.energy > 45 && !night, healthy: s.sick <= 20, employed: s.employerId != null || s.owned.length > 0,
      housed: s.homeId != null, social: s.social > 45, hasGoods: sellable > 0, warm: !(e.season >= 2 && s.homeId != null), wealthy: s.money > 80, virtue: false, greed: false };
    const goals = [
      ['fed', (100 - s.hunger) * 1.3], ['rested', night ? 90 : (100 - s.energy) * 1.1], ['healthy', s.sick * 1.3], ['housed', s.homeId == null ? 45 + (100 - s.shelter) / 2 : 0],
      ['wealthy', 25 + (1 - Math.min(1, s.money / 120)) * 35 + s.tr.ambition * 15], ['social', (100 - s.social) * 0.55], ['warm', e.season >= 2 && s.homeId != null ? 30 : 0],
      ['virtue', s.morality > 35 ? 15 + s.morality / 3 : 0], ['greed', s.morality < -30 ? 15 - s.morality / 3 : 0],
    ].filter(([g, v]) => v > 0 && !facts[g]).sort((a, b) => b[1] - a[1]);
    const avail = new Set(uniq.map(c => c.key));
    for (const [goal] of goals) {
      const plan = this.plan(facts, goal, avail);
      if (plan) { const first = plan[0]; const c = uniq.find(x => x.key === first); return { order: [c, ...uniq.filter(x => x !== c)], goal: GOAL_TR[goal], plan: plan.map(actName), goals: goals.slice(0, 4).map(([g, v]) => ({ k: GOAL_TR[g], v })) }; }
    }
    return { order: uniq, goal: 'Hedef yok (kurala döndü)', plan: [], goals: [] };
  }
  plan(start, goal, avail) { // ileri A*: ilk eylem şu an uygulanabilir olmalı; sonrakiler iyimser varsayılır
    const key = f => Object.keys(f).filter(k => f[k]).sort().join(',');
    const open = [{ f: start, g: 0, path: [] }], seen = new Set([key(start)]);
    while (open.length) {
      open.sort((a, b) => a.g - b.g); const n = open.shift();
      if (n.f[goal]) return n.path;
      if (n.path.length >= 4) continue;
      for (const A of GOAP_ACTIONS) {
        if (n.path.length === 0 && !avail.has(A.k)) continue;
        if (!A.pre.every(p => n.f[p])) continue;
        const f = { ...n.f }; for (const x of A.eff) f[x] = true; if (A.k === 'eat') f.hasFood = false; if (A.k === 'sell') f.hasGoods = false;
        const kk = key(f); if (seen.has(kk)) continue; seen.add(kk);
        open.push({ f, g: n.g + A.c, path: [...n.path, A.k] });
      }
    }
    return null;
  }
  // ---- izleme: beyin başına karşılaştırmalı istatistik ----
  stats() {
    const e = this.e, out = {};
    for (const k of BRAIN_KEYS) out[k] = { n: 0, wealth: 0, money: 0, hunger: 0, wb: 0, employed: 0, homed: 0, crimes: 0, good: 0, reward: 0, kids: 0, deaths: this.deaths[k] };
    for (const s of e.sims) {
      if (s.isChild) continue; const o = out[s.brain || 'rules']; o.n++;
      o.money += s.money; o.wealth += wealthOf(s, e); o.hunger += s.hunger; o.wb += wellbeing(s); o.employed += (s.employerId != null || s.owned.length) ? 1 : 0; o.homed += s.homeId != null ? 1 : 0;
      o.crimes += s.crimes; o.good += s.goodDeeds; o.reward += s.rewardSum || 0; o.kids += s.children.length;
    }
    for (const k in out) { const o = out[k], n = Math.max(1, o.n); for (const f of ['money', 'wealth', 'hunger', 'wb', 'employed', 'homed', 'reward', 'kids']) o[f] /= n; }
    return out;
  }
}
