// =====================================================================
// İZLEME MERKEZİ — KPI'lar, zaman serileri, ahlak analizi, sıralanabilir
// Sim/İşletme tabloları ve filtrelenebilir olay günlüğü
// =====================================================================
import { DAY, GOODS, GOOD_KEYS, BTYPES, KIND_DEF, ALIGN, MORAL_TRAITS, MORAL_KEYS, SEASONS, alignOf, fmtMoney, fmtTime, pad3, PERS_TR, roleTr } from '../core/constants.js';
import { WEATHER_TR, WEATHER_ICON } from '../sim/engine.js';
import { DIPLO_TR } from '../sim/war.js';
import { BRAINS, BRAIN_KEYS } from '../ai/brains.js';
import { ChartKit, VIZ } from './charts.js';

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const num = v => Math.round(v).toLocaleString('tr-TR');
const dayLabel = s => `G${Math.floor(s.t / DAY) + 1} ${fmtTime(s.t)}`;
const ACTION_TR = { sleep: 'Uyuyor', rest: 'Dinleniyor', eat: 'Yiyor', buyFood: 'Yiyecek alıyor', forage: 'Topluyor', work: 'Çalışıyor', manageSite: 'Şantiye yönetiyor', ownerWork: 'İşletmesinde', buildHouse: 'Ev yapıyor',
  findJob: 'İş arıyor', play: '🧸 Oynuyor', follow: '👣 Ailesinin yanında', raid: '📯 Baskında', defend: '🛡️ Savunmada', sickRest: '🤒 Hasta yatağında', gather: 'Hammadde topluyor', sell: 'Satıyor', found: 'İşletme kuruyor', invest: 'Yatırım yapıyor', firewood: 'Odun getiriyor', inject: 'Sermaye aktarıyor', rent: 'Kiralıyor', rental: 'Kiralık ev yapıyor',
  foundHouse: 'Arsa alıyor', socialize: 'Sohbet ediyor', learn: 'Çıraklık', idle: 'Boşta', steal: '🗝️ Çalıyor', rob: '🌙 Soyuyor', assault: '👊 Saldırıyor', charity: '🤲 Sadaka', feed: '🍞 Doyuruyor', volunteer: '🔨 Gönüllü', donate: '🏛️ Bağış', jailed: '⛓️ Prangada' };
export const actionTr = a => ACTION_TR[a] || a;
const STATE_TR = { construction: 'İnşaatta', operational: 'Faal', abandoned: 'Kapalı' };

