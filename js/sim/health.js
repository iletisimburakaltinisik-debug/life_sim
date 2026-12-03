// =====================================================================
// SAĞLIK, ÖLÜM ve CENAZE SİSTEMİ
// - Uzun süre aç kalan ya da ağır hastalanan Sim'ler artık göç etmez, ölür.
// - Cesetler Cenaze Evi'nin cenazecileri tarafından mezarlığa gömülür;
//   her gömme için ırkın hazinesi ücret öder. Hazine ödeyemezse cesetler
//   sokakta çürür ve çevrelerine hastalık yayar.
// =====================================================================
import { DAY, r2, clamp, dist2, fmtMoney, ek, bek } from '../core/constants.js';

const ROT_START = 4 * 60;     // ölümden bu kadar dakika sonra çürüme başlar
const ROT_FULL = 16 * 60;     // tam çürüme
export const GRAVE_SLOTS = (() => { const a = []; for (const z of [-3.8, -2.4, -1.0, 0.4]) for (const x of [0.4, 1.6, 2.8, 4.0]) a.push([x, z]); for (const z of [0.4, 1.8]) for (const x of [-3.8, -2.6, -1.4]) a.push([x, z]); return a; })();

export class HealthSystem {
  constructor(engine) {
    this.e = engine; this.corpses = []; this.nextCorpse = 1; this.deathsBy = { human: 0, orc: 0 }; this.totalDeaths = 0; this.buried = 0;
    this.history = []; this.today = { deaths: 0, buried: 0, infected: 0 }; this.causes = {};
  }
  get cfg() { return this.e.cfg.health; }
  rot(c) { return clamp((this.e.time - c.t - ROT_START) / (ROT_FULL - ROT_START), 0, 1); }
  unburied(f) { return this.corpses.filter(c => !f || c.side === f); }
  // ---- ölüm ----
  kill(s, cause, killer) {
    const e = this.e; if (!e.simMap.has(s.id)) return;
    e.brains.onDeath(s);
    const c = { id: this.nextCorpse++, simId: s.id, name: s.name, label: s.label, faction: s.faction, side: e.world.sideOf(s.x, s.z), x: s.x, z: s.z, heading: s.heading, look: s.look, t: e.time, cause, carriedBy: null, reservedBy: null };
    this.corpses.push(c);
    this.deathsBy[s.faction] = (this.deathsBy[s.faction] || 0) + 1; this.totalDeaths++; this.today.deaths++; this.causes[cause] = (this.causes[cause] || 0) + 1;
    e.morality.fx.push({ type: 'crime', x: s.x, z: s.z });
    e.removeSim(s, cause, { death: true, killer });
  }
  // ---- cesedi taşıma ----
  dropCorpse(s) { const c = this.corpses.find(k => k.id === s.carryCorpse); if (c) { c.carriedBy = null; c.reservedBy = null; c.x = s.x; c.z = s.z; } s.carryCorpse = null; }
  // ---- Cenaze Evi iş planı ----
  undertakerPlan(sim, b) {
    const e = this.e, fee = this.cfg.burialFee, T = e.economy.treasuryOf(b.faction);
    const free = this.corpses.filter(c => c.side === b.faction && c.carriedBy == null && (c.reservedBy == null || c.reservedBy === sim.id));
    if (!free.length) return e.jobs.idlePlan(sim, b, 'Gömülecek ölü yok; mezarlığın bakımını yapıyor.', 'farm', 40);
    if (T.money < fee) { b.unpaidBurials = (b.unpaidBurials || 0) + 1; return e.jobs.idlePlan(sim, b, `${T.name} cenaze ücretini (${fmtMoney(fee)}) ödeyemiyor — ölüler sokakta kalıyor.`, 'idle', 40); }
    free.sort((a, c) => (this.rot(c) - this.rot(a)) * 50 + dist2(a.x, a.z, b.cx, b.cz) / 400 - dist2(c.x, c.z, b.cx, b.cz) / 400);
    const c = free[0]; c.reservedBy = sim.id;
    const slot = GRAVE_SLOTS[b.graves.length % GRAVE_SLOTS.length], gp = b.toWorld(slot[0], slot[1]);
    return { plan: [{ t: 'move', x: c.x + 0.6, z: c.z }, { t: 'pickCorpse', c: c.id, b: b.id }, { t: 'move', x: b.door.x, z: b.door.z, fx: gp.x, fz: gp.z }, { t: 'bury', c: c.id, b: b.id, dur: 28 }],
      obj: `${ek(c.label, 'gen')} cenazesini kaldırıyor`, reason: `${c.label} ${c.cause}; ${T.name} gömme başına ${fmtMoney(fee)} ödüyor.` };
  }
  runStep(s, st, RUN, DONE, FAIL) {
    const e = this.e, c = this.corpses.find(k => k.id === st.c), b = e.buildingById.get(st.b);
    if (!c || !b || b.state !== 'operational') { if (s.carryCorpse != null) this.dropCorpse(s); return FAIL; }
    if (st.t === 'pickCorpse') {
      if (c.carriedBy != null && c.carriedBy !== s.id) return FAIL;
      st.k = (st.k || 0) + 1; s.anim = 'dig'; s.face = { x: c.x, z: c.z };
      if (st.k < 10) return RUN;
      c.carriedBy = s.id; s.carryCorpse = c.id; return DONE;
    }
    // bury
    if (s.carryCorpse !== c.id) return FAIL;
    st.k = (st.k || 0) + 1; s.anim = 'dig'; s.face = { x: b.cx, z: b.cz };
    c.x = s.x; c.z = s.z;
    if (st.k < st.dur) return RUN;
    const slot = GRAVE_SLOTS[b.graves.length % GRAVE_SLOTS.length];
    b.graves.push({ name: c.name, label: c.label, t: e.time, cause: c.cause, slot: b.graves.length % GRAVE_SLOTS.length, faction: c.faction });
    this.corpses = this.corpses.filter(k => k !== c); s.carryCorpse = null; this.buried++; this.today.buried++;
    const fee = this.cfg.burialFee, T = e.economy.treasuryOf(b.faction);
    if (e.economy.transfer(T, b, fee)) { b.revenueToday += fee; }
    b.note(`${c.label} toprağa verildi`);
    e.log.log('death', `⚰️ ${s.label}, ${ek(c.label, 'acc')} ${bek(b.name, 'gen')} mezarlığına gömdü (${T.name} ${fmtMoney(fee)} ödedi).`, { bld: b.id, alert: 'burial' });
    s.think(`${c.name} için bir mezar kazdım.`);
    return DONE;
  }
  // ---- hastalık ----
  infect(s, amt, why) {
    if (s.sick <= 0) { this.today.infected++; s.think(`Hastalandım: ${why}.`); if (this.e.rng.chance(0.35)) this.e.log.log('death', `🤒 ${s.label} hastalandı (${why}).`, { sim: s.id, alert: 'sick' }); }
    s.sick = Math.max(s.sick, amt);
  }
  contact(a, b) { // sohbet sırasında bulaşma
    const D = this.cfg.disease; if (D <= 0) return;
    if (b.sick > 30 && a.sick <= 0 && this.e.rng.chance(0.001 * D)) this.infect(a, 10, `${b.first} ile temas`);
  }
  candidates(s, add) {
    if (s.sick > 55 && !s.jailed) add(5 + s.sick / 25, 'sickRest', `Ağır hasta (hastalık ${Math.round(s.sick)}); yatıp dinlenmesi gerekiyor.`);
  }
  build(s, key) {
    if (key !== 'sickRest') return null;
    const e = this.e, home = s.homeId != null ? e.buildingById.get(s.homeId) : null;
    if (home && home.state === 'operational') return { plan: [{ t: 'move', x: home.door.x, z: home.door.z }, { t: 'sleep', home: home.id }], obj: 'Hasta yatağında', reason: 'Evinde dinlenerek iyileşmeye çalışıyor.' };
    return { plan: [{ t: 'idle', dur: 60, anim: 'sick' }], obj: 'Hasta, kıvranıyor', reason: 'Evi olmadığı için açıkta dinleniyor.' };
  }
  hourly() {
    const e = this.e, D = this.cfg.disease, rng = e.rng;
    // dört günden uzun süre gömülmeyen cesetler kemiğe döner
    for (const c of [...this.corpses]) if (c.carriedBy == null && e.time - c.t > 2 * 1440) { this.corpses = this.corpses.filter(k => k !== c); e.log.log('death', `🦴 ${ek(c.label, 'gen')} gömülmeyen cesedi kemiklere dönüştü.`); }
    // çürüyen cesetler çevreye hastalık yayar
    if (D > 0 && this.corpses.length) for (const s of e.sims) { // her Sim için en kötü yakın ceset tek bir zar
      if (s.hidden || s.sick > 0) continue; let worst = 0;
      for (const c of this.corpses) if (c.carriedBy == null && dist2(s.x, s.z, c.x, c.z) < 14 * 14) worst = Math.max(worst, this.rot(c));
      if (worst > 0 && rng.chance(0.04 * worst * D)) this.infect(s, 12, 'çürüyen bir cesetten bulaştı');
    }
    for (const s of [...e.sims]) {
      if (D > 0 && s.hunger <= 0 && s.sick <= 0 && rng.chance(0.012 * D)) this.infect(s, 8, 'açlıktan bağışıklığı zayıfladı');
      if (s.sick <= 0) continue;
      const home = s.homeId != null, rec = s.hunger > 50 ? (home ? 9 : 5.5) : s.hunger > 25 ? 3 : 0;
      s.sick = clamp(s.sick + 3.6 * D - rec - (s.sleeping ? 2.5 : 0) + rng.range(-2, 2.5), 0, 100);
      if (s.sick <= 0) { s.think('İyileştim!'); continue; }
      if (s.sick >= 100) this.kill(s, 'hastalıktan öldü');
    }
  }
  daily() {
    const e = this.e;
    this.history.push({ day: e.day - 1, ...this.today, sick: e.sims.filter(s => s.sick > 0).length, corpses: this.corpses.length });
    if (this.history.length > 60) this.history.shift();
    if (this.today.deaths) e.log.log('death', `🕯️ Dün ${this.today.deaths} kişi öldü, ${this.today.buried} kişi gömüldü. Sokakta ${this.corpses.length} ceset bekliyor.`);
    this.today = { deaths: 0, buried: 0, infected: 0 };
    for (const f in this.deathsBy) this.deathsBy[f] = Math.max(0, this.deathsBy[f] - 1); // "yakın zamandaki ölümler" sönümlenir
  }
}
export { r2, DAY };
