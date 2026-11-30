// =====================================================================
// İŞLETME YÖNETİCİSİ (fiyatlama, istihdam, kâr, temettü, iflas, fırsat)
// =====================================================================
import { BTYPES, GOODS, DAY, r2, clamp, dist2, fmtMoney, roleTr } from '../core/constants.js';

export class BusinessManager {
  constructor(engine) { this.e = engine; this.opp = {}; this.counts = {}; }
  hourly() {
    const e = this.e;
    for (const b of [...e.buildings]) {
      if (b.state === 'construction') this.siteHourly(b);
      else if (b.state === 'operational' && b.isBusiness) this.bizHourly(b);
      else if (b.state === 'abandoned' && e.time - b.abandonedAt > DAY * 1.5) e.construction.demolish(b);
    }
    this.computeOpportunities();
  }
  siteHourly(b) {
    const e = this.e;
    if (b.progress <= b.lastProgress + 1e-4) b.stalledHours++; else b.stalledHours = 0;
    b.lastProgress = b.progress;
    if (b.stalledHours > 4) b.priceBoost = Math.min(2.2, b.priceBoost * 1.03);
    for (const j of b.jobs) if (j.open && j.simId == null) { j.vacantH++; const nw = r2(Math.min(4, j.wage * 1.04)); if (j.vacantH > 6 && b.money > nw * 11 * 3) { j.wage = nw; j.vacantH = 3; } }
    if (b.stalledHours > 96 && b.money < 3 && b.isBusiness) e.construction.abandon(b, 'inşaat parasızlıktan durdu');
  }
  bizHourly(b) {
    const e = this.e, def = b.def, greed = b.greed();
    const o = b.owner, kind = o && o.morality > 50 ? 0.94 : 1; // erdemli sahipler adil fiyat uygular
    for (const g of def.sells) {
      const cap = def.cap[g] || 40, a = b.avail(g), sold = b.soldHour[g] || 0; let p = b.sellPrice[g] || GOODS[g].base;
      if (a >= cap * 0.8) p *= 0.965; else if (a < cap * 0.2 && sold > 0) p *= 1.04 + greed * 0.03; else if (a === 0) p *= 1.015; else if (sold === 0) p *= 0.99;
      let floor = GOODS[g].base * (0.35 + greed * 0.5) * kind; if (def.trade && b.avgCost[g]) floor = Math.max(floor, b.avgCost[g] * (1.05 + greed * 0.25));
      b.sellPrice[g] = r2(clamp(p, floor, GOODS[g].base * (4 + greed * 2) * kind)); b.soldHour[g] = 0;
    }
    for (const g of def.buys) {
      const t = def.targets[g] || 10, st = b.inv[g] || 0; let p = b.buyPrice[g] || GOODS[g].base;
      if (st < t * 0.5) p *= 1.03; else if (st >= t) p *= 0.97;
      p = clamp(p, GOODS[g].base * 0.3, GOODS[g].base * 3);
      if (def.trade && b.sellPrice[g]) p = Math.min(p, b.sellPrice[g] * 0.8);
      if (b.money < 15) p *= 0.98;
      b.buyPrice[g] = r2(p);
    }
    const filled = b.filled(), bill = b.wageBill();
    for (const j of b.jobs) if (j.open && j.simId == null) { j.vacantH++; const nw = r2(Math.min(j.wage * (1.04 - greed * 0.03), 4.5)); if (j.vacantH > 8 && b.money > nw * 11 * 4 + bill) { j.wage = nw; j.vacantH = 4; } }
    const main = def.sells[0];
    const ratio = main ? (b.inv[main] || 0) / (def.cap[main] || 50) : 0;
    const openJobs = b.jobs.filter(j => j.open), closed = b.jobs.filter(j => !j.open);
    const busy = def.contractor ? b.contracts.length > 0 : ratio < 0.5;
    if (closed.length && openJobs.every(j => j.simId != null) && busy && b.money > (bill + 30) * 2.5) {
      closed[0].open = true; closed[0].vacantH = 0;
      e.log.log('econ', `📈 ${b.name} üretimi artırdı ve bir ${roleTr(closed[0].role)} daha arıyor.`);
      b.note('Büyüme: yeni pozisyon açıldı');
    }
    if (main && ratio > 0.92) b.capHours++; else b.capHours = Math.max(0, b.capHours - 1);
    if (def.contractor) { if (!b.contracts.length) b.idleHours++; else b.idleHours = 0; }
    const surplusIdle = (main && b.capHours >= 12) || (def.contractor && b.idleHours >= 30);
    if ((surplusIdle && filled > 1) || (filled > 0 && b.money < bill * 0.35 && e.minuteOfDay === 19 * 60)) {
      const j = [...b.jobs].reverse().find(x => x.simId != null);
      if (j) {
        const s = e.simById(j.simId); j.open = false;
        if (s) e.jobs.release(s, surplusIdle ? `${b.name} üretimi azalttı (satılmayan stok)` : `işten çıkarıldı — ${b.name} ücret ödeyemiyor`, true);
        e.log.log('econ', `📉 ${b.name} ${surplusIdle ? 'arz fazlası nedeniyle üretimi azalttı' : 'tasarruf için personel azalttı'}.`);
        b.capHours = 0; b.idleHours = 0;
      }
    }
    const avgP = b.profitHistory.length ? b.profitHistory.slice(-3).reduce((a, c) => a + c, 0) / Math.min(3, b.profitHistory.length) : 0;
    b.fundingGoal = (b.money < bill * 1.2 && avgP > 0) ? r2(bill * 2) : (b.state === 'operational' ? 0 : b.fundingGoal);
  }
  daily() {
    const e = this.e;
    for (const b of [...e.buildings]) {
      if (!b.isBusiness) continue;
      b.profitYesterday = r2(b.revenueToday - b.costToday);
      if (b.state === 'operational') { b.profitHistory.push(b.profitYesterday); if (b.profitHistory.length > 30) b.profitHistory.shift(); }
      b.revenueToday = 0; b.costToday = 0; b.producedToday = {};
      if (b.state !== 'operational') continue;
      const reserve = b.wageBill() * 3 + 60;
      if (b.money > reserve + 25) {
        const payout = r2((b.money - reserve) * 0.25); let tot = 0; for (const v of b.shareholders.values()) tot += v;
        let paid = 0;
        const tax = r2(payout * 0.12); e.economy.transfer(b, e.economy.treasuryOf(b.faction), tax); e.economy.taxTotal += tax;
        for (const [id, v] of b.shareholders) { const s = e.simById(id); if (!s) continue; const amt = r2((payout - tax) * v / Math.max(1e-6, tot)); if (amt > 0 && e.economy.transfer(b, s, amt)) paid += amt; }
        if (paid > 0) { e.log.log('econ', `💵 ${b.name}, ${b.shareholders.size} hissedara ${fmtMoney(paid)} temettü dağıttı (hazineye ${fmtMoney(tax)} öşür).`); b.note(`Temettü ${fmtMoney(paid)}`); }
      }
      const age = e.time - (b.completedAt || b.foundedAt);
      const broke = b.money < 4 && b.stockValue() < 15 && b.profitYesterday <= 0 && age > DAY * 2;
      if ((b.unpaidDays >= 3 && b.money < 5 && b.stockValue() < 25) || (broke && b.filled() === 0) || (b.kind === 'mine' && b.reserve <= 0 && b.stockValue() < 5))
        e.construction.abandon(b, b.unpaidDays >= 3 ? 'ücretleri ödeyemedi' : b.kind === 'mine' && b.reserve <= 0 ? 'cevher damarı tükendi' : 'borç batağı');
    }
  }
  computeOpportunities() {
    this.oppBy = {}; this.countsBy = {};
    for (const f of ['human', 'orc']) { this.computeFor(f); this.oppBy[f] = this.opp; this.countsBy[f] = this.counts; }
    this.opp = this.oppBy.human; this.counts = this.countsBy.human;
  }
  computeFor(f) {
    const e = this.e, pop = e.sims.filter(s => s.faction === f).length, cnt = {}, op = {}, profit = {};
    for (const k in BTYPES) { cnt[k] = 0; op[k] = 0; profit[k] = []; }
    for (const b of e.buildings) if (b.faction === f && b.isBusiness && (b.state === 'construction' || b.state === 'operational')) { cnt[b.kind]++; if (b.state === 'operational') { op[b.kind]++; if (b.profitHistory.length) profit[b.kind].push(b.profitYesterday); } }
    const price = g => e.market.refPrice(g) / GOODS[g].base;
    const mine = e.buildings.filter(b => b.faction === f);
    let breadAvail = 0; for (const b of mine) breadAvail += b.avail('bread');
    const sites = mine.filter(b => b.state === 'construction').length;
    const lumberNeed = mine.reduce((a, b) => a + (b.state === 'construction' ? b.remaining('lumber') : 0), 0);
    const toolUsers = cnt.farm + cnt.mine + cnt.lumberMill;
    const s = {};
    const want = (desired, have) => desired <= 0 ? -1 : (desired - have) / desired;
    const bonus = (desired, have, b) => have >= desired + 1 ? -1 : have >= desired ? b * 0.4 : b;
    const dF = Math.ceil(pop / 38), dB = cnt.farm > 0 ? Math.max(1, Math.round(pop / 40)) : 0;
    s.farm = want(dF, cnt.farm) + bonus(dF, cnt.farm, (price('wheat') > 1.4 ? 0.3 : 0) + (price('bread') > 1.4 ? 0.2 : 0));
    s.bakery = want(dB, cnt.bakery) + bonus(dB, cnt.bakery, (breadAvail < pop * 0.3 && op.farm ? 0.4 : 0) + (price('bread') > 1.3 ? 0.3 : 0));
    const dL = 1 + Math.floor(pop / 70) + (lumberNeed > 30 ? 1 : 0);
    s.lumberMill = want(dL, cnt.lumberMill) + bonus(dL, cnt.lumberMill, price('lumber') > 1.4 ? 0.3 : 0);
    s.constructionWorkshop = want(sites >= 3 ? 1 + Math.floor(sites / 7) : 0, cnt.constructionWorkshop);
    s.market = want(op.bakery > 0 ? 1 + Math.floor(pop / 110) : 0, cnt.market);
    s.mine = e.construction.preferredCenter('mine', f) ? want((cnt.blacksmith > 0 || toolUsers >= 3) ? 1 + Math.floor(pop / 130) : 0, cnt.mine) : -1;
    const dS = (cnt.mine > 0 || toolUsers >= 4) ? 1 + Math.floor(pop / 140) : 0;
    s.blacksmith = want(dS, cnt.blacksmith) + bonus(dS, cnt.blacksmith, price('tools') > 1.4 ? 0.3 : 0);
    const dead = e.health.corpses.filter(c => c.side === f).length + (e.health.deathsBy[f] || 0);
    s.undertaker = want(dead > 0 ? 1 + Math.floor(pop / 90) + (dead > 8 ? 1 : 0) : 0, cnt.undertaker) + (dead > 2 && cnt.undertaker === 0 ? 0.6 : 0);
    s.warehouse = want((op.farm + op.lumberMill + op.mine + op.bakery + op.blacksmith) >= 7 ? 1 : 0, cnt.warehouse);
    for (const k in s) {
      if (profit[k].length) { const avg = profit[k].reduce((a, c) => a + c, 0) / profit[k].length; s[k] += avg > 15 ? 0.25 : avg < -10 ? -0.3 : 0; }
    }
    this.opp = s; this.counts = cnt;
  }
  bestOpportunity(sim) {
    let best = null, bs = 0.3;
    const opp = this.oppBy[sim.faction] || this.opp;
    for (const k in opp) {
      if (opp[k] <= 0.05) continue;
      const v = opp[k] + (sim.skills[BTYPES[k].skill] || 0) * 0.08 + this.e.rng.next() * 0.15;
      if (v > bs) { bs = v; best = { type: k, score: v }; }
    }
    return best;
  }
  investmentTarget(sim) {
    let best = null, bs = 0;
    for (const b of this.e.buildings) {
      if (!b.isBusiness || b.fundingGoal < 5 || b.ownerId === sim.id || b.faction !== sim.faction) continue;
      if (b.state !== 'construction' && b.state !== 'operational') continue;
      const aff = sim.affinity(b.ownerId);
      if (aff < -20) continue; // düşmanına yatırım yapmaz
      const sc = 1 + aff / 40 + (b.state === 'operational' ? 0.3 : 0) - Math.sqrt(dist2(sim.x, sim.z, b.door.x, b.door.z)) / 200;
      if (sc > bs) { bs = sc; best = b; }
    }
    return best;
  }
}