export class Monitor {
  constructor(engine, ui) {
    this.e = engine; this.ui = ui; this.root = document.getElementById('monitor'); this.open = false; this.tab = 'overview';
    this.ck = new ChartKit(); this.priceGood = 'bread';
    this.simSort = { k: 'money', dir: -1 }; this.bizSort = { k: 'profit', dir: -1 }; this.simAlign = 'all'; this.evCat = 'all';
    const $ = s => this.root.querySelector(s);
    this.$ = $;
    $('#mtabs').addEventListener('click', ev => { const b = ev.target.closest('[data-m]'); if (!b) return; this.setTab(b.dataset.m); });
    $('#monClose').addEventListener('click', () => this.setOpen(false));
    const sel = $('#priceSel'); sel.innerHTML = GOOD_KEYS.map(g => `<option value="${g}">${GOODS[g].name}</option>`).join(''); sel.value = 'bread';
    sel.addEventListener('change', () => { this.priceGood = sel.value; this.draw(); });
    $('#brainLegend').innerHTML = BRAIN_KEYS.map(k => `<span><i style="background:${BRAINS[k].color}"></i>${BRAINS[k].name}</span>`).join('');
    $('#alignLegend').innerHTML = ALIGN.map(a => `<span><i style="background:${a.color}"></i>${a.name}</span>`).join('');
    $('#simFilter').innerHTML = [['all', 'Tümü'], ...BRAIN_KEYS.map(k => ['brain:' + k, '🧠 ' + BRAINS[k].short]), ['human', '🛡️ İnsan'], ['orc', '🪓 Ork'], ['child', '🧒 Çocuk'], ['elder', '👴 Yaşlı'], ['sick', '🤒 Hasta'], ...ALIGN.map(a => [a.key, a.name]), ['jailed', '⛓️ Prangada'], ['homeless', 'Evsiz'], ['unemployed', 'İşsiz']].map(([k, n]) => `<button data-f="${k}" class="${k === 'all' ? 'on' : ''}">${n}</button>`).join('');
    $('#simFilter').addEventListener('click', ev => { const b = ev.target.closest('[data-f]'); if (!b) return; this.simAlign = b.dataset.f; $('#simFilter').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); this.renderSims(); });
    $('#evFilter').innerHTML = [['all', 'Tümü'], ['good', 'İyilik'], ['crime', 'Suç'], ['econ', 'Ekonomi'], ['build', 'İnşaat'], ['work', 'İş'], ['life', 'Yaşam'], ['war', '⚔️ Savaş'], ['death', '💀 Ölüm'], ['trade', 'Ticaret']].map(([k, n]) => `<button data-c="${k}" class="${k === 'all' ? 'on' : ''}">${n}</button>`).join('');
    $('#evFilter').addEventListener('click', ev => { const b = ev.target.closest('[data-c]'); if (!b) return; this.evCat = b.dataset.c; $('#evFilter').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); this.renderEvents(); });
    for (const id of ['#simSearch', '#bizSearch', '#evSearch']) $(id).addEventListener('input', () => this.renderTab());
    $('#simTable').addEventListener('click', ev => {
      const th = ev.target.closest('th[data-k]'); if (th) { const k = th.dataset.k; this.simSort = { k, dir: this.simSort.k === k ? -this.simSort.dir : -1 }; this.renderSims(); return; }
      const tr = ev.target.closest('tr[data-id]'); if (tr) { this.ui.select({ type: 'sim', id: +tr.dataset.id }); this.ui.focusSel(); this.setOpen(false); }
    });
    $('#bizTable').addEventListener('click', ev => {
      const th = ev.target.closest('th[data-k]'); if (th) { const k = th.dataset.k; this.bizSort = { k, dir: this.bizSort.k === k ? -this.bizSort.dir : -1 }; this.renderBiz(); return; }
      const tr = ev.target.closest('tr[data-id]'); if (tr) { this.ui.select({ type: 'building', id: +tr.dataset.id }); this.ui.focusSel(); this.setOpen(false); }
    });
    this.root.addEventListener('click', ev => { const a = ev.target.closest('[data-sim]'); if (a && this.root.contains(a)) this.setOpen(false); });
  }
  setOpen(v) { this.open = v; this.root.classList.toggle('show', v); if (v) this.renderTab(); else this.ck.tip(null); }
  setTab(t) { this.tab = t; this.$('#mtabs').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.m === t)); this.root.querySelectorAll('.mpane').forEach(p => p.classList.toggle('on', p.dataset.p === t)); this.ck.tip(null); this.renderTab(); }
  frame() { if (this.open) this.renderTab(true); }
  renderTab(periodic) {
    const e = this.e, st = e.stats[e.stats.length - 1];
    this.$('#monSub').textContent = `${e.day}. gün ${fmtTime(e.time)} · ${SEASONS[e.season]} · ${WEATHER_ICON[e.weather.kind]} ${WEATHER_TR[e.weather.kind]} · ${e.stats.length} saatlik örnek`;
    if (this.tab === 'overview' || this.tab === 'economy' || this.tab === 'moral' || this.tab === 'ai') this.draw();
    if (this.tab === 'sims') this.renderSims();
    if (this.tab === 'biz') this.renderBiz();
    if (this.tab === 'events') this.renderEvents(periodic);
  }
  draw() {
    const e = this.e, S = e.stats.slice(-24 * 14), ck = this.ck;
    const L = (id, series, fmt, opt) => { const c = this.$('#' + id); ck.bind(c, () => ck.line(c, S, series, dayLabel, fmt, opt)); ck.line(c, S, series, dayLabel, fmt, opt); };
    const H = (id, fn) => { const c = this.$('#' + id); ck.bind(c, () => fn(c)); fn(c); };
    const n0 = v => num(v);
    if (this.tab === 'overview') {
      this.kpis();
      L('chPop', [{ name: 'İnsanlar', v: s => s.humans ?? s.pop, col: VIZ.s1 }, { name: 'Orklar', v: s => s.orcs ?? 0, col: VIZ.s2 }], n0);
      L('chBirth', [{ name: 'Doğum', v: s => s.births ?? 0, col: VIZ.s1 }, { name: 'Ölüm', v: s => s.deaths ?? 0, col: VIZ.s2 }], n0);
      H('chAge', c => { const bands = [[0, 3, 'Bebek'], [3, 13, 'Çocuk'], [13, 16, 'Genç'], [16, 30, '16–29'], [30, 45, '30–44'], [45, 60, '45–59'], [60, 70, '60–69'], [70, 200, '70+']]; ck.columns(c, bands.map(([a, b, l]) => ({ label: `${l} yaş`, short: l, v: e.sims.filter(s => s.age >= a && s.age < b).length, col: a >= 60 ? VIZ.s2 : a < 16 ? VIZ.s3 : VIZ.s1 })), n0, { what: 'Kişi' }); });
      L('chRel', [{ name: 'İlişki', v: s => s.rel ?? 0, col: VIZ.s1 }], v => v.toFixed(0), { min: -100, max: 100, zero: true });
      L('chHealth', [{ name: 'Hasta', v: s => s.sick ?? 0, col: VIZ.s1 }, { name: 'Ceset', v: s => s.corpses ?? 0, col: VIZ.s2 }, { name: 'Ölüm', v: s => s.deaths ?? 0, col: VIZ.s3 }], n0);
      L('chEmp', [{ name: 'Ücretli', v: s => s.employed, col: VIZ.s1 }, { name: 'Sahip', v: s => s.owners, col: VIZ.s2 }, { name: 'İşsiz', v: s => s.unemployed, col: VIZ.s3 }], n0);
      L('chMoralAvg', [{ name: 'Ahlak', v: s => s.moral ?? 0, col: VIZ.s1 }, { name: 'İtibar', v: s => s.rep ?? 50, col: VIZ.s2 }], v => v.toFixed(0), { min: -20, max: 100, zero: true });
      L('chNeeds', [{ name: 'Tokluk', v: s => s.avgHunger, col: VIZ.s1 }, { name: 'Enerji', v: s => s.avgEnergy ?? 0, col: VIZ.s2 }], n0, { min: 0, max: 100 });
      H('chDaily', c => ck.grouped(c, e.morality.history.slice(-21).map(h => ({ label: `G${h.day}`, title: `${h.day}. gün`, vals: [h.good, h.crime, h.caught] })), [{ name: 'İyilik', col: VIZ.s1 }, { name: 'Suç', col: VIZ.s2 }, { name: 'Yakalanan', col: VIZ.s3 }], n0));
      L('chVol', [{ name: 'Hacim', v: s => s.volume ?? 0, col: VIZ.s1 }], v => fmtMoney(v));
    }
    if (this.tab === 'economy') {
      L('chMoney', [{ name: 'Sim\'ler', v: s => s.money.sims, col: VIZ.s1 }, { name: 'İşletmeler', v: s => s.money.biz, col: VIZ.s2 }, { name: 'Hazine', v: s => s.money.treasury, col: VIZ.s3 }], v => fmtMoney(v));
      L('chPrice', [{ name: GOODS[this.priceGood].name, v: s => s.prices[this.priceGood], col: VIZ.s1 }], v => fmtMoney(v));
      L('chGini', [{ name: 'Gini', v: s => s.gini ?? 0, col: VIZ.s1 }], v => v.toFixed(2), { min: 0, max: 1 });
      H('chWealth', c => {
        const edges = [0, 5, 10, 20, 35, 50, 75, 100, 150, 200, 300, 500, Infinity], bins = edges.slice(0, -1).map((a, i) => ({ a, b: edges[i + 1], v: 0 }));
        for (const s of e.sims) { const b = bins.find(x => s.money >= x.a && s.money < x.b); if (b) b.v++; }
        ck.columns(c, bins.map(b => ({ label: b.b === Infinity ? `${b.a}+ akçe` : `${b.a}–${b.b} akçe`, short: b.b === Infinity ? `${b.a}+` : `${b.a}`, v: b.v, col: VIZ.s1 })), n0, { what: 'Sim' });
      });
      H('chProfit', c => ck.hbars(c, e.buildings.filter(b => b.isBusiness && b.state === 'operational').map(b => ({ label: b.name, v: b.profitYesterday, sub: `kasa ${fmtMoney(b.money)} · bugün ${fmtMoney(b.revenueToday - b.costToday)}` })).sort((a, b) => b.v - a.v).slice(0, 14), v => (v >= 0 ? '+' : '') + fmtMoney(v), true, 'Henüz faal işletme yok.', ' dünkü kâr'));
      H('chProd', c => { const y = e.economy.producedYesterday, t = e.economy.producedToday; ck.hbars(c, GOOD_KEYS.map(g => ({ label: GOODS[g].name, v: (y[g] || 0), sub: `bugün şimdiye kadar ${t[g] || 0} · toplam ${e.economy.producedTotal[g] || 0}` })), v => num(v), false, '', ' dün üretildi'); });
    }
    if (this.tab === 'ai') {
      const st = e.brains.stats(), br = e.brains;
      this.setHtml('#aikpis', BRAIN_KEYS.map(k => this.kpiTile(`<span class="sw" style="background:${BRAINS[k].color}"></span> ${BRAINS[k].name}`, st[k].n, `${BRAINS[k].learn} · iyilik ${st[k].wb.toFixed(2)}`)).join(''));
      L('chBrainWb', BRAIN_KEYS.map(k => ({ name: BRAINS[k].short, v: s => s.brains?.[k]?.wb ?? 0, col: BRAINS[k].color })), v => v.toFixed(2));
      H('chBrainMoney', c => ck.hbars(c, BRAIN_KEYS.map(k => ({ label: BRAINS[k].name, v: st[k].wealth, col: BRAINS[k].color, sub: `${st[k].n} yetişkin` })), v => fmtMoney(v), false, '', ' ortalama'));
      const row = (k, o) => `<tr><td><span class="pill" style="background:${BRAINS[k].color}">${BRAINS[k].short}</span> ${BRAINS[k].name}</td><td class="num">${o.n}</td><td class="num">${o.wb.toFixed(3)}</td><td class="num">${fmtMoney(o.wealth)}</td><td class="num">${fmtMoney(o.money)}</td><td class="num">${Math.round(o.hunger)}</td><td class="num">%${Math.round(o.employed * 100)}</td><td class="num">%${Math.round(o.homed * 100)}</td><td class="num">${o.deaths}</td><td class="num">${(o.kids).toFixed(2)}</td><td class="num">${o.reward ? o.reward.toFixed(2) : '—'}</td></tr>`;
      this.setHtml('#brainTable', `<table class="dt"><thead><tr><th>Beyin</th><th>Yetişkin</th><th>İyilik hâli</th><th>Net servet</th><th>Nakit</th><th>Tokluk</th><th>İstihdam</th><th>Evli/evde</th><th>Ölüm</th><th>Çocuk/kişi</th><th>Ödül top.</th></tr></thead><tbody>${BRAIN_KEYS.map(k => row(k, st[k])).join('')}</tbody></table><p class="muted small">İyilik hâli = tokluk, enerji, barınma, sosyal, para, can, iş ve evin ağırlıklı toplamı (öğrenen beyinlerin ödülü bunun değişimidir).</p>`);
      // doğal seçilim: soyların nüfusu (günlük kayıt), pay, doğum/ölüm, nesil
      const ev = br.evo, cen = br.census(), F = br.founders || cen.n, tot = Math.max(1, cen.total);
      const evS = ev.length ? [...ev, { day: e.day, n: cen.n }] : [];
      { const c = this.$('#chEvo'), draw = () => ck.line(c, evS, BRAIN_KEYS.map(k => ({ name: BRAINS[k].short, v: s => s.n[k] || 0, col: BRAINS[k].color })), s => `G${s.day}`, n0); ck.bind(c, draw); draw(); }
      H('chEvoShare', c => ck.hbars(c, BRAIN_KEYS.map(k => ({ label: BRAINS[k].name, v: cen.n[k] / tot * 100, col: BRAINS[k].color, sub: `${cen.n[k]} kişi · kurucu ${F[k]}` })).sort((a, b) => b.v - a.v), v => '%' + v.toFixed(1), false, '', ''));
      const alive = BRAIN_KEYS.filter(k => cen.n[k] > 0), lead = [...BRAIN_KEYS].sort((a, b) => cen.n[b] - cen.n[a])[0];
      const evoRow = k => { const ch = F[k] ? cen.n[k] / F[k] : 0, ext = br.extinct[k];
        return `<tr><td><span class="pill" style="background:${BRAINS[k].color}">${BRAINS[k].short}</span> ${BRAINS[k].name}</td><td class="num">${F[k]}</td><td class="num">${cen.n[k]}</td><td class="num">%${(cen.n[k] / tot * 100).toFixed(1)}</td><td class="num">${F[k] ? '×' + ch.toFixed(2) : '—'}</td><td class="num">${br.births[k]}</td><td class="num">${br.deaths[k]}</td><td class="num">${cen.maxGen[k]}</td><td class="num">${cen.gen[k].toFixed(2)}</td><td>${cen.n[k] === 0 ? (ext != null ? `☠️ ${ext}. günde tükendi` : '—') : k === lead ? '🏆 önde' : ''}</td></tr>`; };
      this.setHtml('#evoTable', `<table class="dt"><thead><tr><th>Beyin</th><th>Kurucu</th><th>Şimdi</th><th>Pay</th><th>Değişim</th><th>Doğum</th><th>Ölüm</th><th>En ileri nesil</th><th>Ort. nesil</th><th>Durum</th></tr></thead><tbody>${[...BRAIN_KEYS].sort((a, b) => cen.n[b] - cen.n[a]).map(evoRow).join('')}</tbody></table>` +
        `<p class="muted small">Kalıtım olasılığı %${Math.round((e.cfg.ai.inherit ?? 1) * 100)} · mutasyon ${br.mutations} · ${e.day}. gün. Ada izole olduğundan (göç kapalıyken) nüfus yalnızca doğumla yenilenir; bir soy tükenirse mutasyon dışında geri gelmez. Uzun deneyler için: <code>node tools/evolve_brains.mjs</code>.</p>`);
      this.setHtml('#evoHead', alive.length === 1 ? `🏆 Tek soy kaldı: <b>${BRAINS[alive[0]].name}</b>. Beyin türü anne ya da babadan çocuğa geçer.` : `Önde: <b style="color:${BRAINS[lead].color}">${BRAINS[lead].name}</b> (%${(cen.n[lead] / tot * 100).toFixed(1)}) · ${alive.length} soy yaşıyor. Beyin türü anne ya da babadan çocuğa geçer; çocuklar dahil, gün gün.`);
      const M = br.modelMeta;
      const mrow = k => { const Mk = br.metas[k]; return `<div class="kv"><span>${BRAINS[k].name} modeli</span><b>${br.models[k] ? '✅ yüklü' : '❌ yok (Utility AI yedeği)'}</b></div>` + (Mk ? `<div class="kv"><span>Eğitim</span><b>${Mk.episodes} bölüm · ${Mk.simDays} sim-günü · ${Mk.updates} güncelleme</b></div><div class="kv"><span>Ödül</span><b>${esc(Mk.reward || 'iyilik hâli değişimi')}</b></div>` : ''); };
      this.setHtml('#brainModels', mrow('ppo') + mrow('ppoWealth') + (M ? `<div class="muted small">${esc(M.algo || '')}</div>` : '') +
        `<div class="kv"><span>Bandit (insan)</span><b>${br.bandits.human.n.reduce((a, b) => a + b, 0)} karar öğrendi</b></div><div class="kv"><span>Bandit (ork)</span><b>${br.bandits.orc.n.reduce((a, b) => a + b, 0)} karar öğrendi</b></div>`);
    }
    if (this.tab === 'moral') {
      this.moralKpis();
      L('chAlign', ALIGN.map(a => ({ name: a.name, v: s => s.align ? s.align[a.key] : 0, col: a.color })), n0);
      H('chMoralHist', c => {
        const bins = []; for (let i = 0; i < 20; i++) bins.push({ lo: -100 + i * 10, v: 0 });
        for (const s of e.sims) bins[Math.min(19, Math.floor((s.morality + 100) / 10))].v++;
        ck.columns(c, bins.map(b => ({ label: `Ahlak ${b.lo} … ${b.lo + 10}`, short: b.lo % 50 === 0 ? String(b.lo) : null, v: b.v, col: alignOf(b.lo + 5).color, sub: alignOf(b.lo + 5).name })), n0, { what: 'Sim' });
      });
      H('chTraits', c => {
        const list = MORAL_KEYS.map(k => { const ss = e.sims.filter(s => s.moralTrait === k); const avg = ss.length ? ss.reduce((a, s) => a + s.morality, 0) / ss.length : 0; return { label: `${MORAL_TRAITS[k].icon} ${MORAL_TRAITS[k].name}`, v: ss.length, col: alignOf(avg).color, sub: `ortalama ahlak ${avg.toFixed(0)} · ${MORAL_TRAITS[k].desc}` }; });
        ck.hbars(c, list, n0, false, '', ' Sim');
      });
      const rankRow = s => `<a data-sim="${s.id}"><span>${esc(s.label)} <small class="muted">${esc(s.profession)}</small></span><b style="color:${s.align.color}">${Math.round(s.morality)}</b></a>`;
      const sorted = [...e.sims].sort((a, b) => b.morality - a.morality);
      this.setHtml('#rankSaints', sorted.slice(0, 12).map(rankRow).join('') || '<i class="muted">—</i>');
      this.setHtml('#rankVillains', sorted.slice(-12).reverse().map(rankRow).join('') || '<i class="muted">—</i>');
      this.setHtml('#moralEvents', [...e.morality.recent].reverse().slice(0, 60).map(r => `<div class="ev ${r.kind}"><time>[G${Math.floor(r.t / DAY) + 1} ${fmtTime(r.t)}]</time> ${esc(r.text)}</div>`).join('') || '<i class="muted">Henüz ahlaki olay yok.</i>');
      const E = e.economy, T = e.morality.totals, jailed = e.sims.filter(s => s.jailed);
      this.setHtml('#justice', `<div class="kv"><span>Toplam suç</span><b>${num(T.crime)}</b></div><div class="kv"><span>Yakalanan</span><b>${num(T.caught)} (%${T.crime ? Math.round(T.caught / T.crime * 100) : 0})</b></div>
        <div class="kv"><span>Toplam iyilik</span><b>${num(T.good)}</b></div><div class="kv"><span>Çalınan</span><b class="neg">${fmtMoney(E.stolenTotal)}</b></div>
        <div class="kv"><span>Bağışlanan</span><b class="pos">${fmtMoney(E.charityTotal)}</b></div><div class="kv"><span>Para cezaları</span><b>${fmtMoney(E.finesTotal)}</b></div>
        <div class="kv"><span>Yoksul yardımı</span><b>${fmtMoney(E.reliefTotal)}</b></div>
        <h3>⛓️ Prangadakiler (${jailed.length})</h3>${jailed.map(s => `<div class="kv"><span><a data-sim="${s.id}">${esc(s.label)}</a></span><b>${Math.ceil((s.jailUntil - e.time) / 60)} sa kaldı</b></div>`).join('') || '<i class="muted">Kimse yok.</i>'}`);
    }
  }
  setHtml(sel, html) { const el = this.$(sel); if (el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; } }
  kpiTile(label, val, sub, trend) { return `<div class="kpi"><label>${label}</label><b>${val}</b><small class="${trend > 0 ? 'up' : trend < 0 ? 'down' : ''}">${sub}</small></div>`; }
  kpis() {
    const e = this.e, c = e.counts(), m = e.economy.breakdown(), S = e.stats, now = S[S.length - 1], dayAgo = S[Math.max(0, S.length - 25)];
    const d = (a, b) => { const v = a - b; return (v > 0 ? '▲ +' : v < 0 ? '▼ ' : '') + (Math.abs(v) < 10 ? v.toFixed(1).replace('.0', '') : Math.round(v)); };
    const ms = e.morality.snapshot();
    this.setHtml('#kpis', [
      this.kpiTile('Nüfus', c.pop, `${c.humans} insan · ${c.orcs} ork · 24 saatte ${d(c.pop, dayAgo.pop)}`, c.pop - dayAgo.pop),
      this.kpiTile('Diplomasi', DIPLO_TR[e.diplo.state], `ilişki ${Math.round(e.diplo.rel)} · ${e.diplo.raids.length} baskın`),
      this.kpiTile('Ölüm', e.health.totalDeaths, `${e.health.buried} gömüldü · ${c.corpses} sokakta · ${c.sick} hasta`, -c.corpses),
      this.kpiTile('İstihdam oranı', '%' + Math.round((c.employed + c.owners) / Math.max(1, c.pop) * 100), `${c.employed} ücretli · ${c.owners} sahip`),
      this.kpiTile('Faal işletme', c.businesses, `${c.sites} inşaat · ${c.houses} ev`),
      this.kpiTile('Para arzı', fmtMoney(m.total), `hazine ${fmtMoney(m.treasury)}`),
      this.kpiTile('Gini katsayısı', (now.gini ?? 0).toFixed(2), `24 saatte ${d((now.gini ?? 0) * 100, (dayAgo.gini ?? 0) * 100)} puan`, -((now.gini ?? 0) - (dayAgo.gini ?? 0))),
      this.kpiTile('Ortalama tokluk', Math.round(now.avgHunger), `evsiz ${c.homeless}`),
      this.kpiTile('Ortalama ahlak', ms.avg.toFixed(1), `itibar ${ms.rep.toFixed(0)}`, ms.avg - (dayAgo.moral ?? ms.avg)),
      this.kpiTile('Bugün', `${e.morality.today.good} / ${e.morality.today.crime}`, 'iyilik / suç', e.morality.today.good - e.morality.today.crime),
    ].join(''));
  }
  moralKpis() {
    const e = this.e, ms = e.morality.snapshot(), n = Math.max(1, e.sims.length);
    this.setHtml('#mkpis', ALIGN.map(a => this.kpiTile(`<span class="sw" style="background:${a.color}"></span> ${a.name}`, ms.counts[a.key], '%' + Math.round(ms.counts[a.key] / n * 100) + ' nüfus')).join('') +
      this.kpiTile('Ortalama ahlak', ms.avg.toFixed(1), `itibar ort. ${ms.rep.toFixed(0)}`));
  }
  table(el, cols, rows, sort, rowAttr) {
    const head = `<thead><tr>${cols.map(c => `<th data-k="${c.k}" class="${sort.k === c.k ? 'sorted' : ''}">${c.n}${sort.k === c.k ? (sort.dir > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('')}</tr></thead>`;
    const body = `<tbody>${rows.map(r => `<tr ${rowAttr(r)}>${cols.map(c => `<td class="${c.num ? 'num' : ''}">${c.f ? c.f(r) : esc(r[c.k])}</td>`).join('')}</tr>`).join('')}</tbody>`;
    const html = head + body; if (el.dataset.h !== html) { const sc = el.parentElement.scrollTop; el.innerHTML = html; el.dataset.h = html; el.parentElement.scrollTop = sc; }
  }
  renderSims() {
    const e = this.e, q = this.$('#simSearch').value.trim().toLocaleLowerCase('tr'), F = this.simAlign;
    let rows = e.sims.map(s => ({ s, id: s.id, name: s.label, prof: s.profession, money: s.money, hunger: s.hunger, energy: s.energy, moral: s.morality, rep: s.reputation, trait: s.moralTrait,
      crimes: s.crimes, good: s.goodDeeds, race: s.faction === 'orc' ? 'Ork' : 'İnsan', age: s.age, brain: s.brain, hp: s.hp, sick: s.sick, act: actionTr(s.action), home: s.homeId != null ? 1 : 0, pers: PERS_TR[s.primary] }));
    rows = rows.filter(r => {
      if (F === 'jailed' && !r.s.jailed) return false; if ((F === 'human' || F === 'orc') && r.s.faction !== F) return false; if (F === 'sick' && r.s.sick <= 0) return false; if (F === 'child' && !r.s.isChild) return false; if (F.startsWith('brain:') && r.s.brain !== F.slice(6)) return false; if (F === 'elder' && !r.s.isElder) return false; if (F === 'homeless' && r.home) return false;
      if (F === 'unemployed' && (r.s.employerId != null || r.s.owned.length)) return false;
      if (ALIGN.some(a => a.key === F) && r.s.align.key !== F) return false;
      if (q && !(`${r.name} ${r.s.name} ${r.prof} ${r.act} ${r.s.objective}`).toLocaleLowerCase('tr').includes(q)) return false; return true;
    });
    const k = this.simSort.k, dir = this.simSort.dir;
    rows.sort((a, b) => (typeof a[k] === 'string' ? a[k].localeCompare(b[k], 'tr') : a[k] - b[k]) * dir);
    this.$('#simCount').textContent = `${rows.length} / ${e.sims.length} Sim`;
    const bar = (v, col) => `<span style="display:inline-block;width:46px;height:6px;border-radius:3px;background:rgba(255,255,255,.08);vertical-align:middle;margin-right:6px"><i style="display:block;height:100%;width:${Math.max(0, Math.min(100, v))}%;background:${col};border-radius:3px"></i></span>${Math.round(v)}`;
    this.table(this.$('#simTable'), [
      { k: 'id', n: '#', num: true, f: r => pad3(r.id) }, { k: 'name', n: 'Ad', f: r => esc(r.s.name) }, { k: 'race', n: 'Irk', f: r => r.s.faction === 'orc' ? '🪓 Ork' : '🛡️ İnsan' }, { k: 'brain', n: 'Beyin', f: r => `<span class="pill" style="background:${(BRAINS[r.brain] || BRAINS.rules).color}">${(BRAINS[r.brain] || BRAINS.rules).short}</span>` }, { k: 'age', n: 'Yaş', num: true, f: r => `${r.s.sex === 'f' ? '♀' : '♂'} ${Math.floor(r.age)}` }, { k: 'prof', n: 'Meslek' }, { k: 'pers', n: 'Kişilik' },
      { k: 'money', n: 'Para', num: true, f: r => fmtMoney(r.money) }, { k: 'hunger', n: 'Tokluk', f: r => bar(r.hunger, r.hunger < 25 ? '#dc3c3d' : VIZ.s1) }, { k: 'energy', n: 'Enerji', f: r => bar(r.energy, VIZ.s3) }, { k: 'hp', n: 'Can', f: r => bar(r.hp, r.hp < 40 ? '#dc3c3d' : '#0aac23') }, { k: 'sick', n: 'Hastalık', num: true, f: r => r.sick > 0 ? `<span style="color:#f18a59">${Math.round(r.sick)}</span>` : '—' },
      { k: 'moral', n: 'Ahlak', num: true, f: r => `<span class="pill" style="background:${r.s.align.color}">${Math.round(r.moral)}</span>` }, { k: 'trait', n: 'Özellik', f: r => `${MORAL_TRAITS[r.trait].icon} ${MORAL_TRAITS[r.trait].name}` },
      { k: 'rep', n: 'İtibar', num: true, f: r => Math.round(r.rep) }, { k: 'crimes', n: 'Suç', num: true }, { k: 'good', n: 'İyilik', num: true }, { k: 'home', n: 'Ev', f: r => r.home ? '🏠' : '—' },
      { k: 'act', n: 'Şu an', f: r => `${esc(r.act)} <small class="muted">${esc(r.s.objective)}</small>` },
    ], rows.slice(0, 400), this.simSort, r => `data-id="${r.id}"`);
  }
  renderBiz() {
    const e = this.e, q = this.$('#bizSearch').value.trim().toLocaleLowerCase('tr');
    let rows = e.buildings.filter(b => b.isBusiness).map(b => { const o = b.owner; return { b, id: b.id, name: b.name, kind: b.def.name, state: STATE_TR[b.state] || b.state, money: b.money, profit: b.profitYesterday, staff: b.filled(), jobs: b.jobs.length, stock: b.stockValue(), owner: o ? o.label : 'Kasaba', om: o ? o.morality : 0, robbed: b.robbedTimes, race: b.faction }; });
    if (q) rows = rows.filter(r => `${r.name} ${r.kind} ${r.owner}`.toLocaleLowerCase('tr').includes(q));
    const k = this.bizSort.k, dir = this.bizSort.dir;
    rows.sort((a, b) => (typeof a[k] === 'string' ? a[k].localeCompare(b[k], 'tr') : a[k] - b[k]) * dir);
    this.$('#bizCount').textContent = `${rows.length} işletme`;
    this.table(this.$('#bizTable'), [
      { k: 'name', n: 'İşletme', f: r => `${KIND_DEF(r.b.kind).icon} ${esc(r.name)}` }, { k: 'kind', n: 'Tür' }, { k: 'race', n: 'Irk', f: r => r.b.faction === 'orc' ? '🪓 Ork' : '🛡️ İnsan' }, { k: 'state', n: 'Durum', f: r => r.b.state === 'construction' ? `İnşaatta %${Math.round(r.b.progress * 100)}` : esc(r.state) },
      { k: 'money', n: 'Kasa', num: true, f: r => fmtMoney(r.money) }, { k: 'profit', n: 'Dünkü kâr', num: true, f: r => `<span style="color:${r.profit >= 0 ? '#8fd99a' : '#ffb3b3'}">${(r.profit >= 0 ? '+' : '') + fmtMoney(r.profit)}</span>` },
      { k: 'staff', n: 'Personel', num: true, f: r => `${r.staff}/${r.jobs}` }, { k: 'stock', n: 'Stok değeri', num: true, f: r => fmtMoney(r.stock) },
      { k: 'owner', n: 'Sahibi' }, { k: 'om', n: 'Sahip ahlakı', num: true, f: r => `<span class="pill" style="background:${alignOf(r.om).color}">${Math.round(r.om)}</span>` }, { k: 'robbed', n: 'Soyulma', num: true },
    ], rows, this.bizSort, r => `data-id="${r.id}"`);
  }
  renderEvents(periodic) {
    const e = this.e, q = this.$('#evSearch').value.trim().toLocaleLowerCase('tr'), C = this.evCat;
    let list = C === 'trade' ? e.log.tx : e.log.all;
    if (C !== 'all' && C !== 'trade') list = list.filter(x => x.cat === C);
    if (q) list = list.filter(x => x.text.toLocaleLowerCase('tr').includes(q));
    const html = list.slice(-300).reverse().map(x => `<div class="ev ${x.cat}"><time>[G${Math.floor(x.t / DAY) + 1} ${fmtTime(x.t)}]</time> ${esc(x.text)}</div>`).join('') || '<i class="muted">Eşleşen olay yok.</i>';
    this.setHtml('#evList', html);
  }
}
