// =====================================================================
// İNŞAAT SİSTEMİ (arsa seçimi, şantiyeler, sözleşmeler) ve KONUT
// =====================================================================
import { N, CELL, HALF, KIND_DEF, HOUSE, BTYPES, GOODS, InventorySystem, DAY, r2, clamp, idx, toCell, fmtMoney, ek, bek } from '../core/constants.js';
import { Building } from './building.js';

export class ConstructionSystem {
  constructor(engine) { this.e = engine; }
  preferredCenter(kind, f = 'human') {
    const W = this.e.world, tc = W.centerCells[f];
    if (kind === 'mine') {
      const mines = this.e.buildings.filter(b => b.kind === 'mine' && b.state !== 'demolished');
      const free = W.ironCenters.filter(c => W.sideOf((c.i + 0.5) * CELL - HALF, (c.j + 0.5) * CELL - HALF) === f && mines.every(m => Math.hypot(m.i - c.i, m.j - c.j) > 12));
      free.sort((a, b) => Math.hypot(a.i - tc.i, a.j - tc.j) - Math.hypot(b.i - tc.i, b.j - tc.j));
      return free.length ? { i: free[0].i, j: free[0].j, r: 12 } : null;
    }
    if (kind === 'lumberMill') {
      let best = null, bs = -1;
      for (let k = 0; k < 60; k++) {
        const a = this.e.rng.next() * Math.PI * 2, d = 14 + this.e.rng.next() * 18;
        const i = clamp(Math.round(tc.i + Math.cos(a) * d), 4, N - 5), j = clamp(Math.round(tc.j + Math.sin(a) * d), 4, N - 5);
        let trees = 0; for (let y = j - 8; y <= j + 8; y++) for (let x = i - 8; x <= i + 8; x++) { if (x < 0 || y < 0 || x >= N || y >= N) continue; const n = W.nodeAt[idx(x, y)]; if (n >= 0 && W.nodes[n].type === 'tree') trees++; }
        if (trees > bs) { bs = trees; best = { i, j, r: 10 }; }
      }
      return best;
    }
    if (kind === 'farm') return { i: tc.i + Math.round((this.e.rng.next() - 0.5) * 30), j: tc.j + Math.round((this.e.rng.next() - 0.5) * 34), r: 26 };
    return { i: tc.i, j: tc.j, r: 30 };
  }
  findPlot(kind, f = 'human') {
    const W = this.e.world, def = KIND_DEF(kind), s = def.size, pc = this.preferredCenter(kind, f);
    if (!pc) return null;
    const tc = W.centerCells[f]; let best = null, bs = Infinity, found = 0;
    for (let r = 0; r <= pc.r + 14 && found < 40; r++) {
      for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
        const i = pc.i + di - (s >> 1), j = pc.j + dj - (s >> 1);
        if (!W.isFree(i, j, s, 1, f)) continue;
        const ci = i + s / 2, cj = j + s / 2;
        const dTc = Math.hypot(ci - tc.i, cj - tc.j);
        let sc = Math.hypot(di, dj) * 1.0 + dTc * (kind === 'mine' || kind === 'lumberMill' ? 0.15 : 0.5) + this.e.rng.next() * 3;
        if (kind === 'house' && dTc < 8) sc += 10;
        if (sc < bs) { bs = sc; best = { i, j }; } found++;
      }
    }
    if (!best) return null;
    const cx = best.i + s / 2, cj = best.j + s / 2;
    const dx = tc.i - cx, dz = tc.j - cj;
    const order = [0, 1, 2, 3].sort((a, b) => {
      const da = Math.sin(a * Math.PI / 2) * dx + Math.cos(a * Math.PI / 2) * dz;
      const db = Math.sin(b * Math.PI / 2) * dx + Math.cos(b * Math.PI / 2) * dz; return db - da;
    });
    for (const rot of order) {
      const a = rot * Math.PI / 2, off = s * CELL / 2 + CELL * 0.6;
      const wx = (best.i + s / 2) * CELL - HALF + Math.sin(a) * off, wz = (best.j + s / 2) * CELL - HALF + Math.cos(a) * off;
      const c = idx(toCell(wx), toCell(wz));
      if (!W.water[c] && !W.steep[c] && W.occ[c] === -1) return { i: best.i, j: best.j, rot, door: { x: wx, z: wz }, kind, faction: f };
    }
    return null;
  }
  reservePlot(plot) { this.e.world.reserve(plot.i, plot.j, KIND_DEF(plot.kind).size, -2); }
  releasePlot(plot) { const W = this.e.world, s = KIND_DEF(plot.kind).size; for (let y = plot.j; y < plot.j + s; y++) for (let x = plot.i; x < plot.i + s; x++) if (W.occ[idx(x, y)] === -2) W.occ[idx(x, y)] = -1; }
  found(sim, plot) {
    const e = this.e, W = e.world, kind = plot.kind, def = KIND_DEF(kind);
    const fee = kind === 'house' ? HOUSE.landFee : r2(def.size * def.size * 2.2);
    if (sim.money < fee + 5) { this.releasePlot(plot); return null; }
    e.economy.transfer(sim, e.economy.treasuryOf(sim.faction), fee);
    const b = new Building(e, e.nextBuildingId++, kind, plot, sim);
    e.addBuilding(b);
    W.reserve(plot.i, plot.j, def.size, b.id);
    for (let y = plot.j; y < plot.j + def.size; y++) for (let x = plot.i; x < plot.i + def.size; x++) {
      const n = W.nodeAt[idx(x, y)]; if (n < 0) continue; const nd = W.nodes[n];
      if (nd.type === 'tree' && nd.amount > 0 && b.required.wood) { const take = Math.min(nd.amount, b.remaining('wood')); b.delivered.wood = (b.delivered.wood || 0) + take; e.economy.produced('wood', take); }
      W.removeNode(nd);
    }
    W.flatten(plot.i, plot.j, def.size);
    if (kind === 'house') {
      const dep = plot.rental ? r2(Math.min(sim.money * 0.5, 140)) : r2(clamp(sim.money - 25, 0, 45));
      e.economy.transfer(sim, b, dep); b.addShare(sim, dep);
      if (dep >= 40) b.jobs.push({ role: 'builder', wage: 2.4, simId: null, open: true, vacantH: 0 });
      if (plot.rental) { b.rental = true; b.name = `${ek(sim.first, 'gen')} Kiralık Evi`; sim.owned.push(b.id); b.jobs.push({ role: 'builder', wage: 2.4, simId: null, open: true, vacantH: 0 }); }
      else sim.houseProject = b.id;
      e.log.log('build', plot.rental ? `🏗️ ${sim.label}, kiralık ev inşaatına ${fmtMoney(dep)} yatırdı.` : `🏗️ ${sim.label} arsa satın aldı (${fmtMoney(fee)}) ve ev inşaatına başladı.`);
    } else {
      const inv = r2(Math.min(sim.money * 0.85, def.capital * 1.5));
      e.economy.transfer(sim, b, inv); b.addShare(sim, inv);
      if (inv < def.capital) b.fundingGoal = r2(def.capital - inv);
      b.jobs.push({ role: 'builder', wage: 2.6, simId: null, open: true, vacantH: 0 });
      sim.owned.push(b.id);
      if (sim.employerId != null) e.jobs.release(sim, 'kendi işini kurmak için ayrıldı', false);
      sim.profession = 'İşletme sahibi';
      e.log.log('build', `🏗️ ${sim.label} bir ${def.name.toLocaleLowerCase('tr')} şantiyesi kurdu, ${fmtMoney(inv)} yatırdı${b.fundingGoal > 0 ? ` (yatırımcılardan ${fmtMoney(b.fundingGoal)} arıyor)` : ''}.`);
      e.log.log('econ', `Yeni girişim: ${b.name} — ${fmtMoney(fee)} arsa harcı hazineye ödendi.`, { bld: b.id, alert: 'venture' });
    }
    b.note('Arsa alındı, inşaat başladı');
    e.business.computeOpportunities();
    return b;
  }
  complete(b) {
    const e = this.e; b.state = 'operational'; b.progress = 1; b.completedAt = e.time;
    for (const j of b.jobs) if (j.simId != null) { const s = e.simById(j.simId); if (s) e.jobs.release(s, `${b.name} inşaatı bitti`, false, true); }
    b.jobs = [];
    if (b.contractor != null) { const w = e.buildingById.get(b.contractor); if (w) w.contracts = w.contracts.filter(id => id !== b.id); b.contractor = null; }
    for (const g in b.delivered) { const extra = b.delivered[g] - (b.required[g] || 0); if (extra > 0) InventorySystem.add(b.inv, g, extra); }
    const owner = b.owner;
    if (b.kind === 'house') {
      b.residents = [];
      if (b.rental && owner) { owner.owned = owner.owned.filter(id => id !== b.id); }
      if (owner && (!b.rental || owner.homeId == null)) {
        if (owner.homeId != null) e.housing.leave(owner);
        b.residents.push(owner.id); owner.homeId = b.id; owner.houseProject = null;
      }
      if (owner && b.money > 0) e.economy.transfer(b, owner, b.money);
      e.log.log('build', `🏠 ${b.name} tamamlandı${owner ? ` — ${owner.label} taşındı` : ''}.`);
    } else {
      for (const r of b.def.roles) for (let k = 0; k < r.n; k++) b.jobs.push({ role: r.role, wage: r.wage, simId: null, open: false, vacantH: 0 });
      if (b.jobs.length) b.jobs[0].open = true;
      if (b.jobs.length > 1 && b.money > b.def.roles[0].wage * 11 * 4) b.jobs[1].open = true;
      for (const g of b.def.sells) b.sellPrice[g] = r2(Math.max(GOODS[g].base, e.market.refPrice(g)));
      for (const g of b.def.buys) b.buyPrice[g] = r2(GOODS[g].base * 0.9);
      if (b.def.trade) for (const g of b.def.sells) b.sellPrice[g] = r2(GOODS[g].base * 1.2);
      if (b.kind === 'mine') {
        let near = 0; for (const nd of e.world.nodes) if (nd.type === 'iron' && Math.hypot(nd.i - b.i, nd.j - b.j) < 12) near++;
        b.reserve = 220 + near * 18;
      }
      e.log.log('build', `✅ ${b.name} inşaatı bitti ve faaliyete geçti. İşçi alımı başladı.`, { bld: b.id, alert: 'opened' });
      e.log.log('econ', `${b.name} kapılarını açtı.`);
    }
    b.note('İnşaat tamamlandı');
  }
  abandon(b, reason) {
    const e = this.e; if (b.state === 'abandoned' || b.state === 'demolished') return;
    for (const j of b.jobs) if (j.simId != null) { const s = e.simById(j.simId); if (s) e.jobs.release(s, `${b.name} kapandı`, true); }
    b.jobs.forEach(j => j.open = false);
    for (const id of b.residents) { const s = e.simById(id); if (s) { s.homeId = null; } } b.residents = [];
    if (b.contractor != null) { const w = e.buildingById.get(b.contractor); if (w) w.contracts = w.contracts.filter(id => id !== b.id); }
    for (const id of b.contracts) { const site = e.buildingById.get(id); if (site) site.contractor = null; } b.contracts = [];
    let totalSh = 0; for (const v of b.shareholders.values()) totalSh += v;
    if (b.money > 0) {
      for (const [id, v] of b.shareholders) { const s = e.simById(id); const amt = r2(b.money * v / Math.max(1e-6, totalSh)); if (s && amt > 0) e.economy.transfer(b, s, Math.min(amt, b.money)); }
      if (b.money > 0) e.economy.transfer(b, e.economy.treasuryOf(b.faction), b.money);
    }
    const lost = InventorySystem.count(b.inv);
    b.inv = {};
    const owner = b.owner; if (owner) { owner.owned = owner.owned.filter(id => id !== b.id); if (owner.houseProject === b.id) owner.houseProject = null; if (!owner.owned.length && owner.employerId == null) owner.profession = 'İşsiz'; }
    b.state = 'abandoned'; b.abandonedAt = e.time;
    if (b.isBusiness) e.log.log('econ', `💥 ${b.name} iflas edip kapandı (${reason}).${lost ? ` ${lost} mal tasfiye edildi.` : ''}`, { bld: b.id, alert: 'bankrupt' });
    else e.log.log('build', `${b.name} terk edildi (${reason}).`);
    b.note('Kapandı: ' + reason);
  }
  demolish(b) {
    const e = this.e, W = e.world;
    for (let y = b.j; y < b.j + b.size; y++) for (let x = b.i; x < b.i + b.size; x++) { const c = idx(x, y); if (W.occ[c] === b.id) W.occ[c] = -1; W.blocked[c] = 0; }
    W.navVersion++; b.state = 'demolished'; e.removeBuilding(b);
    e.log.log('build', `🧹 ${bek(b.name, 'gen')} yıkıntıları temizlendi, arazi boşaldı.`);
  }
  hourlyContracts() {
    const e = this.e;
    const allShops = e.buildings.filter(b => b.kind === 'constructionWorkshop' && b.state === 'operational' && (b.filled() > 0));
    if (!allShops.length) return;
    for (const site of e.buildings) {
      if (site.state !== 'construction' || site.contractor != null) continue;
      const shops = allShops.filter(w => w.faction === site.faction); if (!shops.length) continue;
      const laborLeft = site.def.labor - site.laborDone; if (laborLeft < 60) continue;
      const fee = r2(laborLeft / 60 * 3.0);
      const matCost = Object.keys(site.required).reduce((a, g) => a + site.remaining(g) * e.market.refPrice(g), 0);
      if (site.money < fee + matCost * 0.6) continue;
      shops.sort((a, b) => a.contracts.length / a.filled() - b.contracts.length / b.filled());
      const w = shops[0]; if (w.contracts.length >= w.filled() + 1) continue;
      e.economy.transfer(site, w, fee); site.costToday += fee; w.revenueToday += fee;
      site.contractor = w.id; w.contracts.push(site.id);
      site.jobs.forEach(j => { if (j.simId == null) j.open = false; });
      e.log.log('econ', `📜 ${site.name}, ${fmtMoney(fee)} değerinde bir inşaat sözleşmesiyle ${bek(w.name, 'acc')} tuttu.`);
      site.note(`Yüklenici: ${w.name} (${fmtMoney(fee)})`); w.note(`Sözleşme kazanıldı: ${site.name}`);
    }
  }
}

