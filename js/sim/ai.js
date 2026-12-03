// =====================================================================
// AJAN YAPAY ZEKÂSI (fayda tabanlı kararlar + eylem yürütme)
// =====================================================================
import { GOODS, FOODS, BTYPES, RECIPES, GATHER, GOOD_NODE, HOUSE, DAY, WORK_START, WORK_END, WALK_SPEED, RUN_SPEED, SEASON_FARM,
  InventorySystem, r2, dist2, idx, toCell, fmtMoney, fmtTime, gname, roleTr, SKILL_TR, ek, bek } from '../core/constants.js';
import { reserveNode } from './jobs.js';

export const RUN = 0, DONE = 1, FAIL = 2;
const lc = s => s.toLocaleLowerCase('tr');

export class AgentAI {
  constructor(engine) { this.e = engine; }
  // ---------------- karar verme ----------------
  decide(s) {
    const e = this.e, t = e.minuteOfDay, tr = s.tr, W = e.world;
    if (s.isChild) return e.family.decideChild(s);
    if (s.jailed) { s.plan = [{ t: 'jailed' }]; s.action = 'jailed'; s.objective = 'Prangada cezasını çekiyor'; return; }
    const night = t >= 22 * 60 || t < 5 * 60 + 30;
    const workHours = t >= WORK_START && t < WORK_END;
    const employed = s.employerId != null;
    const owned = s.owned.map(id => e.buildingById.get(id)).filter(b => b && (b.state === 'construction' || b.state === 'operational'));
    const site = owned.find(b => b.state === 'construction');
    const opBiz = owned.find(b => b.state === 'operational');
    const houseSite = s.houseProject != null ? e.buildingById.get(s.houseProject) : null;
    const home = s.homeId != null ? e.buildingById.get(s.homeId) : null;
    const C = []; s.aspiration = ''; s.aspiration2 = '';
    const add = (score, key, why) => C.push({ score: score + e.rng.next() * 0.5, key, why });
    if (night) add(8 + tr.lazy, 'sleep', `Gece oldu (${fmtTime(t)}); uyku vakti.`);
    else if (s.energy < 12) add(9, 'sleep', `Bitkin (enerji ${Math.round(s.energy)}).`);
    else if (s.energy < 28) add(3.5 + tr.lazy * 2, 'rest', `Yorgun (enerji ${Math.round(s.energy)}); dinleniyor.`);
    const food = s.foodCount(), kids = e.family.minorsOf(s).length;
    if (food > 0 && s.hunger < 62) add(4 + 8 * (1 - s.hunger / 62), 'eat', `Aç (${Math.round(s.hunger)}) ve yanında yiyecek var.`);
    if ((food < 1 + kids && s.hunger < 85 && s.money > 6 + kids * 4 || food < 1 && s.hunger < 72 || (e.season >= 2 && food < 3 && s.money > 25 && s.hunger < 85)) && s.money >= 1 && !night) add(3 + 7 * (1 - s.hunger / 72) - tr.save * 0.8, 'buyFood', `Aç (${Math.round(s.hunger)}), yiyeceğe harcayacak ${fmtMoney(s.money)} var.`);
    const foodShops = s.money >= 12 && e.buildings.some(b => b.state === 'operational' && (b.avail('bread') > 0 || (b.def.trade && b.avail('berries') > 0)));
    if (food < 2 && s.hunger < 75 && !night) add((!foodShops ? 2.4 + 6 * (1 - s.hunger / 75) + (s.money < 12 ? 2 : 0) : tr.save > 0.6 ? 1.2 + 3.5 * (1 - s.hunger / 75) : 0.2 + 2 * (1 - s.hunger / 75)) + tr.save * 0.6, 'forage', s.money < 8 ? `Aç ve neredeyse beş parasız — yabani böğürtlen topluyor.` : `Para biriktirmek için böğürtlen topluyor.`);
    if (workHours && !night) {
      if (employed && s.age < 68) add(6 + tr.work * 2 - tr.lazy * 1.5 - (s.isElder ? 1 : 0), 'work', `${e.buildingById.get(s.employerId)?.name} için mesai saati.`);
      if (site && !employed) add(6.5, 'manageSite', `Kendi ${lc(site.def.name)} inşaatını yönetiyor.`);
      else if (opBiz && !employed) add(5.2 + tr.work * 1.5, 'ownerWork', `Kendi işletmesi ${bek(opBiz.name, 'loc')} çalışıyor.`);
    }
    if (houseSite && houseSite.state === 'construction' && !night && t >= 6 * 60 && t < 21 * 60) add((employed && workHours) ? 1 : 4 + (100 - s.shelter) / 40 + tr.save, 'buildHouse', `Kendi evini inşa ediyor (%${Math.round(houseSite.progress * 100)}).`);
    const vac = (!employed && !opBiz && !site && t >= 6 * 60 && t < 17 * 60) ? e.jobs.vacancies(true, s.faction) : null;
    if (vac) {
      if (vac.length) add(4.6 + (s.money < 40 ? 2.5 : 0.8) + (1 - tr.risk) * 1.2 - tr.lazy, 'findJob', s.money < 40 ? `Birikimi (${fmtMoney(s.money)}) istediği seviyenin altında olduğu için iş arıyor.` : 'Düzenli bir iş arıyor.');
      else s.aspiration2 = 'Uygun açık pozisyon olmadığı için işsiz.';
    }
    if (!night && t >= 6 * 60 && t < 20 * 60 && (!employed || !workHours)) add(1.2 + (employed ? -1.2 : 1.2) + tr.ambition * 0.5 - tr.lazy + (s.money < 30 ? 1.2 : 0), 'gather', 'Talep olan yerlere satmak için ham madde topluyor.');
    for (const g in s.inv) if (!FOODS.includes(g) && s.inv[g] >= 1 && !(g === 'wood' && home && (home.inv.wood || 0) < 3)) { add(3.2 + Math.min(4, s.inv[g] * e.market.refPrice(g) / 8), 'sell', `Satmak için ${s.inv[g]} ${gname(g)} taşıyor.`); break; }
    if ((s.inv.berries || 0) > 5) add(3, 'sell', `Satacak fazla böğürtleni var (${s.inv.berries}).`);
    if (!night && t >= 7 * 60 && t < 17 * 60 && tr.found > 0.3 && owned.length < 1 + Math.min(3, Math.floor(s.money / 350)) + (tr.ambition > 0.7 ? 1 : 0) && !(e.time < (s.cooldown.found || 0))) {
      const best = e.business.bestOpportunity(s);
      if (best) {
        const need = BTYPES[best.type].capital;
        if (s.money >= need * 0.55 + 20) add(2 + tr.found * 4 + best.score * 2, 'found', `${lc(BTYPES[best.type].name)} için talep görüyor (fırsat ${best.score.toFixed(2)}), sermayesi ${fmtMoney(s.money)}.`), s._found = best.type;
        else s.aspiration = `Bir ${lc(BTYPES[best.type].name)} kurmak istiyor ama sermayesi yetersiz (${fmtMoney(s.money)} / ~${fmtMoney(need * 0.55 + 20)}).`;
      }
    }
    if (!night && s.money > 80 + tr.save * 60 && tr.risk > 0.25 && !(e.time < (s.cooldown.invest || 0))) { const tb = e.business.investmentTarget(s); if (tb) add(2 + tr.ambition * 2 + tr.risk, 'invest', `${fmtMoney(s.money)} birikimi var; ${tb.name} sermaye arıyor.`), s._inv = tb.id; }
    if (s.homeId == null && !houseSite && !night && t >= 6 * 60 && t < 21 * 60 && !(e.time < (s.cooldown.house || 0))) {
      const v = e.housing.vacancy(s.money / 4, s.faction);
      if (v.length) add(2.5 + (100 - s.shelter) / 35 - tr.save * 0.5, 'rent', `Evsiz (barınma ${Math.round(s.shelter)}); kiralık oda mevcut.`);
      else if (s.money >= 45 && (s.shelter < 45 || e.day > 1) && (tr.save > 0.3 || employed || s.money > 70)) add(2 + (100 - s.shelter) / 40 + tr.save, 'foundHouse', `Evsiz ve boş oda yok — ev yapıyor (birikim ${fmtMoney(s.money)}).`);
    }
    if (home && home.state === 'operational' && !night && t >= 6 * 60 && t < 21 * 60 && (home.inv.wood || 0) + (home.fuelIncoming || 0) < 3 && !(workHours && employed))
      add(2.4 + (e.season === 3 ? 2.2 : e.season === 2 ? 0.8 : 0) + ((home.inv.wood || 0) === 0 ? 1.2 : 0), 'firewood', `${home.name} için odun azaldı (${home.inv.wood || 0} kaldı).`);
    const poorBiz = owned.find(b => b.state === 'operational' && b.money < b.wageBill() * 1.5 + 25);
    if (poorBiz && s.money > 70 && !night && !(e.time < (s.cooldown.inject || 0))) add(3 + tr.risk * 2 + tr.ambition, 'inject', `${poorBiz.name} nakit sıkıntısında (${fmtMoney(poorBiz.money)}); sahibi birikiminden destekliyor.`), s._inj = poorBiz.id;
    if (!night && workHours && s.money > 260 && !houseSite && !(e.time < (s.cooldown.rental || 0))) {
      const homeless = e.sims.filter(o => o.homeId == null && o.faction === s.faction).length;
      const slots = e.housing.vacancy(99, s.faction).reduce((a, b) => a + HOUSE.capacity - b.residents.length, 0);
      if (homeless > slots + 2) add(2.2 + tr.ambition + (homeless - slots) / 10, 'rental', `Varlıklı (${fmtMoney(s.money)}) ve ${homeless} Sim evsiz — kiraya vermek için ev yapıyor.`);
    }
    if (!night && (t >= 18 * 60 || (!employed && !site))) add(0.5 + (100 - s.social) / 35 + tr.social * 1.5, 'socialize', `Yalnız hissediyor (sosyal ${Math.round(s.social)}).`);
    if (!employed && !opBiz && !site && workHours && tr.ambition > 0.4) add(1.8 + tr.ambition * 1.5, 'learn', 'Hırslı ve işsiz — çırak olarak zanaat öğreniyor.');
    add(0.6 + tr.lazy, 'idle', 'Acil bir işi yok.');
    const ctx = { site, opBiz, houseSite, vac, night, employed, workHours };
    e.morality.candidates(s, add, ctx);
    e.health.candidates(s, add);
    // beyin (kural / utility / GOAP / PPO / bandit) uygulanabilir adayları sıralar
    for (const c of e.brains.rank(s, C, ctx)) {
      const r = this.build(s, c.key, ctx);
      if (r && r.plan && r.plan.length) {
        s.plan = r.plan; s.action = c.key; s.objective = r.obj; s.reason = r.reason || c.why; s.fails = Math.max(0, s.fails - 1);
        if (c.key !== s.lastKey || e.rng.chance(0.15)) s.think(`${r.obj} — ${s.reason}`);
        s.lastKey = c.key; return;
      }
    }
    s.plan = [{ t: 'idle', dur: 20, anim: 'idle' }]; s.action = 'idle'; s.objective = 'Boş duruyor'; s.reason = 'Uygulanabilir bir eylem bulamadı.';
  }
  build(s, key, ctx) {
    const e = this.e, W = e.world, tr = s.tr;
    switch (key) {
      case 'sleep': {
        const home = s.homeId != null ? e.buildingById.get(s.homeId) : null;
        if (home && home.state === 'operational') return { plan: [{ t: 'move', x: home.door.x, z: home.door.z }, { t: 'sleep', home: home.id }], obj: `${bek(home.name, 'loc')} uyuyor`, reason: s.energy < 15 ? 'Bitkin.' : 'Evde gece istirahati.' };
        const a = (s.id * 2.399) % 6.283, r = 4 + (s.id % 5) * 1.6;
        return { plan: [{ t: 'move', x: e.centerOf(s).x + Math.cos(a) * r, z: e.centerOf(s).z + Math.sin(a) * r }, { t: 'sleep', home: null }], obj: 'Kamp ateşinin yanında uyuyor', reason: 'Evi yok — kampta açık havada uyuyor.' };
      }
      case 'rest': return { plan: [{ t: 'idle', dur: 45, anim: 'rest' }], obj: 'Dinleniyor', reason: `Yorgun (enerji ${Math.round(s.energy)}).` };
      case 'eat': return { plan: [{ t: 'eat' }], obj: 'Yemek yiyor', reason: `Açlık ${Math.round(s.hunger)}.` };
      case 'buyFood': {
        const f = e.market.findFoodSeller(s); if (!f) return null;
        const stock = (e.season >= 2 ? (e.season === 3 ? 5 : 4) + Math.round(tr.save * 2) : (tr.save > 0.6 ? 2 : 3)) + e.family.minorsOf(s).length * 2;
        const qty = Math.max(1, Math.min(f.avail, Math.floor(s.money / f.price), f.good === 'bread' ? stock : 5));
        return { plan: [{ t: 'move', x: f.b.door.x, z: f.b.door.z, run: s.hunger < 15 }, { t: 'buy', b: f.b.id, good: f.good, qty, payer: 'self' }, { t: 'eat', opt: true }],
          obj: `${bek(f.b.name, 'abl')} ${qty} ${gname(f.good)} alıyor`, reason: `Aç (${Math.round(s.hunger)}); ${f.b.name} ${gname(f.good)} satıyor: ${fmtMoney(f.price)}.` };
      }
      case 'forage': {
        const nd = W.findNearestNode('berry', s.x, s.z, n => n.amount >= 2, 14); if (!nd) return null; reserveNode(s, nd);
        return { plan: [{ t: 'move', x: nd.x + 0.8, z: nd.z, run: s.hunger < 15 }, { t: 'gather', node: nd.id, qty: 6 }, { t: 'eat', opt: true }], obj: 'Yabani böğürtlen topluyor', reason: s.money < 8 ? 'Aç ve yiyecek alacak parası yok — toplayıcılık yapıyor.' : 'Yiyecek satın almak yerine böğürtlen topluyor.' };
      }
      case 'work': { const b = e.buildingById.get(s.employerId); if (!b) return null; return e.jobs.workPlan(s, b); }
      case 'manageSite': return ctx.site ? e.jobs.builderPlan(s, ctx.site) : null;
      case 'ownerWork': return ctx.opBiz ? e.jobs.workPlan(s, ctx.opBiz) : null;
      case 'buildHouse': return ctx.houseSite ? e.jobs.builderPlan(s, ctx.houseSite) : null;
      case 'findJob': {
        let best = null, bs = -Infinity;
        for (const v of ctx.vac) {
          const d = Math.sqrt(dist2(s.x, s.z, v.b.door.x, v.b.door.z));
          const sk = v.b.def.skill ? (s.skills[v.b.def.skill] || 0) : 0;
          // ahlaklı Sim'ler zalim işverenlerden kaçınır
          const shun = s.morality > 30 && v.b.greed() > 0.3 ? -1.5 : 0;
          const sc = v.job.wage * (1 + sk * 0.12) - d / 80 + s.affinity(v.b.ownerId) / 50 + shun + e.rng.next() * 0.3;
          if (sc > bs) { bs = sc; best = v; }
        }
        if (!best) return null;
        return { plan: [{ t: 'move', x: best.b.door.x, z: best.b.door.z }, { t: 'apply', b: best.b.id, k: best.k }], obj: `${bek(best.b.name, 'dat')} ${roleTr(best.job.role)} olarak başvuruyor`, reason: `${s.money < 40 ? `Birikimi (${fmtMoney(s.money)}) istediği seviyenin altında` : 'Düzenli gelir istiyor'}; pozisyon ${fmtMoney(best.job.wage)}/sa ödüyor.` };
      }
      case 'gather': {
        let best = null, br = 0;
        for (const g of ['wood', 'stone', 'berries', 'ironOre']) {
          const buyer = e.market.findBuyer(g, s.x, s.z, 2, s.faction); if (!buyer) continue;
          const nd = W.findNearestNode(GOOD_NODE[g], s.x, s.z, null, 5); if (!nd) continue;
          const G = GATHER[nd.type], qty = Math.min(g === 'berries' ? 6 : 4, buyer.want);
          const travel = (Math.sqrt(dist2(s.x, s.z, nd.x, nd.z)) + Math.sqrt(dist2(nd.x, nd.z, buyer.b.door.x, buyer.b.door.z))) / WALK_SPEED;
          const rate = qty * buyer.price / ((qty * G.dur / G.per + travel) / 60);
          if (rate > br) { br = rate; best = { g, buyer, nd, qty }; }
        }
        if (!best || br < 0.8) return null;
        s.reserveIncoming(best.buyer.b, best.g, best.qty); reserveNode(s, best.nd);
        return { plan: [{ t: 'move', x: best.nd.x + 0.9, z: best.nd.z + 0.4 }, { t: 'gather', node: best.nd.id, qty: best.qty }, { t: 'move', x: best.buyer.b.door.x, z: best.buyer.b.door.z }, { t: 'sell', b: best.buyer.b.id, good: best.g }],
          obj: `${bek(best.buyer.b.name, 'dat')} satmak için ${gname(best.g)} topluyor`, reason: `${best.buyer.b.name} ${gname(best.g)} alıyor: ${fmtMoney(best.buyer.price)} (beklenen ≈${fmtMoney(br)}/sa).` };
      }
      case 'sell': {
        for (const g in s.inv) {
          if (s.inv[g] < 1 || (FOODS.includes(g) && (g !== 'berries' || s.inv[g] <= 3))) continue;
          const buyer = e.market.findBuyer(g, s.x, s.z, 1, s.faction); if (!buyer) continue;
          s.reserveIncoming(buyer.b, g, Math.min(s.inv[g], buyer.want));
          return { plan: [{ t: 'move', x: buyer.b.door.x, z: buyer.b.door.z }, { t: 'sell', b: buyer.b.id, good: g }], obj: `${bek(buyer.b.name, 'dat')} ${gname(g)} satıyor`, reason: `${buyer.b.name} tanesine ${fmtMoney(buyer.price)} öneriyor.` };
        }
        return null;
      }
      case 'found': {
        const kind = s._found; if (!kind) return null;
        const plot = e.construction.findPlot(kind, s.faction);
        s.cooldown.found = e.time + 240;
        if (!plot) { s.think(`Bir ${lc(BTYPES[kind].name)} kurmak istedi ama uygun arazi bulamadı.`); return null; }
        e.construction.reservePlot(plot); s.plotResv = plot;
        return { plan: [{ t: 'move', x: plot.door.x, z: plot.door.z }, { t: 'found', plot }], obj: `Bir ${lc(BTYPES[kind].name)} kuruyor`, reason: `Girişimci kararı: ${lc(BTYPES[kind].name)} için talep ve yeterli sermaye var.` };
      }
      case 'invest': {
        const b = e.buildingById.get(s._inv); if (!b) return null;
        const amt = r2(Math.min(b.fundingGoal, s.money - 60 - s.tr.save * 40)); if (amt < 10) return null;
        s.cooldown.invest = e.time + DAY;
        return { plan: [{ t: 'move', x: b.door.x, z: b.door.z }, { t: 'invest', b: b.id, amt }], obj: `${bek(b.name, 'dat')} ${fmtMoney(amt)} yatırıyor`, reason: `Fazla birikimi var; ${b.name} ${fmtMoney(b.fundingGoal)} sermaye arıyor.` };
      }
      case 'firewood': {
        const home = e.buildingById.get(s.homeId); if (!home) return null;
        if ((s.inv.wood || 0) >= 2) return { plan: [{ t: 'move', x: home.door.x, z: home.door.z }, { t: 'store', b: home.id }], obj: `${bek(home.name, 'dat')} odun taşıyor`, reason: 'Ocak için kendi odununu eve getiriyor.' };
        const sl = e.market.findSeller('wood', s.x, s.z, Math.min(GOODS.wood.base * 3, s.money / 3), 2, null, s.faction);
        if (sl && s.money > sl.price * 3 + 5 && !(tr.save > 0.7 && e.rng.chance(0.5))) {
          const qty = Math.min(4, sl.avail, Math.floor((s.money - 5) / sl.price));
          return { plan: [{ t: 'move', x: sl.b.door.x, z: sl.b.door.z }, { t: 'buy', b: sl.b.id, good: 'wood', qty, payer: 'self' }, { t: 'move', x: home.door.x, z: home.door.z }, { t: 'store', b: home.id }],
            obj: `${bek(sl.b.name, 'abl')} odun alıyor`, reason: `${home.name} ocağı için yakıt gerekiyor (${home.inv.wood || 0} kaldı); ${sl.b.name} odunu ${fmtMoney(sl.price)} fiyatla satıyor.` };
        }
        const nd = W.findNearestNode('tree', s.x, s.z, n => n.amount >= 2, 6); if (!nd) return null; reserveNode(s, nd);
        return { plan: [{ t: 'move', x: nd.x + 0.9, z: nd.z + 0.4 }, { t: 'gather', node: nd.id, qty: 4 }, { t: 'move', x: home.door.x, z: home.door.z }, { t: 'store', b: home.id }],
          obj: 'Ev için odun kesiyor', reason: sl ? 'Odun almaya kıyamıyor — elle kesiyor.' : 'Odun satan yok — elle kesiyor.' };
      }
      case 'inject': {
        const b = e.buildingById.get(s._inj); if (!b) return null;
        const amt = r2(Math.min(s.money * 0.5, b.wageBill() * 2 + 40)); if (amt < 10) return null;
        s.cooldown.inject = e.time + DAY;
        return { plan: [{ t: 'move', x: b.door.x, z: b.door.z }, { t: 'invest', b: b.id, amt, own: true }], obj: `${bek(b.name, 'dat')} ${fmtMoney(amt)} aktarıyor`, reason: `${b.name} ücret ödemek ve girdi almak için işletme sermayesine ihtiyaç duyuyor.` };
      }
      case 'rent': {
        const v = e.housing.vacancy(s.money / 4, s.faction); if (!v.length) return null;
        const job = e.buildingById.get(s.employerId);
        const ref = job ? job.door : s;
        v.sort((a, b) => dist2(a.cx, a.cz, ref.x, ref.z) - dist2(b.cx, b.cz, ref.x, ref.z));
        return { plan: [{ t: 'move', x: v[0].door.x, z: v[0].door.z }, { t: 'rent', b: v[0].id }], obj: `${bek(v[0].name, 'loc')} oda kiralıyor`, reason: `Evsiz; kira günlük ${fmtMoney(v[0].rent)}.` };
      }
      case 'rental': {
        const plot = e.construction.findPlot('house', s.faction); s.cooldown.rental = e.time + DAY * 1.5;
        if (!plot) return null; plot.rental = true; e.construction.reservePlot(plot); s.plotResv = plot;
        return { plan: [{ t: 'move', x: plot.door.x, z: plot.door.z }, { t: 'found', plot }], obj: 'Kiralık eve yatırım yapıyor', reason: 'Konut sıkıntısı var: kiralık ev kira getirecek.' };
      }
      case 'foundHouse': {
        const plot = e.construction.findPlot('house', s.faction); s.cooldown.house = e.time + 300;
        if (!plot) return null; e.construction.reservePlot(plot); s.plotResv = plot;
        return { plan: [{ t: 'move', x: plot.door.x, z: plot.door.z }, { t: 'found', plot }], obj: 'Ev için arsa alıyor', reason: 'Barınağa ihtiyacı var; boş oda yok.' };
      }
      case 'socialize': {
        let best = null, bs = -Infinity;
        for (const o of e.sims) {
          if (o === s || o.hidden || o.sleeping || o.jailed) continue;
          if (o.faction !== s.faction && (!e.diplo.canTrade() || e.rng.chance(0.6))) continue; // ırklar arası dostluk yalnız barışta
          const d = Math.sqrt(dist2(s.x, s.z, o.x, o.z)); if (d > 45) continue;
          const aff = s.affinity(o.id); if (aff < -15) continue;
          const free = o.action === 'idle' || o.action === 'socialize' || o.action === 'rest';
          const sim = 1 - Math.abs(s.morality - o.morality) / 200; // benzer ahlaktakiler birbirini çeker
          const sc = aff / 20 - d / 15 + (free ? 2 : 0) + sim * 1.2 + e.rng.next();
          if (sc > bs) { bs = sc; best = o; }
        }
        if (!best) { const a = e.rng.next() * 6.28; return { plan: [{ t: 'move', x: e.centerOf(s).x + Math.cos(a) * 7, z: e.centerOf(s).z + Math.sin(a) * 7 }, { t: 'idle', dur: 30, anim: 'idle' }], obj: 'Arkadaş arıyor', reason: 'Yakında konuşacak kimse yok.' }; }
        return { plan: [{ t: 'social', p: best.id, dur: 40 }], obj: `${ek(best.label, 'ins')} sohbet ediyor`, reason: `Sosyal ihtiyaç ${Math.round(s.social)}${s.affinity(best.id) > 20 ? ` — ${best.first} bir arkadaş` : ''}.` };
      }
      case 'learn': {
        const biz = e.buildings.filter(b => b.state === 'operational' && b.isBusiness && b.def.skill);
        if (!biz.length) return null;
        biz.sort((a, b) => dist2(a.cx, a.cz, s.x, s.z) - dist2(b.cx, b.cz, s.x, s.z));
        const b = biz[Math.min(biz.length - 1, e.rng.int(0, 2))];
        return { plan: [e.jobs.goto(b, s.id + 3), { t: 'apprentice', b: b.id, dur: 120 }], obj: `${bek(b.name, 'loc')} ${lc(SKILL_TR[b.def.skill])} öğreniyor`, reason: 'Daha iyi işlere girebilmek için becerilerini geliştiriyor.' };
      }
      case 'idle': {
        const a = e.rng.next() * 6.28, r = 5 + e.rng.next() * 16;
        return { plan: [{ t: 'move', x: e.centerOf(s).x + Math.cos(a) * r, z: e.centerOf(s).z + Math.sin(a) * r }, { t: 'idle', dur: 25 + e.rng.int(0, 30), anim: e.rng.chance(0.4) ? 'rest' : 'idle' }], obj: 'Kasabada dolaşıyor', reason: 'Acil bir işi yok.' };
      }
    }
    return e.morality.build(s, key, ctx) || e.health.build(s, key);
  }
  // ---------------- kesinti ve temizlik ----------------
  abort(s) {
    const e = this.e;
    if (s.nodeResv >= 0) { const nd = e.world.nodes[s.nodeResv]; if (nd && nd.reservedBy === s.id) nd.reservedBy = -1; s.nodeResv = -1; }
    for (const r of [...s.resv]) s.releaseIncoming(r.b, r.g);
    if (s.refund) { const b = e.buildingById.get(s.refund.b); if (b) for (const g in s.refund.items) InventorySystem.add(b.inv, g, s.refund.items[g]); s.refund = null; }
    if (InventorySystem.count(s.carry.items)) {
      const b = e.buildingById.get(s.carry.owner);
      if (b) for (const g in s.carry.items) { if (b.state === 'construction' && b.required[g]) b.delivered[g] = (b.delivered[g] || 0) + s.carry.items[g]; else InventorySystem.add(b.inv, g, s.carry.items[g]); }
      s.carry = { items: {}, owner: null };
    }
    if (s.plotResv) { e.construction.releasePlot(s.plotResv); s.plotResv = null; }
    if (s.carryCorpse != null) e.health.dropCorpse(s);
    s.hidden = false; s.sleeping = false; s.plan = []; s.face = null;
  }
  interrupt(s) {
    const e = this.e, t = e.minuteOfDay, a = s.action;
    if (a === 'jailed' || a === 'raid' || a === 'defend') return;
    const night = t >= 22 * 60 || t < 5 * 60;
    const step = s.plan[0];
    const busyWork = step && (step.t === 'produce' || step.t === 'build' || step.t === 'rob' || InventorySystem.count(s.carry.items) > 0);
    if (s.hunger < 16 && !['eat', 'buyFood', 'forage', 'sleep', 'feed'].includes(a) && !busyWork && (s.foodCount() > 0 || e.rng.chance(0.5))) return this.abort(s);
    if (night && ['gather', 'socialize', 'idle', 'learn', 'findJob', 'invest', 'rent', 'buildHouse', 'manageSite', 'ownerWork', 'charity', 'volunteer'].includes(a) && !busyWork) return this.abort(s);
    if (a === 'work' && (t >= WORK_END || t < WORK_START) && !busyWork) return this.abort(s);
    if (s.energy < 6 && a !== 'sleep' && !busyWork) return this.abort(s);
    if (a === 'sleep' && s.sleeping && !night && s.energy > 95) return this.abort(s);
  }
  // ---------------- yürütme ----------------
  execute(s) {
    s.moving = false;
    if (!s.plan.length) { s.anim = s.sleeping ? 'sleep' : (s.anim === 'rest' ? 'rest' : 'idle'); return; }
    const st = s.plan[0];
    let r;
    try { r = this.runStep(s, st); } catch (err) { console.error(err); r = FAIL; }
    if (r === DONE) { s.plan.shift(); if (!s.plan.length) { s.face = null; } }
    else if (r === FAIL) {
      s.fails++; this.abort(s);
      if (s.fails > 3) { s.plan = [{ t: 'idle', dur: 15 + s.fails * 5, anim: 'idle' }]; s.action = 'idle'; s.objective = 'Yeniden düşünüyor'; s.reason = 'Önceki planları üst üste başarısız oldu.'; }
    }
  }
  runStep(s, st) {
    const e = this.e, W = e.world;
    switch (st.t) {
      case 'move': {
        if (!st.pts) {
          const tx = st.x, tz = st.z;
          if (Math.hypot(s.x - tx, s.z - tz) < 0.5 && st.fx == null) return DONE;
          const p = e.nav.findPath(s.x, s.z, tx, tz);
          if (p === undefined) { s.anim = 'idle'; return RUN; }
          if (p === null) return FAIL;
          st.pts = p; st.k = 0; if (st.fx != null) st.pts.push({ x: st.fx, z: st.fz });
        }
        let budget = (st.run ? RUN_SPEED : WALK_SPEED) * s.speedMul * (0.55 + 0.45 * Math.min(1, s.energy / 35)) * (s.carrying() ? 0.9 : 1) * (e.weather.wet ? 0.92 : 1);
        while (budget > 0 && st.k < st.pts.length) {
          const p = st.pts[st.k], dx = p.x - s.x, dz = p.z - s.z, d = Math.hypot(dx, dz);
          if (d > 0.01) s.heading = Math.atan2(dx, dz);
          if (d <= budget) { s.x = p.x; s.z = p.z; budget -= d; st.k++; } else { s.x += dx / d * budget; s.z += dz / d * budget; budget = 0; }
        }
        const c = idx(toCell(s.x), toCell(s.z)); if (c !== s.lastCell) { W.addWear(c); s.lastCell = c; }
        s.moving = true; s.anim = st.run ? 'run' : 'walk'; s.face = null;
        return st.k >= st.pts.length ? DONE : RUN;
      }
      case 'idle': {
        st.k = (st.k || 0) + 1; s.anim = st.anim || 'idle'; if (st.face) s.face = st.face;
        return st.k >= st.dur ? DONE : RUN;
      }
      case 'gather': {
        const nd = W.nodes[st.node], G = GATHER[nd.type];
        if (!st.started) {
          if (!nd.alive || nd.amount <= 0 || (nd.reservedBy >= 0 && nd.reservedBy !== s.id)) return FAIL;
          nd.reservedBy = s.id; s.nodeResv = nd.id; st.started = true; st.got = 0; st.k = 0;
          const owner = st.forB != null ? e.buildingById.get(st.forB) : null;
          let eff = (0.7 + 0.15 * (s.skills[G.skill] || 0)) * (0.6 + 0.4 * Math.min(1, s.energy / 40));
          if (owner && owner.state === 'operational' && (owner.inv.tools || 0) > 0) { eff *= 1.5; st.tool = true; }
          st.unit = G.dur / eff / e.cfg.econ.productivity;
          if (owner) s.carry.owner = owner.id;
        }
        s.anim = G.anim; s.face = { x: nd.x, z: nd.z }; st.k++;
        if (st.k >= st.unit) {
          st.k = 0; const take = Math.min(G.per, nd.amount, st.qty - st.got);
          nd.amount -= take; W.markNode(nd);
          if (nd.type === 'rock' || nd.type === 'iron') { if (nd.amount <= 0) W.removeNode(nd); }
          if (st.forB != null) InventorySystem.add(s.carry.items, G.good, take); else InventorySystem.add(s.inv, G.good, take);
          st.got += take; e.economy.produced(G.good, take);
          s.skills[G.skill] = Math.min(5, (s.skills[G.skill] || 0) + 0.01);
          if (st.tool) { const b = e.buildingById.get(st.forB); if (b && ++b.toolWear >= 20) { b.toolWear = 0; if (InventorySystem.take(b.inv, 'tools', 1)) { e.economy.consumed('tools', 1); } } }
          if (st.got >= st.qty || nd.amount <= 0) { nd.reservedBy = -1; s.nodeResv = -1; return st.got > 0 ? DONE : FAIL; }
        }
        return RUN;
      }
      case 'sell': {
        const b = e.buildingById.get(st.b);
        if (!st.done) {
          if (!b || (b.state !== 'operational' && b.state !== 'construction')) { s.releaseIncoming(st.b); return FAIL; }
          const have = s.inv[st.good] || 0; s.releaseIncoming(b.id, st.good);
          const price = b.buyPriceOf(st.good);
          const qty = Math.min(have, b.want(st.good), Math.floor(b.money / price));
          if (qty < 1) return FAIL;
          const dest = b.state === 'construction' ? b.delivered : b.inv;
          const got = e.market.execute({ payer: b, seller: s, good: st.good, qty, price, dest });
          if (!got) return FAIL;
          s.earnedToday += got * price;
          s.think(`${bek(b.name, 'dat')} ${got} ${gname(st.good)} sattı: ${fmtMoney(got * price)}.`);
          st.done = true; st.k = 0;
        }
        s.anim = 'sell'; s.face = { x: b ? b.cx : s.x, z: b ? b.cz : s.z };
        return ++st.k >= 8 ? DONE : RUN;
      }
      case 'buy': {
        const b = e.buildingById.get(st.b);
        if (!st.done) {
          if (!b || b.state !== 'operational') return FAIL;
          const payer = st.payer === 'self' ? s : e.buildingById.get(st.payer); if (!payer) return FAIL;
          const price = b.sellPriceOf(st.good);
          const qty = Math.min(st.qty, b.avail(st.good), Math.floor(payer.money / price));
          if (qty < 1) return FAIL;
          let dest = s.inv;
          if (st.payer !== 'self') { dest = s.carry.items; s.carry.owner = payer.id; }
          const got = e.market.execute({ payer, seller: b, good: st.good, qty, price, dest, actor: s });
          if (!got) return FAIL;
          if (st.payer === 'self') s.think(`${bek(b.name, 'abl')} ${got} ${gname(st.good)} aldı: ${fmtMoney(got * price)}.`);
          st.done = true; st.k = 0;
        }
        s.anim = 'buy'; s.face = { x: b ? b.cx : s.x, z: b ? b.cz : s.z };
        return ++st.k >= 8 ? DONE : RUN;
      }
      case 'deposit': {
        const b = e.buildingById.get(st.b);
        if (!st.done) {
          s.releaseIncoming(st.b);
          if (!b || b.state === 'abandoned' || b.state === 'demolished') { s.carry = { items: {}, owner: null }; return FAIL; }
          for (const g in s.carry.items) {
            const q = s.carry.items[g];
            if (b.state === 'construction' && b.required[g]) b.delivered[g] = (b.delivered[g] || 0) + q; else InventorySystem.add(b.inv, g, q);
          }
          s.carry = { items: {}, owner: null }; st.done = true; st.k = 0;
        }
        s.anim = 'sell'; s.face = { x: b.cx, z: b.cz };
        return ++st.k >= 4 ? DONE : RUN;
      }
      case 'produce': {
        const b = e.buildingById.get(st.b); const R = RECIPES[st.r];
        if (!b || b.state !== 'operational') { return FAIL; }
        if (!st.started) {
          if (!InventorySystem.has(b.inv, R.in)) return FAIL;
          for (const g in R.out) if ((b.inv[g] || 0) >= (b.def.cap[g] || 999)) return FAIL;
          for (const g in R.in) { InventorySystem.take(b.inv, g, R.in[g]); e.economy.consumed(g, R.in[g]); }
          s.refund = { b: b.id, items: { ...R.in } };
          let eff = (0.65 + 0.17 * Math.min(4, s.skills[R.skill] || 0)) * (0.55 + 0.45 * Math.min(1, s.energy / 40));
          st.tool = R.tool && (b.inv.tools || 0) > 0; if (st.tool) eff *= 1.5;
          st.dur = R.dur / eff / e.cfg.econ.productivity; st.k = 0; st.started = true;
        }
        s.anim = R.anim; s.face = { x: b.cx, z: b.cz }; st.k++; b.activity = e.time;
        if (st.k >= st.dur) {
          s.refund = null;
          const mult = R.seasonal ? SEASON_FARM[e.season] * (e.weather.kind === 'storm' ? 0.85 : 1) * e.events.farmMul : 1;
          for (const g in R.out) {
            b.frac[g] = (b.frac[g] || 0) + R.out[g] * mult; let whole = Math.floor(b.frac[g]); b.frac[g] -= whole;
            if (R.reserve && g === 'ironOre') { whole = Math.min(whole, b.reserve); b.reserve -= whole; }
            if (whole > 0) { InventorySystem.add(b.inv, g, whole); b.producedToday[g] = (b.producedToday[g] || 0) + whole; b.producedTotal[g] = (b.producedTotal[g] || 0) + whole; e.economy.produced(g, whole); }
          }
          s.skills[R.skill] = Math.min(5, (s.skills[R.skill] || 0) + 0.03);
          if (st.tool && ++b.toolWear >= 16) { b.toolWear = 0; if (InventorySystem.take(b.inv, 'tools', 1)) e.economy.consumed('tools', 1); }
          return DONE;
        }
        return RUN;
      }
      case 'build': {
        const b = e.buildingById.get(st.b);
        if (!b || b.state !== 'construction') return DONE;
        const mf = b.matFrac();
        if (mf < 1 && mf <= b.progress + 0.0005) return (st.k || 0) > 0 ? DONE : FAIL;
        if (st.volunteer && !st.logged) {
          st.logged = true; e.morality.count('good'); s.goodDeeds++; s.moralEvent(0.6); s.repute(3);
          const o = b.owner; if (o) { o.befriend(s.id, 12); o.moralEvent(1.5, `${s.first} evimin inşaatına gönüllü yardım etti.`); }
          const txt = `🔨 ${s.label}, ${bek(b.name, 'gen')} inşaatına gönüllü yardım ediyor.`;
          e.morality.record('good', s, txt, s.x, s.z, 'volunteer');
        }
        const eff = (0.7 + 0.15 * Math.min(4, s.skills.construction || 0)) * (0.55 + 0.45 * Math.min(1, s.energy / 40)) * e.cfg.econ.productivity;
        b.laborDone = Math.min(b.laborDone + eff, mf * b.def.labor); b._lastWork = e.time;
        b.progress = Math.min(mf, b.laborDone / b.def.labor);
        s.skills.construction = Math.min(5, (s.skills.construction || 0) + 0.004);
        s.anim = (s.id + Math.floor(e.time / 20)) % 3 === 0 ? 'hammer' : 'build'; s.face = { x: b.cx, z: b.cz };
        if (b.progress >= 0.999 && mf >= 1) { e.construction.complete(b); return DONE; }
        st.k = (st.k || 0) + 1; return st.k >= st.dur ? DONE : RUN;
      }
      case 'eat': {
        if (!st.started) {
          if (st.opt && s.hunger > 70) return DONE;
          const g = (s.inv.bread || 0) > 0 && (s.hunger < 55 || !(s.inv.berries > 0)) ? 'bread' : ((s.inv.berries || 0) > 0 ? 'berries' : null);
          if (!g) return st.opt ? DONE : FAIL;
          InventorySystem.take(s.inv, g, 1); e.economy.consumed(g, 1); st.food = GOODS[g].food; st.k = 0; st.started = true;
        }
        s.anim = 'eat'; st.k++;
        if (st.k >= 12) { s.hunger = Math.min(100, s.hunger + st.food); if (s.hunger < 80 && s.foodCount() > 0) { st.started = false; st.opt = false; return RUN; } return DONE; }
        return RUN;
      }
      case 'sleep': {
        if (!st.started) { st.started = true; s.sleeping = true; if (st.home != null) s.hidden = true; const t = e.minuteOfDay; st.night = t >= 20 * 60 || t < 6 * 60; st.wake = 6 * 60 + Math.round(s.tr.lazy * 90); }
        s.anim = 'sleep'; s.sleeping = true;
        const t = e.minuteOfDay;
        const done = st.night ? (t >= st.wake && t < 20 * 60 && (s.energy > 45 || s.hunger < 35)) || (t >= 10 * 60 && t < 20 * 60) : (s.energy >= 85 || (s.hunger < 20 && s.energy > 25));
        if (done) { s.sleeping = false; s.hidden = false; return DONE; }
        return RUN;
      }
      case 'social': {
        const o = e.simById(st.p);
        if (!o || o.hidden || o.sleeping || o.jailed) return (st.k || 0) > 10 ? DONE : FAIL;
        const d = Math.hypot(o.x - s.x, o.z - s.z);
        if (d > 1.6 && !st.passive) {
          if (d > 50) return FAIL;
          const sp = WALK_SPEED * s.speedMul, dx = o.x - s.x, dz = o.z - s.z;
          const mv = Math.min(sp, d - 1.3); s.x += dx / d * mv; s.z += dz / d * mv; s.heading = Math.atan2(dx, dz);
          s.anim = 'walk'; s.moving = true; st.walk = (st.walk || 0) + 1; return st.walk > 60 ? FAIL : RUN;
        }
        if (!st.met && !st.passive) {
          st.met = true;
          if (['idle', 'rest', 'socialize'].includes(o.action) && !(o.plan[0] && o.plan[0].t === 'social')) {
            e.ai.abort(o); o.plan = [{ t: 'social', p: s.id, dur: st.dur, passive: true }]; o.action = 'socialize'; o.objective = `${ek(s.label, 'ins')} sohbet ediyor`; o.reason = `${s.first} konuşmaya geldi.`;
          }
          if (e.rng.chance(0.15)) e.log.log('life', `💬 ${s.label} ve ${o.label} sohbet ediyor.`);
        }
        s.anim = 'talk'; s.face = { x: o.x, z: o.z };
        s.social = Math.min(100, s.social + 0.55); s.befriend(o.id, 0.06); o.befriend(s.id, 0.06);
        e.morality.contagion(s, o); e.health.contact(s, o);
        if (o.faction !== s.faction) e.diplo.onFriendly(s, o);
        st.k = (st.k || 0) + 1; return st.k >= st.dur ? DONE : RUN;
      }
      case 'apply': {
        const b = e.buildingById.get(st.b); if (!b) return FAIL;
        const err = e.jobs.tryHire(s, b, st.k);
        if (err) { s.think(`İş başvurusu reddedildi: ${err}.`); s.reason = `Başvuru reddedildi: ${err}.`; return FAIL; }
        return DONE;
      }
      case 'found': {
        s.plotResv = null;
        const b = e.construction.found(s, st.plot);
        if (!b) { s.think('Sonunda araziyi karşılayamadı.'); return FAIL; }
        return DONE;
      }
      case 'invest': {
        const b = e.buildingById.get(st.b); if (!b || (b.fundingGoal < 1 && !st.own)) return FAIL;
        const amt = r2(Math.min(st.amt, st.own ? st.amt : b.fundingGoal, s.money - 20)); if (amt < 5) return FAIL;
        e.economy.transfer(s, b, amt); b.addShare(s, amt); b.fundingGoal = r2(Math.max(0, b.fundingGoal - amt));
        e.log.log('econ', st.own ? `💼 ${s.label}, birikiminden ${bek(b.name, 'dat')} ${fmtMoney(amt)} aktardı.` : `💼 ${s.label}, kâr payı karşılığında ${bek(b.name, 'dat')} ${fmtMoney(amt)} yatırdı.`);
        s.think(`${bek(b.name, 'dat')} ${fmtMoney(amt)} yatırdı.`); b.note(`${s.label} yatırımı: ${fmtMoney(amt)}`);
        if (b.owner && b.owner !== s) b.owner.befriend(s.id, 5);
        st.k = 0; st.t = 'idle'; st.dur = 10; st.anim = 'buy'; return RUN;
      }
      case 'store': {
        const b = e.buildingById.get(st.b); if (!b || b.state !== 'operational') return FAIL;
        const q = s.inv.wood || 0; if (q < 1) return FAIL;
        InventorySystem.take(s.inv, 'wood', q); InventorySystem.add(b.inv, 'wood', q); b.warm = true;
        s.think(`${bek(b.name, 'dat')} ${q} odun koydu.`);
        st.t = 'idle'; st.dur = 6; st.anim = 'sell'; st.k = 0; return RUN;
      }
      case 'rent': {
        const b = e.buildingById.get(st.b); if (!b || b.state !== 'operational') return FAIL;
        if (!e.housing.join(s, b)) return FAIL;
        e.log.log('life', `🔑 ${s.label}, ${bek(b.name, 'loc')} oda kiraladı (günlük ${fmtMoney(b.rent)}).`); s.think(`${bek(b.name, 'dat')} taşındı.`);
        return DONE;
      }
      case 'apprentice': {
        const b = e.buildingById.get(st.b); if (!b || b.state !== 'operational') return FAIL;
        st.k = (st.k || 0) + 1;
        const sk = b.def.skill; s.skills[sk] = Math.min(5, (s.skills[sk] || 0) + 0.005);
        const anim = { farm: 'farm', mine: 'mine', blacksmith: 'hammer', lumberMill: 'chop', bakery: 'build', market: 'sell', warehouse: 'carry', constructionWorkshop: 'build' }[b.kind] || 'idle';
        s.anim = anim; s.face = { x: b.cx, z: b.cz };
        return st.k >= st.dur ? DONE : RUN;
      }
    }
    if (st.t === 'raid' || st.t === 'defend') return e.diplo.runStep(s, st, RUN, DONE, FAIL);
    if (st.t === 'follow') return e.family.runStep(s, st, RUN, DONE, FAIL);
    if (st.t === 'pickCorpse' || st.t === 'bury') return e.health.runStep(s, st, RUN, DONE, FAIL);
    return e.morality.runStep(s, st, RUN, DONE, FAIL);
  }
}
