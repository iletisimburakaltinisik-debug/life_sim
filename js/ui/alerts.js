// =====================================================================
// UYARILAR — önemli olaylar ve eşik aşımları için tıklanabilir bildirimler
// Sık olaylar birleştirilir ("5 iyilik"); tıklayınca kamera olay yerine gider.
// =====================================================================
import { fmtMoney } from '../core/constants.js';

// alert türü → { kategori, seviye, ses, birleştirme anahtarı, başlık }
const RULES = {
  caught:   { cat: 'crime', lvl: 'warn', snd: 'caught', title: '⚖️ Suçlu yakalandı' },
  robbery:  { cat: 'crime', lvl: 'bad', snd: 'crime', title: '🌙 Soygun' },
  assault:  { cat: 'crime', lvl: 'bad', snd: 'crime', title: '👊 Saldırı' },
  theft:    { cat: 'crime', lvl: 'bad', snd: 'crime', agg: 'theft', title: '🗝️ Hırsızlık', many: n => `🗝️ ${n} hırsızlık` },
  crime:    { cat: 'crime', lvl: 'bad', snd: 'crime', agg: 'crime', title: '🚨 Suç', many: n => `🚨 ${n} suç olayı` },
  good:     { cat: 'good', lvl: 'good', snd: 'good', agg: 'good', title: '🤲 İyilik', many: n => `🤲 ${n} iyilik` },
  volunteer:{ cat: 'good', lvl: 'good', snd: 'good', agg: 'good', title: '🔨 Gönüllü yardım', many: n => `🤲 ${n} iyilik` },
  align:    { cat: 'good', lvl: 'info', snd: 'alert', agg: 'align', title: '🧭 Karakter değişimi', many: n => `🧭 ${n} Sim'in karakteri değişti` },
  opened:   { cat: 'econ', lvl: 'good', snd: 'opened', title: '✅ Yeni işletme açıldı' },
  venture:  { cat: 'econ', lvl: 'info', snd: 'alert', agg: 'venture', title: '🏗️ Yeni girişim', many: n => `🏗️ ${n} yeni girişim` },
  bankrupt: { cat: 'econ', lvl: 'bad', snd: 'bankrupt', title: '💥 İflas' },
  leave:    { cat: 'life', lvl: 'warn', snd: 'exile', agg: 'leave', title: '🚶 Vadiden ayrılış', many: n => `🚶 ${n} Sim vadiden ayrıldı` },
  exile:    { cat: 'life', lvl: 'warn', snd: 'exile', title: '🚷 Sürgün' },
  arrive:   { cat: 'life', lvl: 'info', snd: 'alert', agg: 'arrive', title: '🧳 Yeni göçmen', many: n => `🧳 ${n} göçmen geldi` },
  season:   { cat: 'life', lvl: 'info', snd: 'season', title: '🍂 Mevsim değişti' },
  storm:    { cat: 'life', lvl: 'warn', snd: 'warn', title: '⛈️ Fırtına' },
  event:    { cat: 'life', lvl: 'info', snd: 'alert', title: '🎲 Olay' },
  birth:    { cat: 'life', lvl: 'good', snd: 'good', agg: 'birth', title: '👶 Doğum', many: n => `👶 ${n} bebek doğdu` },
  marriage: { cat: 'life', lvl: 'good', snd: 'good', agg: 'marriage', title: '💍 Düğün', many: n => `💍 ${n} çift evlendi` },
  adult:    { cat: 'life', lvl: 'info', snd: 'alert', agg: 'adult', title: '🎓 Yetişkinlik', many: n => `🎓 ${n} genç yetişkin oldu` },
  inherit:  { cat: 'life', lvl: 'info', snd: 'alert', agg: 'inherit', title: '📜 Miras', many: n => `📜 ${n} miras devri` },
  houseGift:{ cat: 'good', lvl: 'good', snd: 'good', title: '🗝️ Eve kavuştu' },
  death:    { cat: 'death', lvl: 'bad', snd: 'death', agg: 'death', title: '💀 Ölüm', many: n => `💀 ${n} kişi öldü` },
  killed:   { cat: 'war', lvl: 'bad', snd: 'death', agg: 'killed', title: '☠️ Savaşta ölüm', many: n => `☠️ ${n} savaşçı öldü` },
  burial:   { cat: 'death', lvl: 'info', snd: 'burial', agg: 'burial', title: '⚰️ Cenaze', many: n => `⚰️ ${n} cenaze kaldırıldı` },
  sick:     { cat: 'death', lvl: 'warn', snd: 'warn', agg: 'sick', title: '🤒 Hastalık', many: n => `🤒 ${n} kişi hastalandı` },
  raid:     { cat: 'war', lvl: 'bad', snd: 'warhorn', title: '📯 Baskın!' },
  raidEnd:  { cat: 'war', lvl: 'info', snd: 'alert', title: '🏳️ Baskın sona erdi' },
  looted:   { cat: 'war', lvl: 'bad', snd: 'crime', agg: 'looted', title: '🔥 Yağma', many: n => `🔥 ${n} işletme yağmalandı` },
  war:      { cat: 'war', lvl: 'bad', snd: 'warhorn', title: '⚔️ Savaş ilan edildi' },
  tension:  { cat: 'war', lvl: 'warn', snd: 'warn', title: '⚠️ Gerginlik' },
  peace:    { cat: 'war', lvl: 'good', snd: 'peace', title: '🕊️ Barış' },
  treaty:   { cat: 'war', lvl: 'good', snd: 'peace', title: '📜 Ateşkes' },
  incident: { cat: 'war', lvl: 'warn', snd: 'alert', agg: 'incident', title: '🔥 Sınır olayı', many: n => `🔥 ${n} sınır olayı` },
};

