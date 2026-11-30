// =====================================================================
// OLAY GÜNLÜĞÜ ve EKONOMİ SİSTEMİ (defter, hazine, para arzı, istatistik)
// =====================================================================
import { r2, fmtMoney } from '../core/constants.js';

export class EventLogger {
  constructor(engine) { this.e = engine; this.all = []; this.tx = []; this.econ = []; this.moral = []; this.seq = 0; }
  push(list, cat, text, max = 400, ref = null) { const ev = { id: ++this.seq, t: this.e.time, cat, text, ref }; list.push(ev); if (list.length > max) list.splice(0, list.length - max); return ev; }
  // ref: { sim, bld, x, z, alert } — uyarı/ses sistemi için olayın konumu ve türü
  log(cat, text, ref = null) {
    this.push(this.all, cat, text, 600, ref);
    if (cat === 'econ') this.push(this.econ, cat, text);
    if (cat === 'crime' || cat === 'good') this.push(this.moral, cat, text);
  }
  trade(text, important) { this.push(this.tx, 'trade', text); if (important) this.push(this.all, 'trade', text, 600); }
}

export class EconomySystem {
  constructor(engine) {
    this.e = engine; const P = engine.cfg.policy;
    this.treasuries = { human: { id: 'treasury', name: 'Kasaba Hazinesi', money: 0, inv: {}, faction: 'human' }, orc: { id: 'treasuryOrc', name: 'Klan Hazinesi', money: 0, inv: {}, faction: 'orc' } };
    this.taxRate = P.taxRate; this.levyRate = P.levyRate; this.levyThreshold = P.levyThreshold;
    this.reliefOn = P.poorRelief; this.reliefThreshold = P.reliefThreshold;
    this.producedTotal = {}; this.producedToday = {}; this.producedYesterday = {};
    this.consumedToday = {}; this.consumedYesterday = {};
    this.txToday = 0; this.volumeToday = 0; this.txYesterday = 0; this.volumeYesterday = 0;
    this.wagesToday = 0; this.wagesYesterday = 0; this.reliefTotal = 0; this.taxTotal = 0; this.levyTotal = 0;
    this.finesTotal = 0; this.charityTotal = 0; this.stolenTotal = 0;
  }
  get treasury() { return this.treasuries.human; }
  treasuryOf(f) { return this.treasuries[f || 'human']; }
  transfer(from, to, amt) {
    amt = r2(amt); if (amt <= 0) return true;
    if (from.money + 1e-9 < amt) return false;
    from.money = r2(from.money - amt); to.money = r2(to.money + amt); return true;
  }
  produced(g, q) { if (q <= 0) return; this.producedTotal[g] = (this.producedTotal[g] || 0) + q; this.producedToday[g] = (this.producedToday[g] || 0) + q; }
  consumed(g, q) { if (q <= 0) return; this.consumedToday[g] = (this.consumedToday[g] || 0) + q; }
  breakdown() {
    let sims = 0, biz = 0; for (const s of this.e.sims) sims += s.money; for (const b of this.e.buildings) biz += b.money;
    const tr = this.treasuries.human.money + this.treasuries.orc.money;
    return { sims: r2(sims), biz: r2(biz), treasury: r2(tr), treasuryH: r2(this.treasuries.human.money), treasuryO: r2(this.treasuries.orc.money), total: r2(sims + biz + tr) };
  }
  daily() {
    this.producedYesterday = this.producedToday; this.producedToday = {};
    this.consumedYesterday = this.consumedToday; this.consumedToday = {};
    this.txYesterday = this.txToday; this.volumeYesterday = this.volumeToday; this.txToday = 0; this.volumeToday = 0;
    this.wagesYesterday = this.wagesToday; this.wagesToday = 0;
  }
  wealthLevy() {
    if (this.levyRate <= 0) return;
    const e = this.e; let total = 0, n = 0;
    for (const s of e.sims) { if (s.money > this.levyThreshold) { const amt = r2((s.money - this.levyThreshold) * this.levyRate); if (this.transfer(s, this.treasuryOf(s.faction), amt)) { total += amt; n++; } } }
    this.levyTotal += total;
    if (total > 0) e.log.log('econ', `Bey'in servet vergisi ${n} varlıklı Sim'den ${fmtMoney(total)} topladı (${this.levyThreshold} akçe üzeri birikimin %${Math.round(this.levyRate * 100)}'i).`);
  }
  poorRelief() {
    if (!this.reliefOn) return;
    for (const f of ['human', 'orc']) this.reliefFor(f);
  }
  reliefFor(f) {
    const e = this.e, T = this.treasuryOf(f), poor = e.sims.filter(s => s.faction === f && !s.isChild && s.money < this.reliefThreshold);
    if (!poor.length || T.money < 300) return;
    const budget = (T.money - 300) * 0.3, each = r2(Math.min(14, budget / poor.length));
    if (each < 0.5) return;
    for (const s of poor) { this.transfer(T, s, each); s.moralEvent(0.6, 'Hazineden yoksul yardımı aldı.'); }
    this.reliefTotal += each * poor.length;
    e.log.log('econ', `${T.name} ${poor.length} yoksul ${f === 'orc' ? 'Ork' : 'Sim'}'e kişi başı ${fmtMoney(each)} yardım ödedi (arsa harçları ve satış vergisinden).`);
  }
}
