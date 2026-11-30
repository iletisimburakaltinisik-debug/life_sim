// =====================================================================
// DİPLOMASİ & SAVAŞ — İnsanlar ve nehrin doğusundaki Orklar
// - İlişki −100…+100; başlangıçta iki halk birbirini sevmez.
// - Barışta ticaret ve ırklar arası dostluk ilişkiyi iyileştirir.
// - Gerginlik/savaş zamanında ekonomisi iyi olan taraf baskın düzenler:
//   savaşçılar nehri geçer, savunanlarla çarpışır, dükkânları yağmalar.
// =====================================================================
import { clamp, dist2, fmtMoney, r2, InventorySystem, GOODS, FACTION, ek } from '../core/constants.js';

const OTHER = { human: 'orc', orc: 'human' };
export const DIPLO_TR = { peace: '🕊️ Barış', tension: '⚠️ Gerginlik', war: '⚔️ Savaş' };

export class DiplomacySystem {
  constructor(engine) {
    this.e = engine; const C = engine.cfg.orcs;
    this.enabled = !!C.enabled; this.base = C.relation; this.rel = C.relation;
    this.raid = null; this.cooldown = { human: 0, orc: 0 }; this.history = []; this.raids = [];
    this.today = { trade: 0, friendly: 0 }; this.tradeTotal = 0; this.lastState = this.state;
  }
  get state() { return !this.enabled ? 'peace' : this.rel < -60 ? 'war' : this.rel < -30 ? 'tension' : 'peace'; }
  canTrade() { return this.enabled && this.state === 'peace'; }
  shift(d) { this.rel = clamp(this.rel + d, -100, 100); this.checkState(); }
  checkState() {
    const st = this.state; if (st === this.lastState) return;
    if (st === 'war') this.warSince = this.e.time;
    const e = this.e, up = ['war', 'tension', 'peace'].indexOf(st) > ['war', 'tension', 'peace'].indexOf(this.lastState);
    const msg = { peace: '🕊️ İnsanlar ile Orklar arasında barış sağlandı — nehrin iki yakası yeniden ticaret yapabilir.', tension: up ? '⚠️ Savaş sona erdi ama güvensizlik sürüyor; sınır ticareti kapalı.' : '⚠️ İnsanlar ile Orklar arasında gerginlik tırmanıyor; sınır ticareti durdu.', war: '⚔️ Savaş ilan edildi! İnsanlar ile Orklar artık açıkça düşman.' }[st];
    e.log.log('war', msg, { alert: st === 'war' ? 'war' : st === 'peace' ? 'peace' : 'tension' });
    this.lastState = st;
  }
  onTrade(total) { if (!this.enabled) return; this.today.trade += total; this.tradeTotal += total; if (this.today.trade < 90) this.shift(0.08); }
  onFriendly(a, b) { this.today.friendly++; if (this.today.friendly < 400) this.shift(0.004); a.befriend(b.id, 0.05); }
  // ---- ekonomik güç: saldırı kararını etkiler ----
  strength(f) {
    const ss = this.e.sims.filter(s => s.faction === f); const n = ss.length; if (!n) return { n: 0, money: 0, hunger: 0, good: false, fighters: [] };
    const money = ss.reduce((a, s) => a + s.money, 0) / n, hunger = ss.reduce((a, s) => a + s.hunger, 0) / n;
    const fighters = ss.filter(s => !s.isChild && s.age < 62 && !s.hidden && !s.jailed && s.hp > 60 && s.energy > 35 && s.sick < 30 && s.carryCorpse == null);
    const tr = this.e.economy.treasuryOf(f).money;
    const biz = this.e.buildings.filter(b => b.faction === f && b.isBusiness && b.state === 'operational').length;
    return { n, money, hunger, fighters, good: hunger > 55 && money > 40 && biz >= 5 && tr > 300 && fighters.length >= 6 };
  }
  hourly() {
    if (!this.enabled) return;
    const e = this.e, m = e.minuteOfDay;
    if (m === 17 * 60 && !this.raid) {
      const C = e.cfg.orcs;
      for (const f of ['orc', 'human']) {
        if (this.state === 'peace' || e.time < this.cooldown[f]) continue;
        const S = this.strength(f); if (!S.good) continue;
        const aggr = f === 'orc' ? C.aggression : C.humanAggression;
        if (e.rng.chance((this.state === 'war' ? 0.45 : 0.14) * aggr)) { this.launch(f, S); break; }
      }
    }
  }
  daily() {
    if (!this.enabled) return;
    const e = this.e;
    this.shift((this.base - this.rel) * 0.12);
    // sınır olayları: iki halk birbirini sevmez; ekonomisi güçlü taraf daha kibirli olur
    const S = this.strength('orc'), H = this.strength('human');
    if (e.day < 5) return; // ilk günler sakin geçer
    if (S.good && e.rng.chance(0.2 * e.cfg.orcs.aggression)) { e.log.log('war', '🪓 Zenginleşen ork şefleri insanlardan haraç istedi; reddedilince küstah tehditler savurdular.', { alert: 'incident' }); this.shift(-e.rng.range(8, 16)); }
    if (H.good && e.rng.chance(0.18 * e.cfg.orcs.humanAggression)) { e.log.log('war', '🛡️ Varlıklı kasaba lordları nehrin doğusundaki toprakları "hak ettiklerini" ilan etti.', { alert: 'incident' }); this.shift(-e.rng.range(6, 12)); }
    if (e.rng.chance(0.35)) {
      const d = -e.rng.range(5, 14) * (0.6 + e.cfg.orcs.aggression * 0.4) * ((S.good || H.good) ? 1.25 : 0.8);
      const txt = e.rng.pick(['Sınırda bir ork avcısı ile insan oduncular arasında kavga çıktı.', 'Bir insan çobanı orkların sürüsünden hayvan çaldığı iddiasıyla dövüldü.', 'Köprü başında iki halkın gençleri birbirine taş attı.', 'Orklar nehir kıyısına insanları aşağılayan bir totem dikti.', 'Kasaba meydanında orklar aleyhine kışkırtıcı bir vaaz verildi.']);
      e.log.log('war', `🔥 Sınır olayı: ${txt}`, { alert: 'incident' }); this.shift(d);
    }
    // savaş yorgunluğu: ağır kayıplardan sonra barış antlaşması
    const recent = this.raids.filter(r => e.time - r.endT < 3 * 1440), dead = recent.reduce((a, r) => a + r.kills.human + r.kills.orc, 0);
    if (this.state === 'war' && (dead >= 8 || e.time - (this.warSince || e.time) > 3 * 1440) && e.rng.chance(0.4)) {
      this.rel = -28; this.lastState = 'war'; this.checkState();
      e.log.log('war', `📜 Ağır kayıplardan bıkan iki halk ateşkes antlaşması imzaladı (son günlerde ${dead} ölü).`, { alert: 'treaty' });
    }
    this.history.push({ day: this.e.day - 1, rel: this.rel, state: this.state, trade: this.today.trade });
    if (this.history.length > 60) this.history.shift();
    this.today = { trade: 0, friendly: 0 };
  }
  // ---- baskın ----
  launch(att, S) {
    const e = this.e, tgt = OTHER[att], C = e.world.centers[tgt];
    const n = Math.min(20, Math.max(5, Math.round(S.fighters.length * 0.3)));
    const raiders = S.fighters.sort((a, b) => (b.hp + b.energy) - (a.hp + a.energy)).slice(0, n);
    this.raid = { att, tgt, start: e.time, end: e.time + 5 * 60, raiders: new Set(raiders.map(s => s.id)), kills: { human: 0, orc: 0 }, loot: 0, wounded: 0 };
    for (const s of raiders) {
      e.ai.abort(s);
      s.plan = [{ t: 'move', x: C.x + e.rng.range(-8, 8), z: C.z + e.rng.range(-8, 8), run: true }, { t: 'raid' }];
      s.action = 'raid'; s.objective = `${FACTION[tgt].name} yerleşimine baskın`; s.reason = `Ekonomisi güçlü olan ${FACTION[att].name.toLocaleLowerCase('tr')} saldırıya geçti.`;
      s.think('Savaş borusu çaldı — baskına gidiyoruz!');
    }
    this.cooldown[att] = e.time + 36 * 60;
    e.log.log('war', `📯 ${n} ${att === 'orc' ? 'Ork savaşçısı' : 'İnsan askeri'} nehri geçip ${FACTION[tgt].name.toLocaleLowerCase('tr')} yerleşimine baskına çıktı!`, { x: C.x, z: C.z, alert: 'raid' });
    this.shift(-6);
  }
  tick() {
    const R = this.raid; if (!R) return;
    const e = this.e;
    const raiders = [...R.raiders].map(id => e.simById(id)).filter(s => s && s.action === 'raid');
    // savunucuları topla
    if (e.tickCount % 10 === 0) { // savunucuları topla: baskıncı başına en fazla ~1,3 savunucu (en yakın sağlıklı yetişkinler)
      const cap = Math.ceil(raiders.length * 1.3) - e.sims.filter(d => d.action === 'defend').length;
      if (cap > 0) {
        const cands = e.sims.filter(d => d.faction === R.tgt && !d.isChild && d.age < 65 && !d.hidden && !d.jailed && d.action !== 'defend' && d.hp > 50 && d.energy > 25 && d.sick < 40 && d.carryCorpse == null)
          .map(d => ({ d, dd: Math.min(...raiders.map(r => dist2(r.x, r.z, d.x, d.z))) })).filter(o => o.dd < 45 * 45).sort((a, c) => a.dd - c.dd).slice(0, cap);
        for (const { d } of cands) { e.ai.abort(d); d.plan = [{ t: 'defend' }]; d.action = 'defend'; d.objective = 'Yerleşimini savunuyor'; d.reason = 'Düşman baskını! Silahını kaptı.'; }
      }
    }
    if (e.time >= R.end || raiders.length <= 1) this.endRaid(raiders);
  }
  endRaid(raiders) {
    const e = this.e, R = this.raid; this.raid = null;
    const home = e.world.centers[R.att];
    for (const s of raiders) { e.ai.abort(s); s.plan = [{ t: 'move', x: home.x + e.rng.range(-6, 6), z: home.z + e.rng.range(-6, 6) }]; s.action = 'idle'; s.objective = 'Baskından dönüyor'; s.reason = 'Baskın sona erdi.'; }
    for (const d of e.sims) if (d.action === 'defend') { e.ai.abort(d); d.action = 'idle'; }
    const sum = `${FACTION[R.att].name} baskını bitti: ${R.kills[R.tgt]} ${FACTION[R.tgt].short.toLocaleLowerCase('tr')} ve ${R.kills[R.att]} ${FACTION[R.att].short.toLocaleLowerCase('tr')} öldü, ${fmtMoney(R.loot)} değerinde yağma.`;
    e.log.log('war', `🏳️ ${sum}`, { alert: 'raidEnd' });
    this.raids.push({ ...R, raiders: R.raiders.size, endT: e.time }); if (this.raids.length > 30) this.raids.shift();
    this.shift(-8 - (R.kills.human + R.kills.orc) * 1.2);
  }
  // ---- adım yürütme ----
  nearestFoe(s, r) {
    let best = null, bd = r * r;
    const R = this.raid;
    for (const o of this.e.sims) {
      if (o.faction === s.faction || o.hidden || o.hp <= 0) continue;
      if (s.action === 'defend' && o.action !== 'raid') continue;
      if (s.action === 'raid' && R && o.faction !== R.tgt) continue;
      const d = dist2(s.x, s.z, o.x, o.z); if (d < bd) { bd = d; best = o; }
    }
    return best;
  }
  strike(s, o) {
    const e = this.e;
    const dmg = e.rng.range(3.5, 9) * (s.faction === 'orc' ? 1.25 : 1) * (0.6 + Math.min(100, s.energy) / 250) * (o.action === 'defend' && o.faction === 'human' ? 0.85 : 1);
    o.hp -= dmg; o.hurtT = e.time; s.energy = Math.max(0, s.energy - 0.6); o.befriend(s.id, -6);
    if (o.hp <= 0) {
      const R = this.raid; if (R) R.kills[o.faction]++;
      e.log.log('war', `☠️ ${s.label}, ${ek(o.label, 'acc')} savaşta öldürdü.`, { sim: s.id, x: o.x, z: o.z, alert: 'killed' });
      e.health.kill(o, 'savaşta öldü', s);
    } else if (o.hp < 30 && (o.action === 'raid' || o.action === 'defend') && e.rng.chance(0.45)) {
      const C = e.world.centers[o.faction]; if (this.raid) this.raid.wounded++;
      e.ai.abort(o); o.plan = [{ t: 'move', x: C.x + e.rng.range(-5, 5), z: C.z + e.rng.range(-5, 5) }, { t: 'idle', dur: 60, anim: 'sick' }]; o.action = 'idle'; o.objective = 'Yaralı, geri çekiliyor'; o.reason = `Ağır yaralandı (can ${Math.round(o.hp)}).`;
    }
  }
  runStep(s, st, RUN, DONE, FAIL) {
    const e = this.e, R = this.raid;
    if (!R) return DONE;
    const foe = this.nearestFoe(s, st.t === 'raid' ? (st.loot ? 2.5 : 9) : 50);
    if (foe) {
      const d = Math.hypot(foe.x - s.x, foe.z - s.z);
      if (d > 1.3) { const sp = 1.9 * s.speedMul, mv = Math.min(sp, d - 1.1); s.x += (foe.x - s.x) / d * mv; s.z += (foe.z - s.z) / d * mv; s.heading = Math.atan2(foe.x - s.x, foe.z - s.z); s.moving = true; s.anim = 'run'; return RUN; }
      s.anim = 'attack'; s.face = { x: foe.x, z: foe.z }; st.k = (st.k || 0) + 1;
      if (st.k % 6 === 0) this.strike(s, foe);
      return RUN;
    }
    if (st.t === 'defend') return DONE;
    // yağma: en yakın düşman binası
    if (!st.loot) {
      let best = null, bd = 45 * 45;
      for (const b of e.buildings) { if (b.faction !== R.tgt || b.state !== 'operational' || !b.isBusiness || b.stockValue() + b.money < 6 || (b.lootedAt && e.time - b.lootedAt < 120)) continue; const dd = dist2(s.x, s.z, b.door.x, b.door.z); if (dd < bd) { bd = dd; best = b; } }
      if (best) st.loot = { b: best.id, k: 0 };
    }
    if (st.loot) {
      const b = e.buildingById.get(st.loot.b); if (!b || b.state !== 'operational') { st.loot = null; return RUN; }
      const d = Math.hypot(b.door.x - s.x, b.door.z - s.z);
      if (d > 1) { const mv = Math.min(1.7 * s.speedMul, d); s.x += (b.door.x - s.x) / d * mv; s.z += (b.door.z - s.z) / d * mv; s.heading = Math.atan2(b.door.x - s.x, b.door.z - s.z); s.moving = true; s.anim = 'run'; return RUN; }
      s.anim = 'steal'; s.face = { x: b.cx, z: b.cz };
      if (++st.loot.k < 18) return RUN;
      let val = 0; const goods = Object.keys(b.inv).filter(g => b.inv[g] > 0).sort((a, c) => GOODS[c].base - GOODS[a].base);
      for (const g of goods.slice(0, 2)) { const q = Math.min(b.inv[g], Math.max(1, Math.floor(14 / GOODS[g].base))); InventorySystem.take(b.inv, g, q); InventorySystem.add(s.inv, g, q); val += q * GOODS[g].base; }
      const cash = r2(Math.min(b.money * 0.25, 30)); if (cash > 0) { e.economy.transfer(b, s, cash); val += cash; }
      b.lootedAt = e.time; b.robbedTimes++; R.loot += val; b.note(`${s.label} tarafından yağmalandı (≈${fmtMoney(val)})`);
      if (val > 0 && e.rng.chance(0.5)) e.log.log('war', `🔥 ${s.label}, ${b.name} işletmesini yağmaladı (≈${fmtMoney(val)}).`, { bld: b.id, alert: 'looted' });
      st.loot = null; return RUN;
    }
    // hedef yok: düşman merkezine doğru ilerle
    const C = e.world.centers[R.tgt], d = Math.hypot(C.x - s.x, C.z - s.z);
    if (d > 6) { const mv = Math.min(1.5 * s.speedMul, d); s.x += (C.x - s.x) / d * mv; s.z += (C.z - s.z) / d * mv; s.heading = Math.atan2(C.x - s.x, C.z - s.z); s.moving = true; s.anim = 'walk'; return RUN; }
    s.anim = 'cheer'; return RUN;
  }
}
