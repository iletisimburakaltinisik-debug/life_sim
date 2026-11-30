// =====================================================================
// İŞ SİSTEMİ (açık pozisyonlar, işe alım, ücretler, iş görevi üretimi)
// =====================================================================
import { GOODS, RECIPES, GOOD_NODE, InventorySystem, r2, fmtMoney, gname, roleTr, cap1, ek, bek } from '../core/constants.js';

export function reserveNode(s, nd) { nd.reservedBy = s.id; s.nodeResv = nd.id; }
const outList = o => Object.entries(o).map(([g, q]) => q + ' ' + gname(g)).join(' + ');

export class JobSystem {
  constructor(engine) { this.e = engine; }
  vacancies(affordableOnly, f) {
    const out = [];
    for (const b of this.e.buildings) {
      if (b.state !== 'operational' && b.state !== 'construction') continue;
      if (f && b.faction !== f) continue;
      b.jobs.forEach((j, k) => { if (j.open && j.simId == null && (!affordableOnly || b.money >= j.wage * 11 * 1.5)) out.push({ b, k, job: j }); });
    }
    return out;
  }
  tryHire(sim, b, k) {
    const e = this.e, j = b.jobs[k];
    if (!j || !j.open || j.simId != null) return 'pozisyon zaten dolmuştu';
    if (b.state !== 'operational' && b.state !== 'construction') return 'işletme kapandı';
    if (b.faction !== sim.faction) return 'yabancı ırktan işçi alınmıyor';
    if (b.money < j.wage * 11 * 1.5) return `${b.name} ücret ödeyecek paraya sahip değil`;
    // kötü şöhretli Sim'leri dürüst işverenler işe almaz
    const owner = b.owner;
    if (owner && owner.morality > 30 && sim.reputation < 25 && e.rng.chance(0.7)) return 'işveren kötü şöhreti yüzünden reddetti';
    if (sim.employerId != null) this.release(sim, 'iş değiştirdi', false);
    j.simId = sim.id; j.vacantH = 0; sim.employerId = b.id; sim.jobRole = j.role; sim.jobIdx = k; sim.accruedMin = 0; sim.unpaid = 0;
    sim.profession = cap1(roleTr(j.role));
    e.log.log('work', `👷 ${sim.label}, ${bek(b.name, 'loc')} ${roleTr(j.role)} olarak çalışmaya başladı (${fmtMoney(j.wage)}/sa).`);
    b.note(`${sim.label} ${roleTr(j.role)} olarak işe alındı`);
    return null;
  }
  payAccrued(sim, b) {
    const e = this.e, j = b.jobs[sim.jobIdx]; if (!j) return;
    let owed = r2(sim.accruedMin / 60 * j.wage); sim.accruedMin = 0;
    if (owed <= 0) return;
    // ücret hırsızlığı: zalim işverenler bazen eksik öder
    const greed = b.greed();
    if (greed > 0.5 && e.rng.chance(0.12 * greed)) {
      const cut = r2(owed * 0.3); owed = r2(owed - cut);
      sim.befriend(b.ownerId, -8); sim.moralEvent(-1.5, `${b.name} ücretimden ${fmtMoney(cut)} kesti.`);
      e.morality.count('crime'); e.log.log('crime', `💸 ${b.name}, ${ek(sim.label, 'gen')} ücretinden ${fmtMoney(cut)} kesti (ücret hırsızlığı).`);
    }
    if (b.money >= owed) { e.economy.transfer(b, sim, owed); b.costToday += owed; e.economy.wagesToday += owed; sim.unpaid = 0; sim.earnedToday += owed; }
    else { const p = b.money; if (p > 0) { e.economy.transfer(b, sim, p); b.costToday += p; e.economy.wagesToday += p; sim.earnedToday += p; } sim.unpaid++; b.unpaidToday = true; }
  }
  release(sim, reason, fired, quiet) {
    const e = this.e, b = e.buildingById.get(sim.employerId);
    if (b) { this.payAccrued(sim, b); const j = b.jobs[sim.jobIdx]; if (j && j.simId === sim.id) { j.simId = null; j.vacantH = 0; } b.note(`${sim.label} ayrıldı (${reason})`); }
    sim.employerId = null; sim.jobRole = null; sim.jobIdx = -1; sim.accruedMin = 0;
    sim.profession = sim.owned.length ? 'İşletme sahibi' : 'İşsiz';
    if (!quiet) { e.log.log('work', `${sim.label} işsiz kaldı (${reason}).`); if (fired) sim.moralEvent(-1, 'İşten çıkarıldı.'); }
    else e.log.log('work', `${sim.label} işini tamamladı: ${reason}.`);
    sim.think(`İş bitti: ${reason}.`);
    if (sim.action === 'work') e.ai.abort(sim);
  }
  payWages() {
    const e = this.e; let total = 0, n = 0;
    for (const b of e.buildings) {
      b.unpaidToday = false;
      for (const j of b.jobs) {
        if (j.simId == null) continue; const s = e.simById(j.simId); if (!s) { j.simId = null; continue; }
        const before = s.money; this.payAccrued(s, b); total += s.money - before; n++;
        if (s.unpaid >= 2) this.release(s, `istifa — ${b.name} ücret ödeyemedi`, false);
      }
      if (b.unpaidToday) { b.unpaidDays++; e.log.log('econ', `${b.name} ücretlerin tamamını ödeyemedi (kasa ${fmtMoney(b.money)}).`); }
      else if (b.filled() > 0) b.unpaidDays = 0;
    }
    if (n) e.log.log('econ', `💰 Akşam bordrosu: ${n} işçiye ${fmtMoney(total)} ücret ödendi.`);
  }
  // ---------- iş görevi üretimi ----------
  goto(b, k) { const st = b.station(k); return { t: 'move', x: b.door.x, z: b.door.z, fx: st.x, fz: st.z }; }
  idlePlan(sim, b, reason, anim = 'idle', dur = 30) {
    b.idleMin += dur;
    return { plan: [this.goto(b, sim.id), { t: 'idle', dur, anim, face: { x: b.cx, z: b.cz } }], obj: `${bek(b.name, 'loc')} bekliyor`, reason };
  }
  producePlan(sim, b, r) {
    const R = RECIPES[r];
    if (!InventorySystem.has(b.inv, R.in)) return null;
    if ((sim.skills[R.skill] || 0) < R.minSkill) return null;
    for (const g in R.out) if ((b.inv[g] || 0) >= (b.def.cap[g] || 999)) return null;
    if (R.reserve && b.reserve <= 0) return null;
    const k = b.kind === 'farm' ? this.e.rng.int(0, 7) : (sim.jobIdx >= 0 ? sim.jobIdx : sim.id);
    return { plan: [this.goto(b, k), { t: 'produce', b: b.id, r }], obj: `${R.name} — ${b.name}`,
      reason: `Üretim: ${outList(R.out)}${Object.keys(R.in).length ? ' ← ' + outList(R.in) : ''}.` };
  }
  chopPlan(sim, b) {
    const W = this.e.world;
    const nd = W.findNearestNode('tree', b.cx, b.cz, n => n.amount >= 2, 5); if (!nd) return null;
    reserveNode(sim, nd);
    return { plan: [{ t: 'move', x: nd.x + 0.9, z: nd.z + 0.4 }, { t: 'gather', node: nd.id, qty: 4, forB: b.id }, { t: 'move', x: b.door.x, z: b.door.z }, { t: 'deposit', b: b.id }],
      obj: `${b.name} için ağaç kesiyor`, reason: `${b.name} oduna ihtiyaç duyuyor (stok ${b.inv.wood || 0}).` };
  }
  procurePlan(sim, b, goods, resale) {
    const e = this.e;
    const list = goods.map(g => ({ g, w: b.want(g), r: (b.inv[g] || 0) / Math.max(1, b.def.targets[g] || 1) })).filter(o => o.w >= 1).sort((a, c) => a.r - c.r);
    for (const o of list) {
      const maxP = resale ? b.sellPriceOf(o.g) * 0.85 : b.buyPriceOf(o.g) * 1.35;
      const s = e.market.findSeller(o.g, b.cx, b.cz, maxP, resale ? 3 : 1, b, b.faction); if (!s) continue;
      if (s.b.def.trade && b.def.trade) continue;
      const qty = Math.min(o.w, 8, s.avail, Math.floor(b.money / s.price)); if (qty < 1) continue;
      sim.reserveIncoming(b, o.g, qty);
      return { plan: [{ t: 'move', x: s.b.door.x, z: s.b.door.z }, { t: 'buy', b: s.b.id, good: o.g, qty, payer: b.id }, { t: 'move', x: b.door.x, z: b.door.z }, { t: 'deposit', b: b.id }],
        obj: `${b.name} için ${qty} ${gname(o.g)} alıyor`, reason: `${b.name} stoğunda ${gname(o.g)} az (${b.inv[o.g] || 0}/${b.def.targets[o.g]}); ${s.b.name} ${fmtMoney(s.price)} fiyatla satıyor.` };
    }
    return null;
  }
  builderPlan(sim, site) {
    const e = this.e;
    if (site.matFrac() > site.progress + 0.004 || (site.matFrac() >= 1 && site.progress < 1)) {
      const p = site.perimeter(sim.id);
      return { plan: [{ t: 'move', x: p.x, z: p.z }, { t: 'build', b: site.id, dur: 45 }], obj: `${bek(site.name, 'acc')} inşa ediyor`, reason: `Şantiyedeki malzemeler inşaatın ilerlemesine izin veriyor (%${Math.round(site.progress * 100)} tamamlandı).` };
    }
    let need = null, nr = 2;
    for (const g in site.required) { const r = ((site.delivered[g] || 0) + (site.incoming[g] || 0)) / site.required[g]; if (r < nr && site.want(g) > 0) { nr = r; need = g; } }
    if (!need) return { plan: [{ t: 'move', x: site.door.x, z: site.door.z }, { t: 'idle', dur: 20, anim: 'idle', face: { x: site.cx, z: site.cz } }], obj: `${bek(site.name, 'loc')} bekliyor`, reason: 'Malzemeler şantiyeye taşınıyor.' };
    const want = Math.min(site.want(need), 8);
    const s = e.market.findSeller(need, site.cx, site.cz, GOODS[need].base * 3, 1, site, site.faction);
    if (s && site.money >= s.price) {
      const qty = Math.min(want, s.avail, Math.floor(site.money / s.price));
      if (qty >= 1) {
        sim.reserveIncoming(site, need, qty);
        const p = site.perimeter(sim.id);
        return { plan: [{ t: 'move', x: s.b.door.x, z: s.b.door.z }, { t: 'buy', b: s.b.id, good: need, qty, payer: site.id }, { t: 'move', x: p.x, z: p.z }, { t: 'deposit', b: site.id }],
          obj: `${bek(site.name, 'dat')} ${gname(need)} taşıyor`, reason: `Şantiyenin ${site.remaining(need)} ${gname(need)} daha ihtiyacı var; ${bek(s.b.name, 'abl')} ${fmtMoney(s.price)} fiyatla alınıyor.` };
      }
    }
    if (GOOD_NODE[need]) {
      const nd = e.world.findNearestNode(GOOD_NODE[need], site.cx, site.cz, null, 6);
      if (nd) {
        sim.reserveIncoming(site, need, Math.min(want, 4)); reserveNode(sim, nd);
        const p = site.perimeter(sim.id);
        return { plan: [{ t: 'move', x: nd.x + 0.9, z: nd.z + 0.4 }, { t: 'gather', node: nd.id, qty: Math.min(want, 4), forB: site.id }, { t: 'move', x: p.x, z: p.z }, { t: 'deposit', b: site.id }],
          obj: `${site.name} için ${gname(need)} topluyor`, reason: `Uygun fiyatlı ${gname(need)} satıcısı yok — şantiye için elle toplanıyor.` };
      }
    }
    return { plan: [{ t: 'move', x: site.door.x, z: site.door.z }, { t: 'idle', dur: 30, anim: 'idle', face: { x: site.cx, z: site.cz } }], obj: `${cap1(gname(need))} bekliyor`, reason: `${site.name} durdu: ${gname(need)} satan kimse yok (ya da şantiye karşılayamıyor).` };
  }
  workPlan(sim, b) {
    if (b.state === 'construction') return this.builderPlan(sim, b);
    if (b.state !== 'operational') return null;
    const role = sim.jobRole || null, inv = b.inv, cap = b.def.cap;
    const P = (...xs) => { for (const x of xs) { const r = typeof x === 'function' ? x() : x; if (r) return r; } return null; };
    switch (b.kind) {
      case 'farm': return P(() => this.producePlan(sim, b, 'grow'), () => this.procurePlan(sim, b, ['tools']), () => this.idlePlan(sim, b, `Ambar dolu (${inv.wheat || 0} buğday) — alıcı bekleniyor.`));
      case 'lumberMill': {
        const saw = () => this.producePlan(sim, b, 'saw');
        const chop = () => (inv.wood || 0) < cap.wood ? this.chopPlan(sim, b) : null;
        if (role === 'sawyer' || (!role && (inv.wood || 0) >= 9)) return P(saw, chop, () => this.idlePlan(sim, b, 'Stoklar dolu.'));
        return P(chop, saw, () => this.idlePlan(sim, b, 'Stoklar dolu ya da yakında ağaç yok.'));
      }
      case 'mine': return P(() => this.producePlan(sim, b, 'mineOre'), () => this.procurePlan(sim, b, ['tools']),
        () => this.idlePlan(sim, b, b.reserve <= 0 ? 'Cevher damarı tükendi.' : 'Cevher stoğu dolu — alıcı bekleniyor.'));
      case 'blacksmith': return P(() => (inv.tools || 0) < (inv.ironIngot || 0) * 3 + 4 ? this.producePlan(sim, b, 'forge') : null, () => this.producePlan(sim, b, 'smelt'), () => this.producePlan(sim, b, 'forge'),
        () => this.procurePlan(sim, b, ['ironOre', 'wood']), () => this.idlePlan(sim, b, 'Çalışmak için demir cevheri ya da yakıt yok.', 'idle'));
      case 'bakery': return P(() => (inv.flour || 0) >= 2 ? this.producePlan(sim, b, 'bake') : null, () => this.producePlan(sim, b, 'mill'), () => this.producePlan(sim, b, 'bake'),
        () => this.procurePlan(sim, b, ['wheat', 'wood']), () => this.idlePlan(sim, b, 'Pişirecek buğday ya da odun yok.'));
      case 'market': return P(() => this.procurePlan(sim, b, ['bread', 'tools'], true), () => this.idlePlan(sim, b, 'Pazar tezgâhında müşterilere hizmet ediyor.', 'sell', 40));
      case 'warehouse': return P(() => this.procurePlan(sim, b, ['wheat', 'lumber', 'stone', 'ironOre', 'wood'], true), () => this.idlePlan(sim, b, 'Stokları düzenliyor ve toptan alıcılara hizmet ediyor.', 'carry', 40));
      case 'undertaker': return this.e.health.undertakerPlan(sim, b);
      case 'constructionWorkshop': {
        const sites = b.contracts.map(id => this.e.buildingById.get(id)).filter(s => s && s.state === 'construction');
        if (sites.length) { const site = sites[(sim.id) % sites.length]; return this.builderPlan(sim, site); }
        return this.idlePlan(sim, b, 'Aktif inşaat sözleşmesi yok.');
      }
    }
    return null;
  }
}
