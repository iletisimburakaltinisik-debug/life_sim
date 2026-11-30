// =====================================================================
// SIM AJANI (tek bir otonom bireyin durumu)
// =====================================================================
import { FEMALE, FIRST_NAMES, FIRST_NAMES_TR, SURNAMES, SURNAMES_TR, FIRST_NAMES_ORC, SURNAMES_ORC, SKILLS, PERSONALITIES, MORAL_TRAITS, InventorySystem, r2, clamp, pad3, alignOf } from '../core/constants.js';

export class SimAgent {
  constructor(engine, id, rng, x, z, faction = 'human') {
    this.e = engine; this.id = id; this.isSim = true; this.faction = faction;
    const nm = engine.cfg.names;
    const tr = nm === 'turkish' || (nm === 'mixed' && rng.chance(0.5));
    this.sex = rng.chance(0.5) ? 'f' : 'm';
    const pool = (faction === 'orc' ? FIRST_NAMES_ORC : tr ? FIRST_NAMES_TR : FIRST_NAMES).filter(n => FEMALE.has(n) === (this.sex === 'f'));
    this.first = rng.pick(pool); this.last = rng.pick(faction === 'orc' ? SURNAMES_ORC : tr ? SURNAMES_TR : SURNAMES);
    this.name = `${this.first} ${this.last}`; this.label = `${faction === 'orc' ? 'Ork' : 'Sim'} #${pad3(id)} ${this.first}`;
    this.x = x; this.z = z; this.prevX = x; this.prevZ = z; this.heading = rng.next() * 6.28; this.lastCell = -1;
    this.money = 0; this.inv = {}; this.carry = { items: {}, owner: null };
    this.hunger = rng.range(60, 95); this.energy = rng.range(60, 100); this.shelter = rng.range(30, 60); this.social = rng.range(40, 90);
    const sk = engine.cfg.pop.skill;
    this.skills = {}; for (const k of SKILLS) this.skills[k] = rng.chance(0.3 * sk) ? r2(rng.range(0.2, 2.6)) : r2(rng.range(0, 0.6));
    const pw = engine.cfg.personality;
    this.primary = rng.weighted(pw); do { this.secondary = rng.pick(PERSONALITIES); } while (this.secondary === this.primary);
    this.tr = SimAgent.traits(this.primary, this.secondary);
    this.profession = 'İşsiz'; this.employerId = null; this.jobRole = null; this.jobIdx = -1; this.accruedMin = 0; this.unpaid = 0; this.earnedToday = 0;
    this.homeId = null; this.houseProject = null; this.owned = [];
    this.relations = new Map();
    this.plan = []; this.action = 'idle'; this.objective = 'Vadiye varıyor'; this.reason = 'Yeni geldi.'; this.aspiration = '';
    this.anim = 'idle'; this.moving = false; this.hidden = false; this.sleeping = false; this.face = null;
    this.starveMin = 0; this.fails = 0; this.cooldown = {}; this.thoughts = []; this.resv = []; this.nodeResv = -1; this.refund = null; this.plotResv = null;
    this.speedMul = rng.range(0.92, 1.08);
    this.hp = 100; this.sick = 0; this.hurtT = -99; // can (savaş) ve hastalık
    this.look = { orc: faction === 'orc', height: faction === 'orc' ? rng.range(1.1, 1.25) : rng.range(0.9, 1.1), girth: faction === 'orc' ? rng.range(1.15, 1.4) : rng.range(0.88, 1.18), skin: rng.int(0, 4), shirt: rng.int(0, 11), pants: rng.int(0, 5), hat: rng.int(0, 4), hair: rng.int(0, 4) };
    // --- ahlak ---
    this.morality = 0; this.moralTrait = 'pragmatic'; this.reputation = 50;
    this.crimes = 0; this.goodDeeds = 0; this.caught = 0; this.jailUntil = 0; this.victimOf = 0; this.helpedBy = 0;
    this.moralLog = []; this.arrivedAt = engine.time; this.unemployedMin = 0;
    // --- yaşam ve aile ---
    this.age = rng.range(17, 55); this.spouseId = null; this.parents = []; this.children = []; this.pregnantUntil = 0; this.fatherId = null; this.nextBirth = 0; this.born = null;
  }
  static traits(p, s) {
    const t = { found: 0.12, work: 0.7, save: 0.35, risk: 0.45, social: 0.35, ambition: 0.35, lazy: 0 };
    const ap = (k, w) => {
      if (k === 'Entrepreneurial') { t.found += 0.7 * w; t.risk += 0.35 * w; t.ambition += 0.2 * w; }
      if (k === 'Ambitious') { t.ambition += 0.55 * w; t.work += 0.25 * w; t.found += 0.25 * w; }
      if (k === 'Lazy') { t.lazy += 0.7 * w; t.work -= 0.35 * w; t.ambition -= 0.2 * w; }
      if (k === 'Frugal') { t.save += 0.5 * w; t.risk -= 0.1 * w; }
      if (k === 'Risk-averse') { t.risk -= 0.35 * w; t.found -= 0.12 * w; t.save += 0.2 * w; }
      if (k === 'Social') { t.social += 0.6 * w; }
    };
    ap(p, 1); ap(s, 0.5); for (const k in t) t[k] = clamp(t[k], 0, 1); return t;
  }
  get align() { return alignOf(this.morality); }
  get traitDef() { return MORAL_TRAITS[this.moralTrait]; }
  get jailed() { return this.jailUntil > this.e.time; }
  foodCount() { return (this.inv.bread || 0) + (this.inv.berries || 0); }
  carrying() { return InventorySystem.count(this.carry.items) > 0 || (this.inv.wood || 0) + (this.inv.stone || 0) + (this.inv.ironOre || 0) >= 2; }
  affinity(id) { return this.relations.get(id) || 0; }
  befriend(id, v) { if (id == null) return; this.relations.set(id, clamp((this.relations.get(id) || 0) + v, -100, 100)); }
  think(text) { this.thoughts.push({ t: this.e.time, text }); if (this.thoughts.length > 14) this.thoughts.shift(); }
  // Ahlaki deneyim: + iyiye, − kötüye doğru kaydırır (ayarlardaki kayma hızıyla ölçeklenir)
  moralEvent(delta, text) {
    const k = this.e.cfg.moral.drift;
    const before = this.morality;
    let d = delta * k;
    if (d * this.morality > 0) d *= Math.max(0.05, 1 - Math.abs(this.morality) / 105); // uçlara yaklaştıkça direnç
    this.morality = clamp(this.morality + d, -100, 100);
    if (text && Math.abs(delta) >= 1) { this.moralLog.push({ t: this.e.time, d: r2(this.morality - before), text }); if (this.moralLog.length > 12) this.moralLog.shift(); }
    const a0 = alignOf(before), a1 = alignOf(this.morality);
    if (a0 !== a1) this.e.morality.alignChanged(this, a0, a1);
  }
  repute(delta) { this.reputation = clamp(this.reputation + delta, 0, 100); }
  reserveIncoming(b, g, q) { b.incoming[g] = (b.incoming[g] || 0) + q; this.resv.push({ b: b.id, g, q }); }
  releaseIncoming(bId, g) {
    for (let k = this.resv.length - 1; k >= 0; k--) { const r = this.resv[k]; if (r.b === bId && (!g || r.g === g)) { const b = this.e.buildingById.get(r.b); if (b) b.incoming[r.g] = Math.max(0, (b.incoming[r.g] || 0) - r.q); this.resv.splice(k, 1); } }
  }
  get isChild() { return this.age < 16; }
  get isElder() { return this.age >= 60; }
  get pregnant() { return this.pregnantUntil > this.e.time; }
  get netWorth() { return this.money + InventorySystem.value(this.inv, this.e.market); }
}