export class HousingSystem {
  constructor(engine) { this.e = engine; }
  vacancy(maxRent, f = 'human') {
    return this.e.buildings.filter(b => b.kind === 'house' && b.faction === f && b.state === 'operational' && b.residents.length < HOUSE.capacity && b.rent <= maxRent);
  }
  join(sim, b) { if (b.residents.length >= HOUSE.capacity) return false; if (sim.homeId != null) this.leave(sim); b.residents.push(sim.id); sim.homeId = b.id; return true; }
  leave(sim) { const b = this.e.buildingById.get(sim.homeId); if (b) b.residents = b.residents.filter(id => id !== sim.id); sim.homeId = null; }
  dailyFuel() {
    const e = this.e, need = e.season === 3 ? 2 : 1;
    for (const b of e.buildings) {
      if (b.kind !== 'house' || b.state !== 'operational' || !b.residents.length) continue;
      if ((b.inv.wood || 0) >= need) { InventorySystem.take(b.inv, 'wood', need); e.economy.consumed('wood', need); b.warm = true; }
      else { b.warm = false; if (e.season === 3) e.log.log('life', `🥶 ${b.name} odunsuz kaldı — sakinlerini soğuk bir gece bekliyor.`); }
    }
  }
  collectRent() {
    const e = this.e;
    for (const b of e.buildings) {
      if (b.kind !== 'house' || b.state !== 'operational') continue;
      for (const id of [...b.residents]) {
        if (id === b.ownerId) continue;
        const s = e.simById(id); if (!s) continue;
        const landlord = b.owner || e.economy.treasuryOf(b.faction);
        if (s.money >= b.rent) { e.economy.transfer(s, landlord, b.rent); }
        else {
          // merhametli ev sahipleri borcu affedebilir
          const lo = b.owner;
          if (lo && e.cfg.moral.enabled && lo.morality > 45 && e.rng.chance(0.7)) { lo.moralEvent(1, `${s.first} kirayı ödeyemedi, borcunu affetti.`); s.befriend(lo.id, 6); e.log.log('good', `💗 ${lo.label}, kirasını ödeyemeyen ${ek(s.label, 'gen')} borcunu affetti.`); e.morality.count('good'); continue; }
          this.leave(s); e.log.log('life', `${s.label}, ödenmeyen kira yüzünden ${bek(b.name, 'abl')} çıkarıldı.`); s.think('Tahliye edildi — kirayı ödeyemedi.'); s.moralEvent(-2, 'Evinden atıldı.');
        }
      }
    }
  }
}
