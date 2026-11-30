// =====================================================================
// BİNALAR (işletmeler, inşaat alanları, evler)
// =====================================================================
import { KIND_DEF, HOUSE, GOODS, CELL, HALF, STATIONS, InventorySystem, r2, idx, toCell, ek } from '../core/constants.js';

export class Building {
  constructor(engine, id, kind, plot, owner) {
    const def = KIND_DEF(kind);
    this.e = engine; this.id = id; this.kind = kind; this.def = def; this.isBuilding = true;
    this.i = plot.i; this.j = plot.j; this.size = def.size; this.rot = plot.rot;
    this.cx = (this.i + this.size / 2) * CELL - HALF; this.cz = (this.j + this.size / 2) * CELL - HALF;
    this.door = plot.door;
    this.ownerId = owner ? owner.id : null; this.faction = plot.faction || (owner ? owner.faction : 'human');
    this.graves = [];
    this.state = 'construction';
    this.money = 0; this.inv = {}; this.required = { ...def.cost }; this.delivered = {}; this.incoming = {};
    this.laborDone = 0; this.progress = 0; this.lastProgress = 0; this.stalledHours = 0; this.priceBoost = 1;
    this.jobs = []; this.sellPrice = {}; this.buyPrice = {};
    this.revenueToday = 0; this.costToday = 0; this.profitYesterday = 0; this.profitHistory = [];
    this.producedToday = {}; this.producedTotal = {}; this.frac = {};
    this.residents = []; this.rent = HOUSE.rent;
    this.contractor = null; this.contracts = [];
    this.foundedAt = engine.time; this.completedAt = null; this.abandonedAt = null;
    this.unpaidDays = 0; this.unpaidToday = false; this.capHours = 0; this.idleMin = 0; this.idleHours = 0; this.toolWear = 0;
    this.reserve = 0; this.fundingGoal = 0; this.shareholders = new Map();
    this.soldHour = {}; this.lastSale = {}; this.activity = 0; this.workingNow = 0; this.avgCost = {};
    this.history = []; this.robbedTimes = 0;
    this.name = owner ? `${ek(owner.first, 'gen')} ${def.poss}` : `${this.faction === 'orc' ? 'Klan' : 'Kasaba'} ${def.poss}`;
  }
  get isBusiness() { return this.kind !== 'house'; }
  get owner() { return this.e.simById(this.ownerId); }
  toWorld(lx, lz) { const a = this.rot * Math.PI / 2, c = Math.cos(a), s = Math.sin(a); return { x: this.cx + lx * c + lz * s, z: this.cz - lx * s + lz * c }; }
  station(k) { const st = STATIONS[this.kind] || [[0, 0]]; const p = st[((k % st.length) + st.length) % st.length]; return this.toWorld(p[0], p[1]); }
  perimeter(k) {
    const r = this.size * CELL / 2 + 1.0, a = (k * 2.399) % (Math.PI * 2);
    const x = this.cx + Math.cos(a) * r, z = this.cz + Math.sin(a) * r;
    return this.e.world.passable(idx(toCell(x), toCell(z))) ? { x, z } : { x: this.door.x, z: this.door.z };
  }
  matFrac() { let f = 1; for (const g in this.required) f = Math.min(f, (this.delivered[g] || 0) / this.required[g]); return f; }
  remaining(g) { return Math.max(0, (this.required[g] || 0) - (this.delivered[g] || 0)); }
  avail(g) {
    if (this.state !== 'operational') return 0;
    const st = this.inv[g] || 0;
    if (this.def.trade) return st;
    const keep = this.def.buys.includes(g) ? (this.def.targets[g] || 0) : 0;
    return Math.max(0, st - keep);
  }
  want(g) {
    if (this.state === 'construction') return this.required[g] ? Math.max(0, this.remaining(g) - (this.incoming[g] || 0)) : 0;
    if (this.state !== 'operational' || !this.def.buys.includes(g)) return 0;
    const target = this.def.targets[g] || 0;
    return Math.max(0, target - (this.inv[g] || 0) - (this.incoming[g] || 0));
  }
  buyPriceOf(g) {
    if (this.state === 'construction') return r2(Math.max(GOODS[g].base, this.e.market.refPrice(g)) * 1.15 * this.priceBoost);
    return this.buyPrice[g] || GOODS[g].base;
  }
  sellPriceOf(g) { return this.sellPrice[g] || GOODS[g].base; }
  wageBill() { let w = 0; for (const j of this.jobs) if (j.simId != null) w += j.wage * 11; return w; }
  filled() { return this.jobs.filter(j => j.simId != null).length; }
  addShare(sim, amt) { this.shareholders.set(sim.id, r2((this.shareholders.get(sim.id) || 0) + amt)); }
  stockValue() { return InventorySystem.value(this.inv, this.e.market); }
  note(text) { this.history.push({ t: this.e.time, text }); if (this.history.length > 30) this.history.shift(); }
  // Sahibinin ahlakı (açgözlü/kötü sahipler fiyat şişirir ve ücret kısar)
  greed() { const o = this.owner; if (!o || !this.e.cfg.moral.enabled) return 0; return o.morality < -20 ? Math.min(1, (-o.morality - 20) / 60) : 0; }
}
