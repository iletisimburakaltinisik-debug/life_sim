// =====================================================================
// PAZAR SİSTEMİ (karşı taraf arama, ticaret, fiyatlar)
// =====================================================================
import { GOODS, GOOD_KEYS, FOODS, InventorySystem, r2, lerp, dist2, fmtMoney, gname } from '../core/constants.js';

export class MarketSystem {
  constructor(engine) {
    this.e = engine; this.lastPrice = {}; this.hour = {};
    for (const g of GOOD_KEYS) { this.lastPrice[g] = GOODS[g].base; this.hour[g] = { vol: 0, sum: 0 }; }
  }
  refPrice(g) { return this.lastPrice[g]; }
  execute({ payer, seller, good, qty, price, dest, actor }) {
    const e = this.e; price = r2(price); qty = Math.floor(qty);
    if (qty < 1) return 0;
    const total = r2(qty * price);
    if (payer.money + 1e-9 < total) return 0;
    if ((seller.inv[good] || 0) < qty) return 0;
    e.economy.transfer(payer, seller, total);
    InventorySystem.take(seller.inv, good, qty); InventorySystem.add(dest, good, qty);
    let tax = 0;
    if (seller.isBuilding) {
      tax = r2(total * e.economy.taxRate); e.economy.transfer(seller, e.economy.treasuryOf(seller.faction), tax); e.economy.taxTotal += tax;
      seller.revenueToday += total - tax; seller.soldHour[good] = (seller.soldHour[good] || 0) + qty; seller.lastSale[good] = e.time;
    }
    if (payer.isBuilding) {
      payer.costToday += total;
      const prev = payer.avgCost[good] || price; payer.avgCost[good] = lerp(prev, price, 0.4);
    }
    const h = this.hour[good]; h.vol += qty; h.sum += total;
    this.lastPrice[good] = r2(lerp(this.lastPrice[good], price, 0.3));
    e.economy.txToday++; e.economy.volumeToday += total;
    const who = x => x.isBuilding ? x.name : x.label;
    const buyerName = payer.isBuilding ? (actor && actor !== payer ? `${payer.name} (${actor.label} aracılığıyla)` : payer.name) : payer.label;
    const important = (payer.isSim && FOODS.includes(good)) || payer.isBuilding;
    if (payer.faction && seller.faction && payer.faction !== seller.faction) e.diplo.onTrade(total, payer, seller);
    e.log.trade(`🛒 ${buyerName} ← ${who(seller)}: ${qty} ${gname(good)}, ${fmtMoney(total)}.`, important && e.rng.chance(0.5));
    return qty;
  }
  // farklı ırklar yalnızca barış zamanında ticaret yapar
  ok(b, f) { return !f || b.faction === f || this.e.diplo.canTrade(); }
  findSeller(good, x, z, maxPrice, minQty, exclude, f) {
    let best = null, bs = Infinity;
    for (const b of this.e.buildings) {
      if (b === exclude || b.state !== 'operational' || !b.def.sells.includes(good) || !this.ok(b, f)) continue;
      const a = b.avail(good); if (a < minQty) continue;
      const p = b.sellPriceOf(good); if (p > maxPrice) continue;
      const d = Math.sqrt(dist2(x, z, b.door.x, b.door.z));
      const sc = p * (1 + d / 350); if (sc < bs) { bs = sc; best = { b, price: p, avail: a }; }
    }
    return best;
  }
  findFoodSeller(sim) {
    let best = null, bs = Infinity;
    for (const g of FOODS) {
      for (const b of this.e.buildings) {
        if (b.state !== 'operational' || !b.def.sells.includes(g) || !this.ok(b, sim.faction)) continue;
        if (b.faction !== sim.faction && b.avail(g) < 12) continue; // kendi halkı için yiyecek ayrılır
        const a = b.avail(g); if (a < 1) continue;
        const p = b.sellPriceOf(g); if (p > sim.money) continue;
        const d = Math.sqrt(dist2(sim.x, sim.z, b.door.x, b.door.z));
        // ahlaklı Sim'ler zalim sahiplerden alışverişten kaçınır
        const shun = sim.morality > 40 && b.greed() > 0.4 ? 1.25 : 1;
        const sc = (p / GOODS[g].food) * (1 + d / 260) * shun * (b.faction !== sim.faction ? 1.3 : 1); if (sc < bs) { bs = sc; best = { b, good: g, price: p, avail: a }; }
      }
    }
    return best;
  }
  findBuyer(good, x, z, minWant = 1, f) {
    let best = null, bs = -Infinity;
    for (const b of this.e.buildings) {
      if (!this.ok(b, f)) continue;
      const w = b.want(good); if (w < minWant) continue;
      const p = b.buyPriceOf(good); if (b.money < p) continue;
      const d = Math.sqrt(dist2(x, z, b.door.x, b.door.z));
      const sc = p * (1 - Math.min(0.8, d / 500)); if (sc > bs) { bs = sc; best = { b, price: p, want: w }; }
    }
    return best;
  }
  hourly() {
    const out = {};
    for (const g of GOOD_KEYS) {
      const h = this.hour[g];
      if (h.vol > 0) out[g] = r2(h.sum / h.vol);
      else {
        let s = 0, c = 0; for (const b of this.e.buildings) if (b.state === 'operational' && b.def.sells.includes(g) && b.sellPrice[g]) { s += b.sellPrice[g]; c++; }
        out[g] = c ? r2(s / c) : this.lastPrice[g];
      }
      h.vol = 0; h.sum = 0;
    }
    return out;
  }
}
