// =====================================================================
// SİMÜLASYON MOTORU (saat, sabit adımlı tick, zamanlama, istatistik, hava)
// =====================================================================
import { DAY, WORK_START, WORK_END, SEASONS, SEASON_BERRY, HALF, RNG, clamp, r2, idx, toCell, fmtMoney, alignOf, ALIGN } from '../core/constants.js';
import { defaultConfig, mergeConfig } from '../core/config.js';
import { WorldManager } from './world.js';
import { NavigationSystem } from './nav.js';
import { EventLogger, EconomySystem } from './economy.js';
import { MarketSystem } from './market.js';
import { ConstructionSystem, HousingSystem } from './construction.js';
import { JobSystem } from './jobs.js';
import { BusinessManager, NeedsSystem } from './business.js';
import { SimAgent } from './agent.js';
import { AgentAI } from './ai.js';
import { MoralitySystem } from './morality.js';
import { HealthSystem } from './health.js';
import { DiplomacySystem } from './war.js';
import { FamilySystem } from './family.js';
import { BrainSystem } from '../ai/brains.js';
import { WorldEvents, entropy32 } from './events.js';

export const WEATHER_TR = { clear: 'Açık', cloudy: 'Bulutlu', rain: 'Yağmurlu', storm: 'Fırtına', snow: 'Karlı', fog: 'Sisli' };
export const WEATHER_ICON = { clear: '☀️', cloudy: '⛅', rain: '🌧️', storm: '⛈️', snow: '🌨️', fog: '🌫️' };

export class WeatherSystem {
  constructor(engine) { this.e = engine; this.rng = new RNG(engine.seed * 7 + 3); this.kind = 'clear'; this.next = engine.time + 180; this.since = engine.time; this.history = []; }
  get wet() { return this.kind === 'rain' || this.kind === 'storm'; }
  get cloud() { return { clear: 0.1, cloudy: 0.6, rain: 0.85, storm: 1, snow: 0.8, fog: 0.5 }[this.kind]; }
  get wind() { return { clear: 0.3, cloudy: 0.5, rain: 0.7, storm: 1.6, snow: 0.6, fog: 0.1 }[this.kind]; }
  tick() {
    const e = this.e; if (!e.cfg.weather.enabled) { this.kind = 'clear'; return; }
    if (e.time < this.next) return;
    const sea = e.season, R = e.cfg.weather.rain, r = this.rng;
    const W = { clear: [5, 6, 3, 2][sea], cloudy: 3, rain: [2.5, 1.2, 3, 0.4][sea] * R, storm: [0.5, 0.8, 0.8, 0.2][sea] * R, snow: sea === 3 ? 3 * R : 0, fog: [0.6, 0.2, 1.2, 0.8][sea] };
    W[this.kind] *= 1.6; // kalıcılık
    const prev = this.kind; this.kind = r.weighted(W);
    this.next = e.time + r.int(150, 420); this.since = e.time;
    if (prev !== this.kind) {
      this.history.push({ t: e.time, kind: this.kind }); if (this.history.length > 50) this.history.shift();
      const msg = { clear: 'Gökyüzü açıldı.', cloudy: 'Bulutlar toplanıyor.', rain: 'Yağmur başladı — yollar çamurlandı.', storm: 'Şiddetli bir fırtına patladı!', snow: 'Lapa lapa kar yağıyor.', fog: 'Vadiye yoğun bir sis çöktü.' }[this.kind];
      e.log.log('life', `${WEATHER_ICON[this.kind]} ${msg}`, { alert: this.kind === 'storm' ? 'storm' : this.kind === 'rain' ? 'rain' : 'weather' });
    }
  }
}