export class AlertManager {
  constructor(engine, ui, audio, cfg) {
    this.e = engine; this.ui = ui; this.audio = audio; this.cfg = cfg;
    this.box = document.getElementById('toasts'); this.lastId = engine.log.seq; this.items = []; this.queue = []; this.lastShow = 0; this.thT = 0; this.latch = {};
    this.lastPopMilestone = Math.floor(engine.sims.length / 50) * 50;
    this.box.addEventListener('click', ev => {
      const t = ev.target.closest('.toast'); if (!t) return;
      if (ev.target.closest('.x')) { this.remove(t._item); return; }
      const r = t._item.ref; if (!r) return;
      if (r.sim != null && this.e.simById(r.sim)) { this.ui.select({ type: 'sim', id: r.sim }); this.ui.focusSel(); }
      else if (r.bld != null && this.e.buildingById.get(r.bld)) { this.ui.select({ type: 'building', id: r.bld }); this.ui.focusSel(); }
      else if (r.x != null) this.ui.r.camCtl.flyTo(r.x, r.z, 30);
      this.remove(t._item);
    });
  }
  push(rule, text, ref, now) {
    if (!this.cfg.enabled || (rule.cat && this.cfg[rule.cat] === false)) return;
    if (rule.agg) { // birleştirme: aynı türden yakın zamanlı bildirimi güncelle
      const it = this.items.find(i => i.agg === rule.agg && now - i.born < 8000) || this.queue.find(i => i.agg === rule.agg);
      if (it) { it.n++; it.text = text; it.ref = ref || it.ref; it.title = rule.many ? rule.many(it.n) : rule.title; it.born = Math.max(it.born, now - 4000); this.render(it); return; }
    }
    const it = { rule, title: rule.title, text, ref, lvl: rule.lvl, agg: rule.agg, n: 1, born: now };
    this.queue.push(it); if (this.queue.length > 6) this.queue.shift();
  }
  render(it) {
    if (!it.el) return;
    it.el.className = `toast ${it.lvl}`;
    it.el.innerHTML = `<b>${it.title}</b><span class="x" title="Kapat">✕</span><div>${it.text.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))}</div>${it.ref && (it.ref.sim != null || it.ref.bld != null || it.ref.x != null) ? '<small>tıkla: konuma git</small>' : ''}`;
  }
  remove(it) { if (!it || !it.el) return; it.el.classList.add('out'); const el = it.el; setTimeout(() => el.remove(), 300); this.items = this.items.filter(x => x !== it); }
  threshold(key, cond, clear, rule, text, ref, now) { // tetiklendiğinde bir kez uyar, durum düzelince yeniden kur
    if (cond && !this.latch[key]) { this.latch[key] = true; this.push(rule, text, ref, now); }
    else if (clear && this.latch[key]) this.latch[key] = false;
  }
  frame(now) {
    const e = this.e, log = e.log.all;
    if (log.length && log[log.length - 1].id > this.lastId) {
      const fresh = log.filter(x => x.id > this.lastId); this.lastId = log[log.length - 1].id;
      for (const ev of fresh) { const R = ev.ref && RULES[ev.ref.alert]; if (R) this.push(R, ev.text.replace(/^\S+\s/, ''), ev.ref, now); }
    }
    // eşik uyarıları (2 sn'de bir)
    if (now - this.thT > 2000 && this.cfg.thresholds !== false) {
      this.thT = now;
      const n = Math.max(1, e.sims.length), avgH = e.sims.reduce((a, s) => a + s.hunger, 0) / n, homeless = e.sims.filter(s => s.homeId == null).length;
      const W = { cat: 'thresholds', lvl: 'warn', snd: 'warn' };
      this.threshold('hunger', avgH < 30, avgH > 42, { ...W, title: '🍞 Açlık tehlikesi' }, `Ortalama tokluk ${Math.round(avgH)}'e düştü. Yiyecek üretimi yetersiz.`, null, now);
      this.threshold('homeless', e.day > 2 && homeless > n * 0.3, homeless < n * 0.2, { ...W, title: '🏚️ Konut krizi' }, `${homeless} Sim evsiz (%${Math.round(homeless / n * 100)}).`, null, now);
      this.threshold('treasury', e.economy.treasury.money < 100, e.economy.treasury.money > 250, { ...W, title: '🏛️ Hazine tükeniyor' }, `Hazinede yalnızca ${fmtMoney(e.economy.treasury.money)} kaldı; yoksul yardımı durabilir.`, null, now);
      const cor = e.health.corpses.length, sick = e.sims.filter(s => s.sick > 0).length;
      const broke = e.buildings.some(b => b.kind === 'undertaker' && b.state === 'operational' && e.economy.treasuryOf(b.faction).money < e.cfg.health.burialFee);
      this.threshold('unburied', cor >= 4, cor < 2, { cat: 'death', lvl: 'bad', snd: 'warn', title: '🪦 Ölüler sokakta' }, broke ? `Hazine cenaze ücretini ödeyemiyor; ${cor} ceset sokakta çürüyor — salgın riski!` : `${cor} ceset gömülmeyi bekliyor${e.buildings.some(b => b.kind === 'undertaker' && b.state === 'operational') ? '' : ' (henüz Cenaze Evi yok)'}.`, null, now);
      this.threshold('plague', sick > n * 0.12 && sick >= 5, sick < n * 0.05, { cat: 'death', lvl: 'bad', snd: 'warn', title: '☣️ Salgın' }, `${sick} kişi hasta (%${Math.round(sick / n * 100)}). Çürüyen cesetler ve açlık hastalığı yayıyor.`, null, now);
      const T = e.morality.today;
      this.threshold('crimewave', T.crime >= 15 && T.crime > T.good * 2, T.crime < 5, { ...W, lvl: 'bad', title: '🌑 Suç dalgası' }, `Bugün ${T.crime} suç işlendi, yalnızca ${T.good} iyilik yapıldı.`, null, now);
      const ms = Math.floor(e.sims.length / 50) * 50;
      if (ms > this.lastPopMilestone) { this.lastPopMilestone = ms; this.push({ cat: 'life', lvl: 'good', snd: 'opened', title: '🎉 Nüfus eşiği' }, `Vadinin nüfusu ${ms}'e ulaştı!`, null, now); }
      else if (ms < this.lastPopMilestone - 50) this.lastPopMilestone = ms + 50;
    }
    // kuyruktan göster (hız sınırı) ve eskileri kaldır
    if (this.queue.length && now - this.lastShow > 700) {
      const it = this.queue.shift(); this.lastShow = now; it.born = now;
      it.el = document.createElement('div'); it.el._item = it; this.render(it); this.box.prepend(it.el); this.items.push(it);
      if (this.cfg.sound !== false && it.rule.snd) this.audio.play(it.rule.snd);
      while (this.items.length > 5) this.remove(this.items[0]);
    }
    for (const it of [...this.items]) if (now - it.born > (it.lvl === 'bad' || it.lvl === 'warn' ? 9000 : 6500)) this.remove(it);
  }
}