export class NeedsSystem {
  constructor(engine) { this.e = engine; }
  update(s) {
    const winter = this.e.season === 3, rain = this.e.weather.wet;
    const working = s.action === 'work' || s.action === 'ownerWork' || s.action === 'manageSite' || s.action === 'buildHouse';
    s.hunger -= 0.062 * (working ? 1.25 : 1) * (s.sleeping ? 0.55 : 1) * this.e.cfg.needs.hunger * (s.age < 12 ? 0.5 : s.age < 16 ? 0.75 : 1);
    if (s.hunger <= 0) { s.hunger = 0; s.starveMin++; } else if (s.starveMin > 0) s.starveMin = Math.max(0, s.starveMin - 0.5);
    const home = s.hidden && s.homeId != null ? this.e.buildingById.get(s.homeId) : null;
    const warm = home && (home.warm !== false || !winter);
    if (s.sleeping) s.energy += home ? (warm ? 0.24 : 0.18) : (winter ? 0.14 : 0.18) * (rain ? 0.85 : 1);
    else s.energy -= ((working ? 0.066 : 0.05) + (s.hunger <= 0 ? 0.02 : 0)) * this.e.cfg.needs.energy;
    if (s.sleeping) s.shelter += home ? (warm ? 0.25 : 0.06) : -0.06 * (winter ? 2.2 : 1) * (rain ? 1.5 : 1);
    else s.shelter -= 0.003;
    s.social -= s.action === 'socialize' ? 0 : 0.028;
    if (s.sick > 0) s.energy -= 0.03 * s.sick / 50;
    if (s.hp < 100) s.hp = Math.min(100, s.hp + (s.sleeping ? 0.08 : 0.03) * (s.hunger > 30 ? 1 : 0.3));
    s.hunger = Math.min(100, Math.max(0, s.hunger)); s.energy = Math.min(100, Math.max(0, s.energy)); s.shelter = Math.min(100, Math.max(0, s.shelter)); s.social = Math.min(100, Math.max(0, s.social));
  }
}