export class SimulationEngine {
  constructor(cfgPatch = {}) {
    this.cfg = mergeConfig(defaultConfig(), cfgPatch);
    const C = this.cfg;
    this.seed = C.seed; this.rng = new RNG(this.seed);
    this.time = C.time.startHour * 60; this.tickCount = 0;
    this.world = new WorldManager(this.rng, { ...C.world, orcs: C.orcs.enabled });
    // arazi tohumdan gelir; yaşam gerçek entropiyle başlar (öngörülemezlik)
    if (C.chaos.entropy) this.rng.s = (this.rng.s ^ entropy32()) >>> 0;
    this.nav = new NavigationSystem(this.world);
    this.log = new EventLogger(this);
    this.economy = new EconomySystem(this);
    this.market = new MarketSystem(this);
    this.construction = new ConstructionSystem(this);
    this.housing = new HousingSystem(this);
    this.jobs = new JobSystem(this);
    this.business = new BusinessManager(this);
    this.needs = new NeedsSystem(this);
    this.ai = new AgentAI(this);
    this.morality = new MoralitySystem(this);
    this.weather = new WeatherSystem(this);
    if (C.chaos.entropy) this.weather.rng.s = (this.weather.rng.s ^ entropy32()) >>> 0;
    this.events = new WorldEvents(this);
    this.health = new HealthSystem(this);
    this.diplo = new DiplomacySystem(this);
    this.family = new FamilySystem(this);
    this.brains = new BrainSystem(this);
    this.sims = []; this.simMap = new Map(); this.buildings = []; this.buildingById = new Map();
    this.nextSimId = 1; this.nextBuildingId = 1;
    this.stats = []; this.lastSeason = this.season;
    this.spawnInitial(C.pop.initial);
    this.family.initCouples('human'); if (C.orcs.enabled) this.family.initCouples('orc');
    this.business.computeOpportunities();
    this.recordStats(this.market.hourly());
  }
  get seasonDays() { return this.cfg.time.seasonDays; }
  get day() { return Math.floor(this.time / DAY) + 1; }
  get minuteOfDay() { return this.time % DAY; }
  get seasonIndex() { return Math.floor((this.day - 1) / this.seasonDays) + this.cfg.time.startSeason; }
  get season() { return this.seasonIndex % 4; }
  get year() { return Math.floor(this.seasonIndex / 4) + 1; }
  get dayOfSeason() { return ((this.day - 1) % this.seasonDays) + 1; }
  centerOf(s) { return this.world.centers[s.faction || 'human']; }
  simById(id) { return id == null ? null : (this.simMap.get(id) || null); }
  spawnSim(x, z, money, faction = 'human') {
    const s = new SimAgent(this, this.nextSimId++, this.rng, x, z, faction);
    s.money = r2(money); this.morality.initSim(s, this.rng); this.brains.assign(s);
    this.sims.push(s); this.simMap.set(s.id, s); return s;
  }
  randomPointNear(cx, cz, r) {
    for (let k = 0; k < 50; k++) {
      const a = this.rng.next() * 6.283, d = Math.sqrt(this.rng.next()) * r, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      if (this.world.passable(idx(toCell(x), toCell(z)))) return { x, z };
    }
    return { x: cx, z: cz };
  }
  spawnInitial(n) {
    const tc = this.world.tc, P = this.cfg.pop;
    const nWealthy = Math.round(n * P.wealthyPct / 100);
    const mu = Math.log(Math.max(2, P.meanWealth)) - P.inequality * P.inequality / 2 + 0.2;
    for (let k = 0; k < n; k++) {
      const p = this.randomPointNear(tc.x, tc.z, 22 + Math.sqrt(n) * 0.4);
      const wealthy = k < nWealthy;
      const money = wealthy ? this.rng.range(P.wealthMin, P.wealthMax) : clamp(Math.exp(this.rng.normal() * P.inequality + mu), 2, P.meanWealth * 5);
      const s = this.spawnSim(p.x, p.z, money);
      if (wealthy && this.rng.chance(0.6)) { s.primary = this.rng.pick(['Entrepreneurial', 'Ambitious']); if (s.secondary === s.primary) s.secondary = 'Frugal'; s.tr = SimAgent.traits(s.primary, s.secondary); }
      const b = this.rng.int(0, P.startBerries * 1.5); if (b) s.inv.berries = b;
    }
    this.economy.treasury.money = this.cfg.policy.treasury;
    const O = this.cfg.orcs;
    if (O.enabled) { // nehrin doğusundaki ork obası
      const oc = this.world.oc, muO = Math.log(Math.max(2, O.meanWealth)) - P.inequality * P.inequality / 2 + 0.2;
      for (let k = 0; k < O.initial; k++) {
        const p = this.randomPointNear(oc.x, oc.z, 16 + Math.sqrt(O.initial) * 0.4);
        const s = this.spawnSim(p.x, p.z, k < O.initial * 0.12 ? this.rng.range(P.wealthMin * 0.8, P.wealthMax * 0.8) : clamp(Math.exp(this.rng.normal() * P.inequality + muO), 2, O.meanWealth * 5), 'orc');
        s.inv.berries = this.rng.int(0, 3);
      }
      this.economy.treasuryOf('orc').money = O.treasury;
    }
    this.economy.initialSupply = this.economy.breakdown().total;
    this.brains.evoSnap(); // kurucu nüfus (doğal seçilim kaydının başlangıcı)
    const ms = this.morality.snapshot();
    this.log.log('life', `🏕️ ${n} yerleşimci${O.enabled ? ` (ve nehrin doğusunda ${O.initial} ork)` : ''}, aralarında toplam ${fmtMoney(this.economy.initialSupply - this.cfg.policy.treasury - (O.enabled ? O.treasury : 0))} ile vadiye vardı. Dükkân yok, atölye yok — yalnızca orman, taş ve nehir. Ortalama ahlak: ${Math.round(ms.avg)}.`);
  }
  addBuilding(b) {
    this.buildings.push(b); this.buildingById.set(b.id, b);
    const W = this.world, a = b.rot * Math.PI / 2, c = Math.cos(a), sn = Math.sin(a);
    for (let y = b.j; y < b.j + b.size; y++) for (let x = b.i; x < b.i + b.size; x++) {
      const dx = (x + 0.5) * 2 - HALF - b.cx, dz = (y + 0.5) * 2 - HALF - b.cz;
      const lx = dx * c - dz * sn, lz = dx * sn + dz * c;
      let block = b.kind !== 'market';
      if (b.kind === 'farm') block = lx < -1 && lz > 0;
      W.blocked[idx(x, y)] = block ? 1 : 0;
    }
    const dc = idx(toCell(b.door.x), toCell(b.door.z)); if (W.occ[dc] === -1) W.occ[dc] = -3; b.doorCell = dc;
    W.navVersion++;
  }
  removeBuilding(b) {
    this.buildings = this.buildings.filter(x => x !== b); this.buildingById.delete(b.id);
    if (this.world.occ[b.doorCell] === -3) this.world.occ[b.doorCell] = -1;
  }
  removeSim(s, reason, opt = {}) {
    this.ai.abort(s);
    for (const c of this.health.corpses) if (c.reservedBy === s.id) c.reservedBy = null;
    if (s.employerId != null) this.jobs.release(s, opt.death ? 'hayatını kaybetti' : 'vadiden ayrıldı', false, true);
    if (s.homeId != null) this.housing.leave(s);
    const heirs = opt.death ? this.family.inherit(s) : 0;
    for (const b of this.buildings) {
      if (b.ownerId !== s.id) continue;
      if (b.kind === 'house' && b.state === 'construction') { this.construction.abandon(b, 'inşaatçı vadiden ayrıldı'); continue; }
      if (b.kind === 'house') { b.ownerId = null; b.name = `Kasaba ${b.rental ? 'Kiralık Evi' : 'Evi'} #${b.id}`; continue; }
      let heir = null, hv = 0; for (const [id, v] of b.shareholders) if (id !== s.id && this.simById(id) && v > hv) { hv = v; heir = this.simById(id); }
      if (heir) { b.ownerId = heir.id; heir.owned.push(b.id); this.log.log('econ', `${heir.label}, en büyük hissedar olarak ${b.name} işletmesini devraldı.`); }
      else this.construction.abandon(b, 'sahibi vadiden ayrıldı');
    }
    for (const b of this.buildings) b.shareholders.delete(s.id);
    const T = this.economy.treasuryOf(s.faction);
    if (s.money > 0) this.economy.transfer(s, T, s.money);
    this.sims = this.sims.filter(x => x !== s); this.simMap.delete(s.id);
    if (opt.death) this.log.log('death', `💀 ${s.label} ${reason}.${heirs ? ` Mirası ${heirs} yakınına kaldı.` : ` Kalan parası ${T.name} kasasına geçti.`}`, { x: s.x, z: s.z, alert: reason.includes('savaş') ? 'killed' : 'death' });
    else this.log.log('life', `⛵ ${s.label} adadan ayrıldı (${reason}). Kalan parası ${T.name} kasasına geçti.`, { alert: reason.includes('sürgün') ? 'exile' : 'leave' });
  }
  tick() {
    this.time++; this.tickCount++; this.nav.resetBudget(14);
    const m = this.minuteOfDay, sims = this.sims, L = sims.length;
    for (const s of sims) { s.prevX = s.x; s.prevZ = s.z; this.needs.update(s); }
    for (const s of sims) if ((this.tickCount + s.id) % 15 === 0 && s.plan.length) this.ai.interrupt(s);
    let dec = 0; const start = this.tickCount % Math.max(1, L);
    for (let k = 0; k < L && dec < 22; k++) { const s = sims[(start + k) % L]; if (!s.plan.length) { this.ai.decide(s); dec++; } }
    const workT = m >= WORK_START && m < WORK_END;
    for (const s of sims) { this.ai.execute(s); if (workT && s.action === 'work' && s.employerId != null) s.accruedMin++; }
    this.weather.tick(); this.diplo.tick();
    if (m % 30 === 0) this.regrow();
    if (m % 60 === 0) this.hourly();
    if (m === WORK_END) this.jobs.payWages();
    if (m === 20 * 60) this.housing.collectRent();
    if (m === 0) { this.daily(); this.housing.dailyFuel(); this.economy.wealthLevy(); }
    if (m === 6 * 60) this.migration();
    if (m === 7 * 60) this.economy.poorRelief();
  }
  regrow() {
    const W = this.world, sea = this.season, wet = this.weather.wet ? 1.4 : 1;
    for (const nd of W.nodes) {
      if (!nd.alive) continue;
      if (nd.type === 'tree' && nd.amount < nd.max && sea !== 3) { nd.regrowT += 30 * wet; if (nd.regrowT >= 420) { nd.regrowT = 0; nd.amount++; W.markNode(nd); } }
      else if (nd.type === 'berry' && nd.amount < nd.max && SEASON_BERRY[sea] > 0) { nd.regrowT += 30 * SEASON_BERRY[sea] * wet * this.events.berryMul; if (nd.regrowT >= 340) { nd.regrowT = 0; nd.amount++; W.markNode(nd); } }
    }
  }
  hourly() {
    this._factionHunger = {}; for (const f of ['human', 'orc']) { const ss = this.sims.filter(s => s.faction === f); this._factionHunger[f] = ss.length ? ss.reduce((a, s) => a + s.hunger, 0) / ss.length : 50; }
    this.events.hourly();
    this.business.hourly();
    this.construction.hourlyContracts(); this.health.hourly(); this.diplo.hourly(); this.family.hourly();
    this.recordStats(this.market.hourly());
  }
  daily() {
    this.brains.evoSnap();
    this.business.daily(); this.economy.daily(); this.world.decayWear(); this.morality.daily(); this.health.daily(); this.diplo.daily(); this.family.daily(); this.events.daily();
    for (const s of this.sims) s.earnedToday = 0;
    if (this.season !== this.lastSeason) {
      this.lastSeason = this.season;
      const msg = ['İlkbahar geldi: böğürtlenler döndü, tarlalar ekilebilir.', 'Yaz: uzun günler ve bol hasat.', 'Sonbahar: hasat zirvede, böğürtlen azalıyor.', 'Kış: tarlalar nadasa kaldı, böğürtlen yok ve açıkta geçen geceler acımasız.'][this.season];
      this.log.log('econ', `🍂 ${this.year}. Yıl ${SEASONS[this.season]} — ${msg}`, { alert: 'season' });
    }
    const st = this.stats[this.stats.length - 1];
    if (st) this.log.log('econ', `☀️ ${this.day}. gün başladı. Nüfus ${st.pop}, çalışan ${st.employed}, işletme ${st.businesses}, ekmek ≈ ${fmtMoney(st.prices.bread)}.`);
  }
  migration() {
    // uzun süre aç kalanlar artık göç etmez: ölür ve cenazecileri bekler
    for (const s of [...this.sims]) if (s.starveMin > this.cfg.health.starveHours * 60) this.health.kill(s, 'açlıktan öldü');
    // itibarı yerle bir olmuş suçlular sürgün edilebilir
    { const worst = this.sims.filter(s => s.reputation < 2 && s.caught >= 6 && !s.jailed).sort((a, b) => a.reputation - b.reputation)[0]; if (worst && this.day > 4 && this.rng.chance(0.5)) this.removeSim(worst, 'halk tarafından bir sandala bindirilip adadan sürgün edildi'); }
    // ada izole: göç yok, nüfus yalnızca doğumla artar
  }
  immigrate(f) {
    const all = this.sims.length, mine = this.sims.filter(s => s.faction === f), pop = mine.length;
    const maxP = Math.min(this.cfg.pop.max, 400); if (all >= maxP || !this.cfg.pop.immigration) return;
    let food = 0; for (const b of this.buildings) if (b.faction === f) food += b.avail('bread') + b.avail('berries');
    const vac = this.jobs.vacancies(false, f).filter(v => v.b.state === 'operational').length;
    const unemployed = mine.filter(s => s.employerId == null && !s.owned.length).length;
    if (food >= pop * 0.35 && vac >= 2 && unemployed < pop * 0.12) {
      const n = Math.min(3, Math.floor(vac / 2), maxP - all), T = this.economy.treasuryOf(f);
      for (let k = 0; k < n; k++) {
        const C = this.world.centers[f], ex = f === 'orc' ? HALF - 14 : -HALF + 14;
        const p = this.randomPointNear(ex, C.z + this.rng.range(-12, 12), 6);
        const s = this.spawnSim(p.x, p.z, 0, f);
        const grant = Math.min(this.cfg.policy.settlementGrant, Math.max(0, T.money - 300));
        if (grant > 0) this.economy.transfer(T, s, grant);
        this.log.log('life', `🧳 ${s.label} iş aramak için vadiye geldi (${vac} açık pozisyon)${grant > 0 ? ` ve ${T.name} kasasından ${fmtMoney(grant)} yerleşim yardımı aldı` : ''}.`, { sim: s.id, alert: 'arrive' });
      }
    }
  }
  counts() {
    let employed = 0, owners = 0, unemployed = 0, homeless = 0, jailed = 0, humans = 0, orcs = 0, sick = 0;
    let children = 0, elders = 0, ageSum = 0;
    for (const s of this.sims) { if (s.faction === 'orc') orcs++; else humans++; if (s.sick > 0) sick++; ageSum += s.age; if (s.isElder) elders++; if (s.isChild) { children++; continue; } if (s.employerId != null) employed++; else if (s.owned.some(id => { const b = this.buildingById.get(id); return b && (b.state === 'operational' || b.state === 'construction'); })) owners++; else unemployed++; if (s.homeId == null) homeless++; if (s.jailed) jailed++; }
    let businesses = 0, sites = 0, houses = 0;
    for (const b of this.buildings) { if (b.isBusiness && b.state === 'operational') businesses++; if (b.state === 'construction') sites++; if (b.kind === 'house' && b.state === 'operational') houses++; }
    return { pop: this.sims.length, employed, owners, unemployed, homeless, jailed, businesses, sites, houses, humans, orcs, sick, corpses: this.health.corpses.length, children, elders, avgAge: this.sims.length ? ageSum / this.sims.length : 0 };
  }
  gini() {
    const w = this.sims.map(s => Math.max(0, s.money)).sort((a, b) => a - b), n = w.length; if (n < 2) return 0;
    let cum = 0, sum = 0; for (let i = 0; i < n; i++) { cum += (i + 1) * w[i]; sum += w[i]; }
    return sum > 0 ? (2 * cum) / (n * sum) - (n + 1) / n : 0;
  }
  recordStats(prices) {
    const c = this.counts(), m = this.economy.breakdown(), ms = this.morality.snapshot();
    let hunger = 0, energy = 0; for (const s of this.sims) { hunger += s.hunger; energy += s.energy; }
    const n = Math.max(1, this.sims.length);
    this.stats.push({ t: this.time, ...c, money: m, prices, avgHunger: hunger / n, avgEnergy: energy / n, produced: { ...this.economy.producedTotal },
      gini: this.gini(), moral: ms.avg, rep: ms.rep, align: ms.counts, crimeToday: this.morality.today.crime, goodToday: this.morality.today.good,
      weather: this.weather.kind, volume: this.economy.volumeToday, rel: this.diplo.rel, deaths: this.health.totalDeaths, births: this.family.births,
      brains: Object.fromEntries(Object.entries(this.brains.stats()).map(([k, o]) => [k, { n: o.n, wb: o.wb, money: o.money, hunger: o.hunger }])) });
    if (this.stats.length > 24 * 40) this.stats.shift();
  }
}
