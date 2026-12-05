// =====================================================================
// AHLAK SİSTEMİ — iyi/kötü eğilimler, suç & iyilik eylemleri, tanıklar,
// adalet (para cezası + pranga), ahlaki kayma ve sosyal bulaşma
// =====================================================================
import { GOODS, MORAL_TRAITS, MORAL_KEYS, ALIGN, DAY, InventorySystem, r2, clamp, dist2, fmtMoney, gname, ek, bek, alignOf } from '../core/constants.js';

export class MoralitySystem {
  constructor(engine) {
    this.e = engine;
    this.today = { crime: 0, good: 0, caught: 0, stolen: 0, given: 0 };
    this.history = []; // günlük özet
    this.recent = [];  // son ahlaki olaylar (izleme ekranı)
    this.fx = [];      // render için görsel efekt kuyruğu
    this.totals = { crime: 0, good: 0, caught: 0 };
  }
  get cfg() { return this.e.cfg.moral; }
  // ---- başlangıç: ahlak puanı ve özellik ataması ----
  initSim(s, rng) {
    const C = this.cfg;
    let m = clamp(C.mean + rng.normal() * C.spread, -100, 100);
    // özellik ağırlıkları: puana yakın önyargılı özellikler daha olası
    const w = {};
    for (const k of MORAL_KEYS) { const d = (MORAL_TRAITS[k].bias * 2) - m; w[k] = Math.exp(-(d * d) / (2 * 45 * 45)) * (C.traitWeights?.[k] ?? 1); }
    s.moralTrait = rng.weighted(w);
    s.morality = clamp(m * 0.75 + MORAL_TRAITS[s.moralTrait].bias * 0.5, -100, 100);
    s.reputation = clamp(50 + s.morality * 0.2 + rng.range(-8, 8), 5, 95);
  }
  count(type, amt = 1) { this.today[type] = (this.today[type] || 0) + amt; if (this.totals[type] != null) this.totals[type] += amt; }
  record(kind, s, text, x, z, alert) {
    this.e.log.log(kind, text, { sim: s ? s.id : null, x: x ?? s?.x, z: z ?? s?.z, alert: alert || (kind === 'good' ? 'good' : 'crime') });
    this.recent.push({ t: this.e.time, kind, sim: s ? s.id : null, text }); if (this.recent.length > 200) this.recent.shift();
    if (x != null) this.fx.push({ type: kind === 'good' ? 'good' : 'crime', x, z }); if (this.fx.length > 40) this.fx.shift();
  }
  alignChanged(s, a0, a1) {
    if (this.e.rng.chance(0.5)) this.e.log.log(a1.min > a0.min ? 'good' : 'crime', `${a1.min > a0.min ? '🕊️' : '🌑'} ${s.label} artık ${a1.name.toLocaleLowerCase('tr')} biri olarak görülüyor (ahlak ${Math.round(s.morality)}).`, { sim: s.id, alert: 'align' });
    s.think(`İçimde bir şey değişti — artık ${a1.name.toLocaleLowerCase('tr')} biriyim.`);
  }
  // ---- karar adayları (AgentAI.decide içinden çağrılır) ----
  candidates(s, add, ctx) {
    const e = this.e, C = this.cfg, m = s.morality, t = e.minuteOfDay;
    if (!C.enabled || s.jailed || s.isChild) return;
    const night = ctx.night, poor = s.money < 15, hungry = s.hunger < 40;
    const evil = Math.max(0, -m) / 100, good = Math.max(0, m) / 100;
    // özgür irade: yapay zekâ beyinlerine (kural tabanlı hariç) iyilik de kötülük de her zaman açıktır;
    // seçimi beyin yapar, ahlakı da yaptığı seçimlerle şekillenir
    const free = e.cfg.ai.freeWill !== false && s.brain && s.brain !== 'rules';
    const evilG = free ? Math.max(evil, 0.65) : evil, goodG = free ? Math.max(good, 0.55) : good;
    const T = s.moralTrait;
    const crime = C.crimeRate;
    // --- KÖTÜ EYLEMLER ---
    if (evilG > 0.15 && !(e.time < (s.cooldown.crime || 0))) {
      const desperate = (poor ? 1 : 0) + (hungry ? 1 : 0) + (s.homeId == null ? 0.4 : 0);
      if (!night || evilG > 0.4) add((1.2 + evil * 5 + desperate * 1.5 + (T === 'deceitful' ? 1.5 : 0)) * crime - (1 - evil) * 2, 'steal', `Fırsatçı ve ${poor ? 'parasız' : 'açgözlü'} (ahlak ${Math.round(m)}) — birinin kesesine göz dikti.`);
      if (night && evilG > 0.3) add((1.5 + evil * 5 + desperate) * crime + (T === 'deceitful' ? 1 : 0), 'rob', `Gecenin karanlığından yararlanıp bir dükkânı soymayı planlıyor.`);
      if (!night && (T === 'cruel' || evilG > 0.6)) {
        const enemy = this.enemyNear(s, 40);
        if (enemy) add((1 + evil * 4 + (T === 'cruel' ? 2 : 0)) * crime, 'assault', `${enemy.first} ile arası kötü — kavga çıkarmak istiyor.`), ctx.enemy = enemy;
      }
    }
    // --- İYİ EYLEMLER ---
    if (goodG > 0.15 && !night && !(e.time < (s.cooldown.good || 0))) {
      const kindness = C.kindness;
      const needy = this.needyNear(s, 60);
      if (needy && s.money > 30) add((1.2 + good * 4 + (T === 'generous' ? 1.5 : 0)) * kindness - s.tr.save, 'charity', `Cömert davranıp zor durumdaki ${ek(needy.first, 'dat')} yardım etmek istiyor.`), ctx.needy = needy;
      const hungryOne = this.hungryNear(s, 50);
      if (hungryOne && s.foodCount() >= 2) add((1.5 + good * 4 + (T === 'compassionate' ? 1.5 : 0)) * kindness, 'feed', `${hungryOne.first} açlıktan kıvranıyor; yiyeceğini paylaşmak istiyor.`), ctx.hungry = hungryOne;
      const site = this.houseSiteNear(s);
      if (site && !(ctx.employed && ctx.workHours)) add((0.8 + good * 3 + (T === 'compassionate' ? 1 : 0)) * kindness, 'volunteer', `Komşusunun evi için gönüllü çalışmak istiyor.`), ctx.volSite = site;
      if (s.money > 220 && goodG > 0.5) add((0.6 + good * 2 + (T === 'generous' ? 1 : 0)) * kindness, 'donate', `Varlıklı ve hayırsever — hazineye bağış yapmak istiyor.`);
    }
  }
  enemyNear(s, r) {
    let best = null, bv = -20;
    for (const o of this.e.sims) { if (o === s || o.hidden || o.sleeping || o.jailed || o.faction !== s.faction) continue; const a = s.affinity(o.id); if (a < bv && dist2(s.x, s.z, o.x, o.z) < r * r) { bv = a; best = o; } }
    if (!best && s.moralTrait === 'cruel') { // zayıf hedef
      for (const o of this.e.sims) { if (o === s || o.hidden || o.sleeping || o.jailed) continue; if (o.energy < 30 && dist2(s.x, s.z, o.x, o.z) < r * r) return o; }
    }
    return best;
  }
  needyNear(s, r) {
    let best = null, bs = Infinity;
    for (const o of this.e.sims) { if (o === s || o.hidden || o.jailed || o.money > 12 || o.faction !== s.faction) continue; const d = dist2(s.x, s.z, o.x, o.z); if (d < r * r && d + o.money * 20 - s.affinity(o.id) * 10 < bs) { bs = d + o.money * 20 - s.affinity(o.id) * 10; best = o; } }
    return best;
  }
  hungryNear(s, r) {
    let best = null, bs = Infinity;
    for (const o of this.e.sims) { if (o === s || o.hidden || o.jailed || o.hunger > 25 || o.foodCount() > 0 || o.faction !== s.faction) continue; const d = dist2(s.x, s.z, o.x, o.z); if (d < r * r && d < bs) { bs = d; best = o; } }
    return best;
  }
  houseSiteNear(s) {
    let best = null, bs = Infinity;
    for (const b of this.e.buildings) { if (b.kind !== 'house' || b.faction !== s.faction || b.state !== 'construction' || b.ownerId === s.id || b.matFrac() <= b.progress + 0.01) continue; const d = dist2(s.x, s.z, b.cx, b.cz); if (d < 70 * 70 && d < bs) { bs = d; best = b; } }
    return best;
  }
  victim(s) {
    let best = null, bs = -Infinity;
    for (const o of this.e.sims) {
      if (o === s || o.hidden || o.jailed || o.money < 8 || o.faction !== s.faction) continue;
      const d = Math.sqrt(dist2(s.x, s.z, o.x, o.z)); if (d > 55) continue;
      const sc = o.money / 10 - d / 6 - s.affinity(o.id) / 10 + (o.sleeping ? 3 : 0) + this.e.rng.next() * 2;
      if (sc > bs) { bs = sc; best = o; }
    }
    return best;
  }
  shopTarget(s) {
    let best = null, bs = -Infinity;
    for (const b of this.e.buildings) {
      if (b.state !== 'operational' || !b.isBusiness || b.faction !== s.faction) continue;
      const val = b.stockValue() + b.money * 0.5; if (val < 15) continue;
      const d = Math.sqrt(dist2(s.x, s.z, b.door.x, b.door.z));
      const sc = val / 20 - d / 8 + (b.ownerId != null ? -s.affinity(b.ownerId) / 15 : 0) + this.e.rng.next() * 2;
      if (sc > bs) { bs = sc; best = b; }
    }
    return best;
  }
  // ---- plan üretimi ----
  build(s, key, ctx) {
    const e = this.e;
    switch (key) {
      case 'steal': {
        const v = this.victim(s); if (!v) return null;
        s.cooldown.crime = e.time + 480 + e.rng.int(0, 360);
        return { plan: [{ t: 'steal', p: v.id }], obj: `${ek(v.first, 'gen')} kesesini çalmaya çalışıyor`, reason: `Gizlice ${ek(v.label, 'dat')} yaklaşıyor — ${fmtMoney(v.money)} taşıdığını biliyor.` };
      }
      case 'rob': {
        const b = this.shopTarget(s); if (!b) return null;
        s.cooldown.crime = e.time + 900;
        return { plan: [{ t: 'move', x: b.door.x, z: b.door.z }, { t: 'rob', b: b.id }], obj: `${bek(b.name, 'acc')} soymaya gidiyor`, reason: `Gece vakti ${b.name} korumasız; stok ve kasa değerli.` };
      }
      case 'assault': {
        const o = ctx.enemy; if (!o) return null;
        s.cooldown.crime = e.time + 600;
        return { plan: [{ t: 'assault', p: o.id }], obj: `${ek(o.first, 'dat')} saldırıyor`, reason: `${ek(o.label, 'dat')} karşı kin besliyor.` };
      }
      case 'charity': {
        const o = ctx.needy; if (!o) return null;
        s.cooldown.good = e.time + 240;
        const amt = r2(Math.min(s.money * 0.15, 6 + s.morality / 10));
        return { plan: [{ t: 'give', p: o.id, amt }], obj: `${ek(o.first, 'dat')} sadaka veriyor`, reason: `${o.label} beş parasız (${fmtMoney(o.money)}); ${fmtMoney(amt)} bağışlayacak.` };
      }
      case 'feed': {
        const o = ctx.hungry; if (!o) return null;
        s.cooldown.good = e.time + 200;
        return { plan: [{ t: 'feed', p: o.id }], obj: `${ek(o.first, 'dat')} yiyecek götürüyor`, reason: `${o.label} çok aç (açlık ${Math.round(o.hunger)}).` };
      }
      case 'volunteer': {
        const b = ctx.volSite; if (!b) return null;
        s.cooldown.good = e.time + 300;
        const p = b.perimeter(s.id);
        return { plan: [{ t: 'move', x: p.x, z: p.z }, { t: 'build', b: b.id, dur: 60, volunteer: true }], obj: `${bek(b.name, 'dat')} gönüllü yardım`, reason: 'Karşılık beklemeden komşusunun evini inşa ediyor.' };
      }
      case 'donate': {
        s.cooldown.good = e.time + DAY;
        const amt = r2(Math.min(s.money * 0.12, 60));
        const C0 = e.centerOf(s);
        return { plan: [{ t: 'move', x: C0.x + 2, z: C0.z + 2 }, { t: 'donate', amt }], obj: 'Hazineye bağış yapıyor', reason: `${fmtMoney(amt)} bağışla yoksul yardımını destekleyecek.` };
      }
    }
    return null;
  }
  // ---- tanıklar ve adalet ----
  witnesses(s, x, z, r = 13) {
    const out = [];
    for (const o of this.e.sims) { if (o === s || o.hidden || o.sleeping || o.jailed) continue; if (dist2(o.x, o.z, x, z) < r * r) out.push(o); }
    return out;
  }
  // Suçun ardından tanıklar ihbar eder mi?
  judge(s, crimeText, x, z, victimSim, loot) {
    const e = this.e, C = this.cfg, W = this.witnesses(s, x, z);
    let reported = null;
    for (const w of W) {
      if (!e.rng.chance(0.45)) continue; // fark etmedi
      const p = (0.1 + Math.max(0, w.morality) / 220 + (w.moralTrait === 'honest' ? 0.2 : 0) - (w.morality < -30 ? 0.12 : 0)) * C.justice;
      if (e.rng.chance(p)) { reported = w; break; }
    }
    if (W.length) s.repute(-4 - W.length);
    if (!reported && !e.rng.chance(0.04 * C.justice)) return false;
    // yakalandı: ceza + pranga
    s.caught++; this.count('caught');
    const fine = r2(Math.min(s.money, 15 + loot * 1.5));
    if (fine > 0) { e.economy.transfer(s, e.economy.treasuryOf(s.faction), fine); e.economy.finesTotal += fine; }
    if (victimSim && loot > 0 && e.economy.treasuryOf(s.faction).money > loot) { e.economy.transfer(e.economy.treasuryOf(s.faction), victimSim, Math.min(loot, fine || loot)); }
    s.repute(-22);
    const hrs = Math.round(C.jailHours * (1 + s.caught * 0.3));
    s.jailUntil = e.time + hrs * 60;
    e.ai.abort(s);
    s.plan = [{ t: 'jailed' }]; s.action = 'jailed'; s.objective = 'Prangada cezasını çekiyor'; s.reason = `${crimeText} yüzünden ${hrs} saat pranga cezası aldı.`;
    if (reported) { reported.repute(4); reported.moralEvent(0.5); s.befriend(reported.id, -25); }
    const txt = `⚖️ ${s.label} yakalandı${reported ? ` (${reported.label} ihbar etti)` : ''}: ${crimeText}. Ceza ${fmtMoney(fine)} ve ${hrs} saat pranga.`;
    this.record('crime', s, txt, null, null, 'caught');
    s.think(`Yakalandım! ${fmtMoney(fine)} ceza ödedim ve prangaya vuruldum.`);
    return true;
  }
  // ---- adım yürütme (AgentAI.runStep içinden) ----
  runStep(s, st, RUN, DONE, FAIL) {
    const e = this.e;
    const approach = (o, near = 1.4, maxWalk = 70) => {
      const d = Math.hypot(o.x - s.x, o.z - s.z);
      if (d <= near) return true;
      if (d > 70) return null;
      const sp = 1.25 * s.speedMul * (st.sneak ? 0.8 : 1), dx = o.x - s.x, dz = o.z - s.z, mv = Math.min(sp, d - near + 0.1);
      const nx = s.x + dx / d * mv, nz = s.z + dz / d * mv;
      s.x = nx; s.z = nz; s.heading = Math.atan2(dx, dz); s.moving = true; s.anim = st.sneak ? 'sneak' : 'walk';
      st.walk = (st.walk || 0) + 1; return st.walk > maxWalk ? null : false;
    };
    switch (st.t) {
      case 'steal': {
        const v = e.simById(st.p); if (!v || v.hidden || v.jailed) return FAIL;
        st.sneak = true;
        if (!st.at) { const r = approach(v, 1.3); if (r === null) return FAIL; if (!r) return RUN; st.at = true; st.k = 0; }
        s.anim = 'steal'; s.face = { x: v.x, z: v.z }; st.k++;
        if (st.k < 6) return RUN;
        // kapma girişimi
        const notice = (v.sleeping ? 0.05 : 0.25) + (v.morality > 30 ? 0.05 : 0);
        if (e.rng.chance(notice)) {
          v.befriend(s.id, -20); s.repute(-8);
          const txt = `🚨 ${v.label}, kesesini çalmaya çalışan ${ek(s.label, 'acc')} suçüstü yakaladı!`;
          this.record('crime', s, txt, s.x, s.z); this.count('crime'); s.crimes++;
          this.judge(s, 'yankesicilik girişimi', s.x, s.z, v, 0); return DONE;
        }
        const amt = r2(Math.min(v.money, Math.max(3, v.money * e.rng.range(0.15, 0.4))));
        e.economy.transfer(v, s, amt); e.economy.stolenTotal += amt; this.count('stolen', amt);
        s.crimes++; this.count('crime'); v.victimOf++;
        v.befriend(s.id, -15); v.moralEvent(-1.2, `${s.first} kesemi çaldı.`); s.moralEvent(-0.8);
        s.think(`${ek(v.first, 'gen')} kesesinden ${fmtMoney(amt)} aşırdım.`);
        v.think(`Kesemden ${fmtMoney(amt)} çalındı!`);
        const txt = `🗝️ ${s.label}, ${ek(v.label, 'gen')} kesesinden ${fmtMoney(amt)} çaldı.`;
        this.record('crime', s, txt, s.x, s.z, 'theft');
        this.judge(s, `${fmtMoney(amt)} hırsızlık`, s.x, s.z, v, amt);
        return DONE;
      }
      case 'rob': {
        const b = e.buildingById.get(st.b); if (!b || b.state !== 'operational') return FAIL;
        if (!st.started) { st.started = true; st.k = 0; }
        s.anim = 'steal'; s.face = { x: b.cx, z: b.cz }; st.k++;
        if (st.k < 20) return RUN;
        let loot = 0; const taken = [];
        const goods = Object.keys(b.inv).filter(g => b.inv[g] > 0).sort((a, c) => GOODS[c].base - GOODS[a].base);
        for (const g of goods.slice(0, 2)) { const q = Math.min(b.inv[g], Math.max(1, Math.floor(10 / GOODS[g].base))); InventorySystem.take(b.inv, g, q); InventorySystem.add(s.inv, g, q); loot += q * GOODS[g].base; taken.push(q + ' ' + gname(g)); }
        const cash = r2(Math.min(b.money * 0.2, 25)); if (cash > 0) { e.economy.transfer(b, s, cash); loot += cash; }
        if (!loot) return FAIL;
        b.robbedTimes++; b.note(`Soyuldu: ${taken.join(', ')}${cash ? ' + ' + fmtMoney(cash) : ''}`);
        e.economy.stolenTotal += loot; this.count('stolen', loot); this.count('crime'); s.crimes++;
        if (b.owner) { b.owner.befriend(s.id, -10); b.owner.moralEvent(-1, `${b.name} soyuldu.`); }
        s.moralEvent(-1.2);
        const txt = `🌙 ${s.label} gece ${bek(b.name, 'acc')} soydu: ${taken.join(', ') || '—'}${cash ? ' ve ' + fmtMoney(cash) : ''}.`;
        this.record('crime', s, txt, b.door.x, b.door.z, 'robbery');
        s.think(`${b.name} soygunu başarılı (≈${fmtMoney(loot)}).`);
        this.judge(s, `${b.name} soygunu`, b.door.x, b.door.z, b.owner, cash);
        return DONE;
      }
      case 'assault': {
        const v = e.simById(st.p); if (!v || v.hidden || v.jailed) return FAIL;
        if (!st.at) { const r = approach(v, 1.2); if (r === null) return FAIL; if (!r) return RUN; st.at = true; st.k = 0; }
        s.anim = 'fight'; s.face = { x: v.x, z: v.z }; st.k++;
        if (st.k === 1 && !v.plan[0]?.passive) { e.ai.abort(v); v.plan = [{ t: 'idle', dur: 14, anim: 'hurt', face: { x: s.x, z: s.z } }]; v.action = 'idle'; v.objective = 'Saldırıya uğradı'; v.reason = `${s.label} saldırdı!`; }
        if (st.k < 12) return RUN;
        v.energy = Math.max(0, v.energy - 25); v.social = Math.max(0, v.social - 20); v.victimOf++;
        v.befriend(s.id, -30); s.befriend(v.id, -10); v.moralEvent(-1.5, `${s.first} bana saldırdı.`); s.moralEvent(-1.5);
        s.crimes++; this.count('crime');
        const txt = `👊 ${s.label}, ${ek(v.label, 'dat')} saldırdı ve yaraladı.`;
        this.record('crime', s, txt, s.x, s.z, 'assault');
        this.judge(s, 'saldırı', s.x, s.z, null, 10);
        return DONE;
      }
      case 'give': {
        const v = e.simById(st.p); if (!v || v.hidden || v.jailed) return FAIL;
        if (!st.at) { const r = approach(v, 1.4); if (r === null) return FAIL; if (!r) return RUN; st.at = true; st.k = 0; }
        s.anim = 'give'; s.face = { x: v.x, z: v.z }; st.k++;
        if (st.k < 8) return RUN;
        const amt = r2(Math.min(st.amt, s.money - 10)); if (amt < 1) return FAIL;
        e.economy.transfer(s, v, amt); e.economy.charityTotal += amt; this.count('given', amt); this.count('good'); s.goodDeeds++; v.helpedBy++;
        v.befriend(s.id, 15); s.befriend(v.id, 5); v.moralEvent(2, `${s.first} bana ${fmtMoney(amt)} sadaka verdi.`); s.moralEvent(0.6); s.repute(3);
        s.social = Math.min(100, s.social + 8);
        const txt = `🤲 ${s.label}, yoksul ${ek(v.label, 'dat')} ${fmtMoney(amt)} bağışladı.`;
        this.record('good', s, txt, s.x, s.z);
        s.think(`${ek(v.first, 'dat')} ${fmtMoney(amt)} verdim; içim rahatladı.`);
        return DONE;
      }
      case 'feed': {
        const v = e.simById(st.p); if (!v || v.hidden || v.jailed) return FAIL;
        if (!st.at) { const r = approach(v, 1.4); if (r === null) return FAIL; if (!r) return RUN; st.at = true; st.k = 0; }
        s.anim = 'give'; s.face = { x: v.x, z: v.z }; st.k++;
        if (st.k < 8) return RUN;
        const g = (s.inv.bread || 0) > 0 ? 'bread' : (s.inv.berries || 0) > 0 ? 'berries' : null; if (!g) return FAIL;
        const q = g === 'bread' ? 1 : Math.min(3, s.inv.berries);
        InventorySystem.take(s.inv, g, q); InventorySystem.add(v.inv, g, q);
        this.count('good'); s.goodDeeds++; v.helpedBy++;
        v.befriend(s.id, 18); v.moralEvent(2.5, `${s.first} açken beni doyurdu.`); s.moralEvent(0.8); s.repute(4);
        const txt = `🍞 ${s.label}, aç kalan ${ek(v.label, 'dat')} ${q} ${gname(g)} verdi.`;
        this.record('good', s, txt, s.x, s.z);
        return DONE;
      }
      case 'donate': {
        const amt = r2(Math.min(st.amt, s.money - 40)); if (amt < 5) return FAIL;
        e.economy.transfer(s, e.economy.treasuryOf(s.faction), amt); e.economy.charityTotal += amt; this.count('given', amt); this.count('good'); s.goodDeeds++;
        s.moralEvent(0.5); s.repute(5);
        const txt = `🏛️ ${s.label} hazineye ${fmtMoney(amt)} bağışladı.`;
        this.record('good', s, txt, s.x, s.z);
        st.t = 'idle'; st.dur = 8; st.anim = 'give'; st.k = 0; return RUN;
      }
      case 'jailed': {
        const W = { tc: e.centerOf(s) }, px = W.tc.x + 4.5, pz = W.tc.z - 3.5;
        if (Math.hypot(s.x - px, s.z - pz) > 0.3) { s.x = px + (s.id % 3) * 0.9 - 0.9; s.z = pz; }
        s.anim = 'jailed'; s.face = { x: W.tc.x, z: W.tc.z }; s.heading = Math.atan2(W.tc.x - s.x, W.tc.z - s.z);
        s.social = Math.max(0, s.social - 0.02);
        if (e.time >= s.jailUntil) {
          // ıslah ya da sertleşme
          const reform = e.rng.chance(clamp(0.2 + e.cfg.moral.justice * 0.12 - s.caught * 0.05 + (s.morality > -40 ? 0.1 : 0), 0.05, 0.85));
          s.moralEvent(reform ? 5 : -3, reform ? 'Pranga cezası bana ders oldu.' : 'Pranga beni daha da öfkelendirdi.');
          const txt = `🔓 ${s.label} prangadan salıverildi — ${reform ? 'pişman görünüyor' : 'gözlerinde intikam var'}.`;
          this.record(reform ? 'good' : 'crime', s, txt, null, null, 'release');
          return DONE;
        }
        return RUN;
      }
    }
    return FAIL;
  }
  // ---- sosyal bulaşma (sohbet sırasında ahlak birbirine yaklaşır) ----
  contagion(a, b) {
    const k = this.cfg.contagion * 0.0005;
    if (k <= 0) return;
    const d = b.morality - a.morality;
    a.morality = clamp(a.morality + d * k, -100, 100);
  }
  // ---- günlük ahlaki kayma: koşullar karakteri şekillendirir ----
  daily() {
    const e = this.e, C = this.cfg;
    for (const s of e.sims) {
      let d = 0; const why = [];
      if (s.starveMin > 300) { d -= 2.5; why.push('açlık'); }
      else if (s.hunger > 55) d += 0.12;
      if (s.homeId == null && e.day > 2) { d -= 0.8; why.push('evsizlik'); }
      if (s.employerId == null && !s.owned.length && e.day > 2) { d -= 0.6; why.push('işsizlik'); }
      else d += 0.15;
      if (s.money > 150) d += 0.08;
      // özelliğin çekim noktasına yavaş geri dönüş
      const anchor = MORAL_TRAITS[s.moralTrait].bias * 1.6;
      d += (anchor - s.morality) * 0.04;
      // çevre etkisi: kasabanın ortalama ahlakı
      if (d) s.moralEvent(d, why.length && d < -1 ? `Zor günler: ${why.join(', ')}.` : null);
      // itibar yavaşça düzelir
      s.repute((50 + s.morality * 0.25 - s.reputation) * 0.03);
    }
    const counts = {}; for (const a of ALIGN) counts[a.key] = 0;
    let sum = 0; for (const s of e.sims) { counts[alignOf(s.morality).key]++; sum += s.morality; }
    this.history.push({ day: e.day - 1, ...this.today, avg: e.sims.length ? sum / e.sims.length : 0, counts });
    if (this.history.length > 60) this.history.shift();
    if (this.today.crime + this.today.good > 0) e.log.log(this.today.crime > this.today.good ? 'crime' : 'good', `📜 Dünün ahlak bilançosu: ${this.today.good} iyilik, ${this.today.crime} suç (${this.today.caught} yakalanan), çalınan ${fmtMoney(this.today.stolen)}, bağış ${fmtMoney(this.today.given)}.`);
    this.today = { crime: 0, good: 0, caught: 0, stolen: 0, given: 0 };
  }
  snapshot() {
    const counts = {}; for (const a of ALIGN) counts[a.key] = 0;
    let sum = 0, rep = 0; for (const s of this.e.sims) { counts[alignOf(s.morality).key]++; sum += s.morality; rep += s.reputation; }
    const n = Math.max(1, this.e.sims.length);
    return { counts, avg: sum / n, rep: rep / n };
  }
}
