// =====================================================================
// AİLE, DOĞUM, YAŞLANMA ve MİRAS
// - Birbirini seven iki yetişkin evlenir. Aynı evde yaşayan ve karnı tok
//   bir çift kolayca çocuk sahibi olur (gerçek hayattaki gibi).
// - Herkes yaşlanır: çocuklar büyür, yaşlılar emekli olur ve sonunda ölür.
// - Ölenin evi ve parası çocuklarına (yoksa eşine) kalır. Varissiz kalan
//   evler ahlakı yüksek ama durumu kötü kişilere verilir.
// =====================================================================
import { HOUSE, MORAL_TRAITS, PERSONALITIES, clamp, dist2, fmtMoney, ek, bek, r2 } from '../core/constants.js';
import { SimAgent } from './agent.js';

export class FamilySystem {
  constructor(engine) { this.e = engine; this.births = 0; this.marriages = 0; this.oldAgeDeaths = 0; this.today = { births: 0, marriages: 0 }; this.history = []; }
  get cfg() { return this.e.cfg.life; }
  yearMin() { return Math.max(60, this.cfg.daysPerYear * 1440); } // bir yaş yılı kaç sim-dakikası
  minorsOf(s) { return s.children.map(id => this.e.simById(id)).filter(c => c && c.isChild); }
  spouse(s) { return this.e.simById(s.spouseId); }
  mother(s) { return this.e.simById(s.parents[0]); }
  father(s) { return this.e.simById(s.parents[1]); }
  // ---- başlangıç: bazı yetişkinler evli başlar ----
  initCouples(f) {
    const e = this.e, adults = e.sims.filter(s => s.faction === f && !s.spouseId && s.age < 50);
    const men = adults.filter(s => s.sex === 'm'), women = adults.filter(s => s.sex === 'f');
    const n = Math.floor(Math.min(men.length, women.length) * 0.35);
    for (let k = 0; k < n; k++) this.marry(men[k], women[k], true);
  }
  marry(a, b, quiet) {
    a.spouseId = b.id; b.spouseId = a.id; a.befriend(b.id, 30); b.befriend(a.id, 30); this.marriages++; this.today.marriages++;
    const e = this.e, ha = e.buildingById.get(a.homeId), hb = e.buildingById.get(b.homeId);
    if (ha && ha !== hb && ha.residents.length < HOUSE.capacity) e.housing.join(b, ha); else if (hb && hb !== ha && hb.residents.length < HOUSE.capacity) e.housing.join(a, hb);
    if (!quiet) {
      a.think(`${b.first} ile evlendim!`); b.think(`${a.first} ile evlendim!`);
      e.log.log('life', `💍 ${a.label} ile ${b.label} evlendi.`, { sim: a.id, x: a.x, z: a.z, alert: 'marriage' });
      e.morality.fx.push({ type: 'love', x: a.x, z: a.z });
    }
  }
  // ---- doğum ----
  birth(m) {
    const e = this.e, f = this.father(m) || this.spouse(m), rng = e.rng;
    const c = e.spawnSim(m.x + 0.5, m.z, 0, m.faction);
    c.age = 0; c.parents = [m.id, f ? f.id : null]; c.born = e.time; e.brains.assign(c, rng.chance(0.5) || !f ? m : f); e.brains.onBirth(c);
    if (f) c.last = f.last; c.name = `${c.first} ${c.last}`;
    m.children.push(c.id); if (f) f.children.push(c.id);
    // kalıtım: görünüm, kişilik ve ahlak anne-babadan
    const p2 = f || m;
    c.look.skin = rng.chance(0.5) ? m.look.skin : p2.look.skin; c.look.hair = rng.chance(0.5) ? m.look.hair : p2.look.hair;
    c.look.height = (m.look.height + p2.look.height) / 2 + rng.range(-0.05, 0.05); c.look.girth = (m.look.girth + p2.look.girth) / 2 + rng.range(-0.06, 0.06);
    c.primary = rng.chance(0.6) ? rng.pick([m.primary, p2.primary]) : rng.pick(PERSONALITIES); do { c.secondary = rng.pick(PERSONALITIES); } while (c.secondary === c.primary);
    c.tr = SimAgent.traits(c.primary, c.secondary);
    c.morality = clamp((m.morality + p2.morality) / 2 + rng.normal() * 15, -100, 100);
    c.moralTrait = rng.chance(0.6) ? rng.pick([m.moralTrait, p2.moralTrait]) : c.moralTrait;
    c.hunger = 80; c.energy = 90; c.homeId = m.homeId; c.money = 0; c.skills = Object.fromEntries(Object.keys(c.skills).map(k => [k, 0]));
    c.profession = 'Bebek'; c.objective = 'Annesinin kucağında'; c.reason = 'Yeni doğdu.';
    m.nextBirth = e.time + this.yearMin() * 0.6; m.pregnantUntil = 0; this.births++; this.today.births++;
    m.think(`${c.first} adında bir ${c.sex === 'f' ? 'kızım' : 'oğlum'} oldu!`); if (f) f.think(`${c.first} dünyaya geldi!`);
    e.log.log('life', `👶 ${m.label}${f ? ` ve ${f.label}` : ''} bir ${c.sex === 'f' ? 'kız' : 'erkek'} bebek kucağına aldı: ${c.first}.`, { sim: c.id, x: m.x, z: m.z, alert: 'birth' });
    e.morality.fx.push({ type: 'love', x: m.x, z: m.z });
  }
  // ---- saatlik: yaşlanma, büyüme, beslenme, evlilik, gebelik ----
  hourly() {
    const e = this.e, rng = e.rng, C = this.cfg, dAge = 60 / this.yearMin(), m = e.minuteOfDay;
    const cap = Math.min(e.cfg.pop.max, 395);
    for (const s of [...e.sims]) {
      const was = s.age; s.age += dAge;
      if (s.isChild) {
        // çocuk anne-babasının evinde yaşar ve onlar tarafından beslenir
        const par = [this.mother(s), this.father(s)].filter(Boolean);
        const own = e.buildings.find(b => b.kind === 'house' && b.state === 'operational' && b.ownerId === s.id);
        const home = par.map(p => p.homeId).find(h => h != null) ?? own?.id; s.homeId = home ?? null;
        s.profession = s.age < 3 ? 'Bebek' : s.age < 13 ? 'Çocuk' : 'Genç';
        if (s.hunger < 65) { const p = par.find(q => q.foodCount() > 0); if (p) { const g = (p.inv.bread || 0) > 0 ? 'bread' : 'berries'; p.inv[g]--; if (!p.inv[g]) delete p.inv[g]; s.inv[g] = (s.inv[g] || 0) + 1; } }
        if (s.age >= 16 && was < 16) this.comeOfAge(s);
      }
      if (s.age >= 68 && was < 68) { if (s.employerId != null) e.jobs.release(s, 'emekli oldu', false, true); s.think('Artık emekli oldum.'); }
      // yaşlılıktan ölüm (yıllık risk yaşla katlanarak artar)
      if (s.age > C.elderAge) {
        const hz = s.age > C.maxAge + 5 ? 1e9 : 0.02 * Math.exp((s.age - C.elderAge) / 7) * (s.sick > 0 ? 2 : 1);
        if (rng.chance(1 - Math.exp(-hz * dAge))) { this.oldAgeDeaths++; e.health.kill(s, `${Math.floor(s.age)} yaşında yaşlılıktan öldü`); continue; }
      }
      if (s.pregnantUntil && e.time >= s.pregnantUntil) { if (e.sims.length < cap) this.birth(s); else s.pregnantUntil = 0; }
    }
    // evlilik: karşılıklı sevgisi yüksek, bekâr, karşı cinsten yetişkinler
    for (const s of e.sims) {
      if (s.spouseId != null || s.isChild || s.age > 62) continue;
      for (const [id, aff] of s.relations) {
        if (aff < 13) continue; const o = e.simById(id);
        if (!o || o.spouseId != null || o.isChild || o.sex === s.sex || o.faction !== s.faction || o.age > 62 || o.affinity(s.id) < 13 || s.parents.includes(o.id) || o.parents.includes(s.id) || (s.parents[0] != null && s.parents[0] === o.parents[0])) continue;
        this.marry(s, o); break;
      }
    }
    // gebelik: gece, aynı evde yaşayan, karnı tok çiftler
    // toplumun gıda güvencesi: kıtlıkta doğurganlık düşer (aşırı nüfus çöküşünü önler)
    const secure = {}; for (const f of ['human', 'orc']) { const ss = e.sims.filter(s => s.faction === f); let food = 0; for (const b of e.buildings) if (b.faction === f) food += b.avail('bread') + b.avail('berries') * 0.5; const hun = ss.length ? ss.reduce((a, s) => a + s.hunger, 0) / ss.length : 0; secure[f] = clamp((hun - 40) / 25, 0, 1) * clamp(0.3 + food / Math.max(1, ss.length) * 1.5, 0, 1); }
    if ((m === 22 * 60 || m === 60 || m === 4 * 60) && e.sims.length < cap) for (const w of e.sims) {
      if (w.sex !== 'f' || w.spouseId == null || w.age < 16 || w.age > 45 || w.pregnantUntil || e.time < w.nextBirth) continue;
      const h = this.spouse(w); if (!h || w.hunger < 45 || h.hunger < 45 || w.money + h.money + (w.foodCount() + h.foodCount()) * 6 < 10) continue;
      const homeId = w.homeId ?? h.homeId, home = e.buildingById.get(homeId); if (!home || home.state !== 'operational') continue; // barınak şart
      if (w.homeId !== homeId && home.residents.length < HOUSE.capacity + 1) { e.housing.leave(w); home.residents.push(w.id); w.homeId = homeId; }
      if (h.homeId !== homeId && home.residents.length < HOUSE.capacity + 1) { e.housing.leave(h); home.residents.push(h.id); h.homeId = homeId; }
      if (rng.chance(clamp(0.6 * C.fertility * secure[w.faction], 0, 1))) { w.pregnantUntil = e.time + Math.max(240, this.yearMin() * 0.4); w.think('Bir bebek bekliyoruz!'); h.think('Baba oluyorum!'); }
    }
    if (m === 8 * 60) for (const b of e.buildings) if (b.kind === 'house' && b.state === 'operational' && b.ownerId == null) this.grantHouse(b, 'sahipsiz kalmış');
  }
  comeOfAge(s) {
    const e = this.e; s.profession = 'İşsiz'; s.objective = 'Yetişkinliğe adım attı'; s.skills.farming += 0.3;
    const h = e.buildingById.get(s.homeId);
    if (h && h.residents.length < HOUSE.capacity) h.residents.push(s.id); else s.homeId = null;
    e.log.log('life', `🎓 ${s.label} 16 yaşına bastı ve yetişkin oldu.`, { sim: s.id, alert: 'adult' });
  }
  // ---- miras ----
  heirs(s) { return s.children.map(id => this.e.simById(id)).filter(Boolean).sort((a, b) => b.age - a.age); }
  inherit(s) {
    const e = this.e, kids = this.heirs(s), sp = this.spouse(s), adultKid = kids.find(k => !k.isChild);
    if (sp) { sp.spouseId = null; sp.think(`${s.first} öldü… dul kaldım.`); sp.moralEvent(-0.5); }
    for (const k of kids) k.think(`${s.first} öldü, yasa boğulduk.`);
    for (const b of e.buildings) {
      if (b.ownerId !== s.id || b.state === 'abandoned') continue;
      if (b.kind === 'house') {
        if (b.state === 'construction') continue;
        const heir = kids.find(k => !k.isChild && b.residents.includes(k.id)) || adultKid || sp || kids[0];
        if (heir) {
          b.ownerId = heir.id; b.name = `${ek(heir.first, 'gen')} ${b.rental ? 'Kiralık Evi' : 'Evi'}`;
          if (!heir.isChild && heir.homeId !== b.id && b.residents.length < HOUSE.capacity + 1 && !e.buildingById.get(heir.homeId)?.ownerId) { e.housing.join(heir, b); }
          e.log.log('life', `🏠 ${s.label} ölünce evi ${ek(heir.label, 'dat')} miras kaldı.`, { bld: b.id, alert: 'inherit' }); b.note(`${heir.label} miras olarak devraldı`);
        } else { b.ownerId = null; b._pendingGrant = true; }
      } else if (b.isBusiness && adultKid) {
        b.ownerId = adultKid.id; adultKid.owned.push(b.id); b.name = `${ek(adultKid.first, 'gen')} ${b.def.poss}`;
        e.log.log('econ', `📜 ${adultKid.label}, babasından/annesinden ${b.name} işletmesini devraldı.`, { bld: b.id, alert: 'inherit' });
      }
    }
    // hisseler çocuklara geçer
    if (adultKid) for (const b of e.buildings) { const v = b.shareholders.get(s.id); if (v) { b.shareholders.delete(s.id); b.addShare(adultKid, v); } }
    // para mirası
    const hs = [...kids, ...(sp ? [sp] : [])];
    if (hs.length && s.money > 0) { const each = r2(s.money / hs.length); for (const h of hs) e.economy.transfer(s, h, Math.min(each, s.money)); }
    return hs.length;
  }
  // varissiz evler: ahlakı yüksek ama durumu kötü olanlara
  grantHouse(b, why) {
    const e = this.e;
    const cands = e.sims.filter(s => s.faction === b.faction && !s.isChild && s.morality > 10 && !(e.buildingById.get(s.homeId)?.ownerId === s.id) && (s.homeId == null || s.money < 60));
    if (!cands.length) return false;
    const score = s => s.morality + (s.homeId == null ? 50 : 15) - s.money / 4 + this.minorsOf(s).length * 10 + (s.spouseId ? 5 : 0);
    cands.sort((a, c) => score(c) - score(a)); const w = cands[0];
    b.ownerId = w.id; b._pendingGrant = false; b.rental = false; b.name = `${ek(w.first, 'gen')} Evi`;
    if (w.homeId !== b.id) { if (b.residents.length >= HOUSE.capacity) { const out = e.simById(b.residents.find(id => id !== w.id)); if (out) e.housing.leave(out); } e.housing.join(w, b); }
    const sp = this.spouse(w); if (sp && sp.homeId !== b.id && b.residents.length < HOUSE.capacity) e.housing.join(sp, b);
    w.moralEvent(2, `${why} bir ev bana verildi.`); w.think(`Bana bir ev verildi: ${b.name}!`);
    e.log.log('good', `🗝️ ${why === 'sahipsiz kalmış' ? 'Sahipsiz kalan' : 'Varissiz'} ev, erdemli ama yoksul ${ek(w.label, 'dat')} verildi (ahlak ${Math.round(w.morality)}, ${fmtMoney(w.money)}).`, { bld: b.id, sim: w.id, alert: 'houseGift' });
    return true;
  }
  // ---- çocuk davranışı ----
  decideChild(s) {
    const e = this.e, t = e.minuteOfDay, rng = e.rng, mom = this.mother(s) || this.father(s);
    const home = s.homeId != null ? e.buildingById.get(s.homeId) : null;
    const night = t >= 21 * 60 || t < 6 * 60 + 30;
    const set = (plan, action, obj, reason) => { s.plan = plan; s.action = action; s.objective = obj; s.reason = reason; };
    if (night || s.energy < 20) {
      if (home && home.state === 'operational') return set([{ t: 'move', x: home.door.x, z: home.door.z }, { t: 'sleep', home: home.id }], 'sleep', `${bek(home.name, 'loc')} uyuyor`, 'Çocuklar erken yatar.');
      const c = mom || s; return set([{ t: 'move', x: c.x + 0.8, z: c.z + 0.4 }, { t: 'sleep', home: null }], 'sleep', 'Ailesinin yanında uyuyor', 'Evleri yok.');
    }
    if (s.foodCount() > 0 && s.hunger < 70) return set([{ t: 'eat' }], 'eat', 'Yemek yiyor', 'Ailesi doyurdu.');
    if (s.hunger < 40 && s.age >= 6) { const nd = e.world.findNearestNode('berry', s.x, s.z, n => n.amount >= 2, 6); if (nd) { nd.reservedBy = s.id; s.nodeResv = nd.id; return set([{ t: 'move', x: nd.x + 0.8, z: nd.z }, { t: 'gather', node: nd.id, qty: 4 }, { t: 'eat', opt: true }], 'forage', 'Böğürtlen topluyor', 'Karnı aç.'); } }
    if (s.age < 3 || (mom && rng.chance(0.25))) {
      if (mom && !mom.hidden) return set([{ t: 'follow', p: mom.id, dur: 40 }], 'follow', `${ek(mom.first, 'gen')} peşinden gidiyor`, s.age < 3 ? 'Bebekler annesinin yanından ayrılmaz.' : 'Annesini/babasını izliyor.');
    }
    const kid = e.sims.find(o => o !== s && o.isChild && o.age >= 3 && !o.hidden && dist2(o.x, o.z, s.x, s.z) < 30 * 30 && o.action !== 'sleep');
    if (kid && rng.chance(0.35)) return set([{ t: 'social', p: kid.id, dur: 30 }], 'socialize', `${ek(kid.first, 'ins')} oynuyor`, 'Arkadaşıyla oyun oynuyor.');
    const c = home ? home.door : mom || e.centerOf(s), a = rng.next() * 6.28, r = 2 + rng.next() * 7;
    s.skills[rng.pick(Object.keys(s.skills))] += 0.01;
    return set([{ t: 'move', x: c.x + Math.cos(a) * r, z: c.z + Math.sin(a) * r, run: rng.chance(0.5) }, { t: 'idle', dur: 25 + rng.int(0, 20), anim: 'play' }], 'play', 'Oyun oynuyor', 'Çocukluğun tadını çıkarıyor.');
  }
  runStep(s, st, RUN, DONE, FAIL) { // 'follow': anne/babanın yanında kal
    const o = this.e.simById(st.p); if (!o || o.hidden) return DONE;
    const d = Math.hypot(o.x - s.x, o.z - s.z);
    if (d > 1.6) { const mv = Math.min(1.4 * s.speedMul, d - 1.2); s.x += (o.x - s.x) / d * mv; s.z += (o.z - s.z) / d * mv; s.heading = Math.atan2(o.x - s.x, o.z - s.z); s.moving = true; s.anim = 'walk'; }
    else { s.anim = 'idle'; s.face = { x: o.x, z: o.z }; }
    st.k = (st.k || 0) + 1; return st.k >= st.dur ? DONE : RUN;
  }
  daily() {
    this.history.push({ day: this.e.day - 1, ...this.today }); if (this.history.length > 60) this.history.shift();
    if (this.today.births || this.today.marriages) this.e.log.log('life', `👪 Dün ${this.today.births} bebek doğdu, ${this.today.marriages} çift evlendi.`);
    this.today = { births: 0, marriages: 0 };
  }
}
export { MORAL_TRAITS };
