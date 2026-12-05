// =====================================================================
// ARAYÜZ YÖNETİCİSİ (üst çubuk, paneller, denetçiler, canlı günlük)
// =====================================================================
import { DAY, SEASONS, SKILLS, SKILL_TR, PERS_TR, GOODS, RECIPES, BTYPES, KIND_DEF, HOUSE, MORAL_TRAITS, InventorySystem, clamp, fmtMoney, fmtTime, pad3, gname, roleTr, cap1, alignOf } from '../core/constants.js';
import { WEATHER_TR, WEATHER_ICON } from '../sim/engine.js';
import { DIPLO_TR } from '../sim/war.js';
import { BRAINS, actName } from '../ai/brains.js';
import { ACTIONS as ACTIONS_UI } from '../ai/features.js';
import { FACTION, lifeStage } from '../core/constants.js';
import { ORC_SKIN } from '../render/characters.js';
import { SHIRT } from '../render/characters.js';
import { Monitor, actionTr } from './monitor.js';
import { VIZ } from './charts.js';
import { AudioManager } from './audio.js';
import { AlertManager } from './alerts.js';

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export class UIManager {
  constructor(engine, r3, app) {
    this.e = engine; this.r = r3; this.app = app; this.sel = null; this.logTab = 'all'; this.lastLogId = 0; this.lastUI = 0; this.lastSlow = 0; this.openCat = null; this.cineT = 0;
    for (const id of ['#topbar', '#left', '#right', '#bottom']) $(id).style.display = '';
    this.mon = new Monitor(engine, this);
    this.audio = new AudioManager(engine.cfg.audio); if (engine.cfg.audio.enabled) this.audio.init();
    this.alerts = new AlertManager(engine, this, this.audio, engine.cfg.alerts);
    $('#btnMute').addEventListener('click', () => this.toggleMute()); $('#btnAlerts').addEventListener('click', () => this.toggleAlerts());
    this.syncAudioButtons();
    r3.onSelect = sel => this.select(sel);
    document.querySelectorAll('[data-speed]').forEach(b => b.addEventListener('click', () => this.setSpeed(+b.dataset.speed)));
    document.querySelectorAll('[data-cam]').forEach(b => b.addEventListener('click', () => this.setCam(b.dataset.cam)));
    document.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => { this.logTab = b.dataset.tab; document.querySelectorAll('[data-tab]').forEach(x => x.classList.toggle('on', x === b)); this.renderLog(true); }));
    $('#btnMon').addEventListener('click', () => this.mon.setOpen(!this.mon.open));
    $('#btnAura').addEventListener('click', () => this.toggleAura());
    $('#btnCine').addEventListener('click', () => this.toggleCine());
    $('#btnNew').addEventListener('click', () => { if (confirm('Mevcut simülasyon sonlandırılıp başlangıç ayarlarına dönülsün mü?')) location.reload(); });
    const pickSim = fn => () => { const s = fn([...this.e.sims]); if (s) { this.select({ type: 'sim', id: s.id }); this.focusSel(); } };
    $('#btnRandom').addEventListener('click', pickSim(a => a[Math.floor(Math.random() * a.length)]));
    $('#btnRich').addEventListener('click', pickSim(a => a.sort((x, y) => y.money - x.money)[0]));
    $('#btnPoor').addEventListener('click', pickSim(a => a.sort((x, y) => x.hunger - y.hunger)[0]));
    $('#btnSaint').addEventListener('click', pickSim(a => a.sort((x, y) => y.morality - x.morality)[0]));
    $('#btnVillain').addEventListener('click', pickSim(a => a.sort((x, y) => x.morality - y.morality)[0]));
    $('#btnTown').addEventListener('click', () => { this.r.camCtl.follow = null; this.r.camCtl.flyTo(this.e.world.tc.x, this.e.world.tc.z, 80); });
    $('#btnOrc').addEventListener('click', () => { this.r.camCtl.follow = null; this.r.camCtl.flyTo(this.e.world.oc.x, this.e.world.oc.z, 80); });
    if (!engine.cfg.orcs.enabled) $('#btnOrc').style.display = 'none';
    this.initUiMenu();
    document.body.addEventListener('click', ev => {
      const a = ev.target.closest('[data-sim],[data-bld]'); if (!a) return;
      if (a.dataset.sim) this.select({ type: 'sim', id: +a.dataset.sim }); else this.select({ type: 'building', id: +a.dataset.bld });
      this.focusSel();
    });
    $('#inspector').addEventListener('click', ev => {
      const b = ev.target.closest('[data-act]'); if (!b) return;
      if (b.dataset.act === 'follow') { const c = this.r.camCtl; c.follow = c.follow === this.sel.id ? null : this.sel.id; if (c.mode === 'free') this.setCam('orbit'); }
      if (b.dataset.act === 'focus') this.focusSel();
      if (b.dataset.act === 'close') this.select(null);
    });
    window.addEventListener('keydown', ev => {
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes(ev.target.tagName)) return;
      if (ev.code === 'Space') { ev.preventDefault(); this.setSpeed(this.app.speed ? 0 : (this.prevSpeed || 1)); }
      const sp = { Digit1: 1, Digit2: 2, Digit3: 5, Digit4: 10 }[ev.code]; if (sp) this.setSpeed(sp);
      if (ev.code === 'Digit0') this.setSpeed(0);
      if (ev.code === 'KeyF' && this.sel && this.sel.type === 'sim') { const c = this.r.camCtl; c.follow = c.follow === this.sel.id ? null : this.sel.id; }
      if (ev.code === 'KeyC') this.setCam(this.r.camCtl.mode === 'orbit' ? 'free' : 'orbit');
      if (ev.code === 'KeyG' || ev.code === 'Tab') { ev.preventDefault(); this.mon.setOpen(!this.mon.open); }
      if (ev.code === 'KeyM') this.toggleAura();
      if (ev.code === 'KeyK') this.toggleCine();
      if (ev.code === 'KeyN') this.toggleMute();
      if (ev.code === 'KeyB') this.toggleAlerts();
      if (ev.code === 'Escape') { this.select(null); this.mon.setOpen(false); }
    });
    this.setSpeed(1); this.renderCategories();
  }
  // ---- arayüz düzenleme: istenmeyen bölümleri gizle / bölümleri daralt (tarayıcıda hatırlanır) ----
  initUiMenu() {
    let st = {}; try { st = JSON.parse(localStorage.getItem('lw-ui') || '{}'); } catch (e) { /* depolama yok */ }
    this.uiState = Object.assign({ hidden: [], collapsed: [] }, st);
    const save = () => { try { localStorage.setItem('lw-ui', JSON.stringify(this.uiState)); } catch (e) { /* depolama yok */ } };
    const items = [...document.querySelectorAll('[data-hide]')];
    const apply = () => {
      for (const el of items) el.classList.toggle('uiHidden', this.uiState.hidden.includes(el.dataset.hide));
      for (const sec of document.querySelectorAll('#left section')) sec.classList.toggle('collapsed', this.uiState.collapsed.includes(sec.dataset.hide));
    };
    const menu = $('#uiMenu');
    const render = () => {
      const groups = {}; for (const el of items) { const [g, n] = el.dataset.hide.includes(':') ? el.dataset.hide.split(': ') : ['Paneller', el.dataset.hide]; (groups[g] = groups[g] || []).push({ key: el.dataset.hide, n }); }
      menu.innerHTML = `<div class="umh"><b>⚙ Arayüzü düzenle</b><button data-ui="close">✕</button></div><p class="muted small">İşaretini kaldırdığınız bölümler gizlenir. Sol paneldeki başlıklara tıklayarak bölümleri daraltabilirsiniz. Seçimler hatırlanır.</p>` +
        Object.entries(groups).map(([g, list]) => `<h3>${g}</h3>` + list.map(o => `<label class="uchk"><input type="checkbox" data-key="${esc(o.key)}" ${this.uiState.hidden.includes(o.key) ? '' : 'checked'}> ${esc(o.n)}</label>`).join('')).join('') +
        `<div class="btns"><button data-ui="all">Tümünü göster</button><button data-ui="min">Sade görünüm</button></div>`;
    };
    menu.addEventListener('change', ev => { const k = ev.target.dataset.key; if (!k) return; const h = this.uiState.hidden; if (ev.target.checked) this.uiState.hidden = h.filter(x => x !== k); else h.push(k); save(); apply(); });
    menu.addEventListener('click', ev => {
      const a = ev.target.closest('[data-ui]')?.dataset.ui; if (!a) return;
      if (a === 'close') menu.classList.remove('show');
      if (a === 'all') { this.uiState.hidden = []; this.uiState.collapsed = []; }
      if (a === 'min') this.uiState.hidden = items.map(e => e.dataset.hide).filter(k => !/Zaman|Nüfus|Simülasyon|Denetçi|Uyarı|Orklar/.test(k));
      if (a !== 'close') { save(); apply(); render(); }
    });
    $('#btnUi').addEventListener('click', () => { render(); menu.classList.toggle('show'); });
    for (const h of document.querySelectorAll('#left .sech')) h.addEventListener('click', () => { const k = h.parentElement.dataset.hide, c = this.uiState.collapsed; this.uiState.collapsed = c.includes(k) ? c.filter(x => x !== k) : [...c, k]; save(); apply(); });
    apply();
  }
  toggleMute() { this.audio.setMuted(!this.audio.muted); this.syncAudioButtons(); }
  toggleAlerts() { const c = this.alerts.cfg; c.enabled = !c.enabled; if (!c.enabled) { for (const it of [...this.alerts.items]) this.alerts.remove(it); this.alerts.queue = []; } this.syncAudioButtons(); }
  syncAudioButtons() { const m = this.audio.muted; $('#btnMute').textContent = m ? '🔇 Sessiz' : '🔊 Ses'; $('#btnMute').classList.toggle('on', !m); $('#btnAlerts').classList.toggle('on', this.alerts.cfg.enabled); }
  toggleAura() { // kapalı → ahlak halkaları → beyin halkaları → kapalı
    const c = this.r.chars; if (!c.showAura) { c.showAura = true; c.auraMode = 'moral'; } else if (c.auraMode === 'moral') c.auraMode = 'brain'; else c.showAura = false;
    $('#btnAura').classList.toggle('on', c.showAura); $('#btnAura').textContent = !c.showAura ? '😇 Halkalar: kapalı' : c.auraMode === 'moral' ? '😇 Halkalar: ahlak' : '🧠 Halkalar: beyin';
  }
  toggleCine() { const c = this.r.camCtl; c.auto = !c.auto; $('#btnCine').classList.toggle('on', c.auto); if (c.auto) { this.setCam('orbit'); this.cineT = 0; } else c.follow = null; }
  setSpeed(v) { if (this.app.speed) this.prevSpeed = this.app.speed; this.app.speed = v; document.querySelectorAll('[data-speed]').forEach(b => b.classList.toggle('on', +b.dataset.speed === v)); }
  setCam(m) { this.r.camCtl.setMode(m); document.querySelectorAll('[data-cam]').forEach(b => b.classList.toggle('on', b.dataset.cam === m)); $('#camHelp').textContent = m === 'orbit' ? 'Sürükle: döndür · Sağ tık: kaydır · Tekerlek: yakınlaş · WASD: hareket · Q/E: çevir' : 'Sürükle: bak · WASD: uç · Boşluk/E: yüksel · Q: alçal · Shift: hızlı'; }
  select(sel) {
    this.sel = sel; this.r.selection = sel;
    if (!sel || (this.r.camCtl.follow != null && (sel.type !== 'sim' || sel.id !== this.r.camCtl.follow))) this.r.camCtl.follow = null;
    $('#inspector').classList.toggle('empty', !sel); this.renderInspector();
  }
  focusSel() {
    const s = this.sel; if (!s) return;
    if (s.type === 'sim') { const sim = this.e.simById(s.id); if (sim) { this.r.camCtl.flyTo(sim.x, sim.z, 22); } }
    else { const b = this.e.buildingById.get(s.id); if (b) this.r.camCtl.flyTo(b.cx, b.cz, 34); }
  }
  cinematic(dt) { // sinematik mod: ilginç Sim'leri sırayla takip eder
    const c = this.r.camCtl; if (!c.auto) return;
    this.cineT -= dt; if (this.cineT > 0) return; this.cineT = 22;
    const e = this.e, interesting = e.sims.filter(s => !s.hidden && ['steal', 'rob', 'assault', 'charity', 'feed', 'volunteer', 'jailed', 'socialize', 'work', 'buildHouse'].includes(s.action));
    const pool = interesting.length ? interesting : e.sims.filter(s => !s.hidden); if (!pool.length) return;
    const s = pool[Math.floor(Math.random() * pool.length)];
    this.select({ type: 'sim', id: s.id }); c.flyTo(s.x, s.z, 18 + Math.random() * 14); c.follow = s.id;
  }
  frame(now, dt) {
    this.cinematic(dt || 0);
    this.alerts.frame(now); this.audio.update(dt || 0, this.r, this.e, this.app ? this.app.speed : 1);
    if (now - this.lastUI > 250) { this.lastUI = now; this.renderTop(); this.renderInspector(); this.renderLog(false); }
    if (now - this.lastSlow > 1000) { this.lastSlow = now; this.renderOverview(); this.renderCategories(); this.mon.frame(); }
    this.renderLabel();
  }
  renderTop() {
    const e = this.e, c = e.counts(), m = e.economy.breakdown(), ms = e.morality.snapshot();
    $('#tPop').textContent = c.pop; $('#tPopSub').textContent = `${c.children} çocuk · ${c.elders} yaşlı${c.jailed ? ` · ${c.jailed} prangada` : ''}`;
    $('#tTime').textContent = `${e.day}. gün · ${fmtTime(e.time)}`;
    $('#tSeason').textContent = `${WEATHER_ICON[e.weather.kind]} ${SEASONS[e.season]} ${e.dayOfSeason}/${e.seasonDays} · ${e.year}. yıl`;
    $('#tMoney').textContent = fmtMoney(m.total);
    $('#tMoneySub').textContent = `Sim ${Math.round(m.sims)} · İşl. ${Math.round(m.biz)} · Hazine ${Math.round(m.treasury)}`;
    $('#tBiz').textContent = c.businesses; $('#tBizSub').textContent = c.sites ? `${c.sites} inşaat sürüyor` : 'inşaat yok';
    $('#tEmp').textContent = c.employed + c.owners; $('#tEmpSub').textContent = `${c.employed} ücretli · ${c.owners} sahip`;
    $('#tUnemp').textContent = c.unemployed; $('#tUnempSub').textContent = `${c.homeless} evsiz`;
    const al = alignOf(ms.avg); $('#tMoral').innerHTML = `<span style="color:${al.color}">${Math.round(ms.avg) || 0}</span>`; $('#tMoralSub').textContent = `${al.name} · bugün ${e.morality.today.good}🤲 ${e.morality.today.crime}🗝️`;
    const st = e.stats[e.stats.length - 1]; $('#tBread').textContent = st ? fmtMoney(st.prices.bread) : '–';
    if (e.cfg.orcs.enabled) { $('#tOrc').textContent = c.orcs; $('#tOrcSub').textContent = `${DIPLO_TR[e.diplo.state]} · ilişki ${Math.round(e.diplo.rel)}${e.diplo.raid ? ' · BASKIN!' : ''}`; } else { $('#tOrc').textContent = '—'; $('#tOrcSub').textContent = 'kapalı'; }
    $('#tDead').textContent = e.health.totalDeaths; $('#tDeadSub').textContent = `${c.corpses} gömülmemiş · ${c.sick} hasta`;
  }
  renderOverview() {
    const e = this.e, c = e.counts();
    const avg = k => e.sims.length ? Math.round(e.sims.reduce((a, s) => a + s[k], 0) / e.sims.length) : 0;
    const wealth = e.sims.map(s => s.money).sort((a, b) => a - b); const med = wealth.length ? wealth[Math.floor(wealth.length / 2)] : 0;
    const rows = [['İnsan / Ork', `${c.humans} / ${c.orcs}`], ['Çocuk / yaşlı', `${c.children} / ${c.elders}`], ['Doğum / evlilik', `${e.family.births} / ${e.family.marriages}`], ['Ortalama yaş', c.avgAge.toFixed(1)], ['Diplomasi', `${DIPLO_TR[e.diplo.state]} (${Math.round(e.diplo.rel)})`], ['Ölüm / gömülen', `${e.health.totalDeaths} / ${e.health.buried}`], ['Hava', `${WEATHER_ICON[e.weather.kind]} ${WEATHER_TR[e.weather.kind]}`], ['Ev', c.houses], ['Evsiz', c.homeless], ['Ort. tokluk', avg('hunger')], ['Ort. enerji', avg('energy')], ['Medyan birikim', fmtMoney(med)],
      ['Gini', e.gini().toFixed(2)], ['Bugünkü işlem', e.economy.txToday], ['İşlem hacmi', fmtMoney(e.economy.volumeToday)], ['Dünkü ücretler', fmtMoney(e.economy.wagesYesterday)],
      ['Dün üretilen ekmek', e.economy.producedYesterday.bread || 0], ['Vergi toplamı', fmtMoney(e.economy.taxTotal + (e.economy.levyTotal || 0))], ['Ayakta ağaç', e.world.nodes.filter(n => n.type === 'tree' && n.amount > 0).length],
      ['Toplam suç', e.morality.totals.crime], ['Toplam iyilik', e.morality.totals.good]];
    const html = rows.map(([k, v]) => `<div class="kv"><span>${k}</span><b>${v}</b></div>`).join(''); const el = $('#overview'); if (el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; }
  }
  renderCategories() {
    const e = this.e, kinds = [...Object.keys(BTYPES), 'house'];
    const html = kinds.map(k => {
      const list = e.buildings.filter(b => b.kind === k && b.state !== 'demolished'), def = KIND_DEF(k);
      const op = list.filter(b => b.state === 'operational').length, cs = list.filter(b => b.state === 'construction').length;
      const open = this.openCat === k;
      return `<div class="cat ${open ? 'open' : ''}"><div class="catHead" data-cat="${k}"><span class="sw" style="background:${def.color}"></span>${def.icon} ${def.name}<em>${op}${cs ? ` <small>+${cs}</small>` : ''}</em></div>` +
        (open ? `<div class="catList">${list.length ? list.map(b => `<a data-bld="${b.id}">${esc(b.name)} <small>${b.state === 'construction' ? '%' + Math.round(b.progress * 100) : b.state === 'abandoned' ? 'kapalı' : b.kind === 'house' ? b.residents.length + '/4' : b.filled() + ' personel'}</small></a>`).join('') : '<i>Henüz yok</i>'}</div>` : '') + '</div>';
    }).join('');
    const el = $('#cats'); if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; el.querySelectorAll('[data-cat]').forEach(h => h.addEventListener('click', () => { this.openCat = this.openCat === h.dataset.cat ? null : h.dataset.cat; this.renderCategories(); })); }
  }
  bar(label, v, cls = '') { return `<div class="bar ${cls}"><span>${label}</span><div><i style="width:${clamp(v, 0, 100)}%"></i></div><b>${Math.round(v)}</b></div>`; }
  simLink(id) { const s = this.e.simById(id); return s ? `<a data-sim="${s.id}">${esc(s.label)}</a>` : '<i>ayrıldı</i>'; }
  bldLink(id) { const b = this.e.buildingById.get(id); return b ? `<a data-bld="${b.id}">${esc(b.name)}</a>` : '<i>yok</i>'; }
  invHtml(inv) { const k = Object.keys(inv).filter(g => inv[g] > 0); return k.length ? k.map(g => `<span class="chip"><i style="background:#${GOODS[g].color.toString(16).padStart(6, '0')}"></i>${inv[g]} ${GOODS[g].name}</span>`).join('') : '<i class="muted">boş</i>'; }
  renderInspector() {
    const el = $('#inspBody'), sel = this.sel;
    let html;
    if (!sel) { html = `<div class="hint">Dünyadaki herhangi bir Sim'e ya da binaya tıklayarak inceleyin.<br><br>Gösterilen her değer canlı simülasyondan gelir — ihtiyaçlar, para, envanter, ahlak, kararlar ve gerekçeleri.<br><br><span class="kbd">Tab</span> İzleme Merkezi · <span class="kbd">M</span> Ahlak görünümü</div>`; $('#inspTitle').textContent = 'Denetçi'; }
    else if (sel.type === 'sim') { const s = this.e.simById(sel.id); html = s ? this.simHtml(s) : '<div class="hint">Bu Sim vadiden ayrıldı.</div>'; $('#inspTitle').textContent = 'Sim Denetçisi'; }
    else { const b = this.e.buildingById.get(sel.id); html = b ? this.bldHtml(b) : '<div class="hint">Bu bina yıkıldı.</div>'; $('#inspTitle').textContent = b && !b.isBusiness ? 'Ev Denetçisi' : 'İşletme Denetçisi'; }
    if (el.dataset.h !== html) { const sc = el.scrollTop; el.innerHTML = html; el.dataset.h = html; el.scrollTop = sc; }
  }
  simHtml(s) {
    const e = this.e, emp = e.buildingById.get(s.employerId), job = emp ? emp.jobs[s.jobIdx] : null, home = e.buildingById.get(s.homeId);
    const following = this.r.camCtl.follow === s.id;
    const rel = [...s.relations.entries()].filter(([id]) => e.simById(id)).sort((a, b) => b[1] - a[1]);
    const friends = rel.filter(r => r[1] > 3).slice(0, 4), enemies = rel.filter(r => r[1] < -5).slice(-3).reverse();
    const skills = SKILLS.map(k => `<div class="skill"><span>${SKILL_TR[k]}</span><div><i style="width:${s.skills[k] / 5 * 100}%"></i></div><b>${s.skills[k].toFixed(1)}</b></div>`).join('');
    const al = s.align, tr = MORAL_TRAITS[s.moralTrait];
    const relLabel = v => v > 40 ? 'yakın dost' : v > 15 ? 'arkadaş' : v > 0 ? 'tanıdık' : v < -40 ? 'ezeli düşman' : v < -15 ? 'düşman' : 'soğuk';
    return `<div class="head"><div class="avatar" style="background:#${(s.faction === 'orc' ? ORC_SKIN[s.look.skin] : SHIRT[s.look.shirt]).toString(16).padStart(6, '0')};border-color:${al.color}">${esc(s.first[0])}</div><div><h2>${esc(s.name)}</h2><div class="muted">${esc(s.label.split(' #')[0])} #${pad3(s.id)} · ${s.sex === 'f' ? '♀' : '♂'} ${Math.floor(s.age)} yaş (${lifeStage(s.age)}) · ${esc(s.profession)}</div><div><span class="tag">${PERS_TR[s.primary]}</span><span class="tag dim">${PERS_TR[s.secondary]}</span><span class="tag al" style="background:${al.color}">${al.name}</span><span class="tag ${s.faction === 'orc' ? 'orc' : 'dim'}">${FACTION[s.faction].icon} ${FACTION[s.faction].short}</span></div></div></div>
    <div class="btns"><button data-act="follow" class="${following ? 'on' : ''}">${following ? '◉ Takipte' : '◎ Takip et'}</button><button data-act="focus">⌖ Odakla</button><button data-act="close">✕</button></div>
    <div class="objective"><div class="lbl">Şu anki hedef · ${esc(actionTr(s.action))}</div><div class="obj">${esc(s.objective)}</div><div class="why">${esc(s.label)} — ${esc(s.reason)}</div>
    ${s.aspiration ? `<div class="asp">💭 ${esc(s.aspiration)}</div>` : ''}${s.aspiration2 && s.employerId == null ? `<div class="asp">💭 ${esc(s.aspiration2)}</div>` : ''}${s.jailed ? `<div class="asp">⛓️ Prangada — ${Math.ceil((s.jailUntil - e.time) / 60)} saat kaldı</div>` : ''}</div>
    ${this.brainHtml(s)}
    <h3>Aile</h3>
    <div class="kv"><span>Eş</span><b>${s.spouseId != null ? this.simLink(s.spouseId) : 'bekâr'}</b></div>
    ${s.parents.some(id => id != null) ? `<div class="kv"><span>Anne / baba</span><b>${s.parents.map(id => id == null ? '—' : this.e.simById(id) ? this.simLink(id) : '<i>rahmetli</i>').join(' · ')}</b></div>` : ''}
    ${s.children.length ? `<div class="kv"><span>Çocuklar</span><b>${s.children.map(id => this.e.simById(id) ? this.simLink(id) : '<i>†</i>').join(', ')}</b></div>` : ''}
    ${s.pregnant ? `<div class="asp">🤰 Bebek bekliyor — ${Math.max(1, Math.ceil((s.pregnantUntil - this.e.time) / 60))} saat içinde doğum</div>` : ''}
    <h3>Ahlak</h3>
    <div class="kv"><span>Ahlak puanı</span><b style="color:${al.color}">${Math.round(s.morality)} · ${al.name}</b></div>
    <div class="mbar"><i style="left:${(s.morality + 100) / 2}%"></i></div><div class="mscale"><span>Zalim −100</span><span>0</span><span>+100 Erdemli</span></div>
    <div class="kv"><span>Ahlaki özellik</span><b>${tr.icon} ${tr.name}</b></div><div class="muted small">${tr.desc}</div>
    ${this.bar('İtibar', s.reputation, s.reputation < 25 ? 'warn' : '')}
    <div class="kv"><span>İyilikler / Suçlar</span><b>${s.goodDeeds} / ${s.crimes}${s.caught ? ` <small>(${s.caught} kez yakalandı)</small>` : ''}</b></div>
    <div class="kv"><span>Mağduriyet / Yardım görme</span><b>${s.victimOf} / ${s.helpedBy}</b></div>
    ${s.moralLog.length ? `<div class="thoughts" style="margin-top:4px">${[...s.moralLog].reverse().slice(0, 5).map(m => `<div><time style="color:${m.d >= 0 ? '#6aabf1' : '#f07474'}">${m.d >= 0 ? '+' : ''}${m.d.toFixed(1)}</time>${esc(m.text)}</div>`).join('')}</div>` : ''}
    <h3>İhtiyaçlar</h3>${this.bar('Can', s.hp, s.hp < 40 ? 'warn' : '')}${s.sick > 0 ? this.bar('Hastalık', s.sick, 'warn') : ''}${this.bar('Tokluk', s.hunger, s.hunger < 25 ? 'warn' : '')}${this.bar('Enerji', s.energy, s.energy < 20 ? 'warn' : '')}${this.bar('Barınma', s.shelter, s.shelter < 25 ? 'warn' : '')}${this.bar('Sosyal', s.social)}
    <h3>Finans</h3><div class="kv"><span>Para</span><b>${fmtMoney(s.money)}</b></div><div class="kv"><span>Net servet</span><b>${fmtMoney(s.netWorth)}</b></div><div class="kv"><span>Bugünkü kazanç</span><b>${fmtMoney(s.earnedToday)}</b></div>
    <div class="kv"><span>İşveren</span><b>${emp ? this.bldLink(emp.id) : 'yok'}</b></div>${job ? `<div class="kv"><span>Ücret</span><b>${fmtMoney(job.wage)}/sa · ${roleTr(job.role)}</b></div><div class="kv"><span>Bugün biriken</span><b>${fmtMoney(s.accruedMin / 60 * job.wage)}</b></div>` : ''}
    <div class="kv"><span>Ev</span><b>${home ? this.bldLink(home.id) + (home.ownerId === s.id ? ' (sahibi)' : ' (kiracı)') : s.houseProject ? 'inşa ediyor: ' + this.bldLink(s.houseProject) : 'evsiz — kampta uyuyor'}</b></div>
    ${s.owned.length ? `<div class="kv"><span>Mülkleri</span><b>${s.owned.map(id => this.bldLink(id)).join(', ')}</b></div>` : ''}
    <h3>Envanter</h3><div class="chips">${this.invHtml(s.inv)}</div>${InventorySystem.count(s.carry.items) ? `<div class="muted small">${this.bldLink(s.carry.owner)} için taşıyor:</div><div class="chips">${this.invHtml(s.carry.items)}</div>` : ''}
    <h3>Beceriler</h3>${skills}
    <h3>İlişkiler</h3>${friends.length ? friends.map(([id, v]) => `<div class="kv"><span>${this.simLink(id)}</span><b>${relLabel(v)} · ${Math.round(v)}</b></div>`).join('') : '<i class="muted">Henüz arkadaşı yok.</i>'}
    ${enemies.length ? `<div class="muted small" style="margin-top:4px">Husumetler</div>` + enemies.map(([id, v]) => `<div class="kv"><span>${this.simLink(id)}</span><b class="neg">${relLabel(v)} · ${Math.round(v)}</b></div>`).join('') : ''}
    <h3>Son kararlar</h3><div class="thoughts">${[...s.thoughts].reverse().map(t => `<div><time>${fmtTime(t.t)}</time>${esc(t.text)}</div>`).join('') || '<i class="muted">—</i>'}</div>`;
  }
  brainHtml(s) {
    const B = BRAINS[s.brain] || BRAINS.rules, I = s.brainInfo || {}, br = this.e.brains;
    const fmtV = v => br.isPPO(s.brain) && !I.fallback ? '%' + Math.round(v * 100) : (typeof v === 'number' ? v.toFixed(2) : v);
    let h = `<h3>🧠 Yapay zekâ</h3><div class="kv"><span>Beyin</span><b><span class="pill" style="background:${B.color}">${B.short}</span> ${B.name}</b></div>
      <div class="kv"><span>Öğrenme</span><b>${B.learn}${br.isPPO(s.brain) && !br.models[s.brain] ? ' <span class="vac">(model yüklenemedi → Utility AI yedeği)</span>' : ''}</b></div><div class="muted small">${B.desc}</div>`;
    if (I.goal) h += `<div class="kv"><span>Hedef</span><b>${esc(I.goal)}</b></div><div class="kv"><span>Plan</span><b>${I.plan && I.plan.length ? I.plan.map(esc).join(' → ') : '—'}</b></div>`;
    if (I.top && I.top.length) h += `<div class="muted small" style="margin-top:4px">${s.brain === 'goap' ? 'Hedef aciliyetleri' : br.isPPO(s.brain) && !I.fallback ? 'Politika olasılıkları' : s.brain === 'bandit' ? 'UCB skorları' : 'Eylem skorları'}</div>` + I.top.map(o => `<div class="kv"><span>${esc(s.brain === 'goap' ? o.k : actName(o.k))}</span><b>${fmtV(o.v)}</b></div>`).join('');
    if (s.quirks && s.brain !== 'rules') {
      const q = s.quirks.map((v, i) => ({ k: ACTIONS_UI[i], v })).sort((a, b) => b.v - a.v);
      h += `<div class="kv"><span>Mizaç / anlık ruh hâli</span><b>${s.temperament.toFixed(2)} / ${(I.temp ?? s.temperament).toFixed(2)}</b></div><div class="kv"><span>Kişisel eğilim</span><b>+${esc(actName(q[0].k))}, +${esc(actName(q[1].k))} · −${esc(actName(q[q.length - 1].k))}</b></div>`;
    }
    if (I.wealth != null) h += `<div class="kv"><span>Net servet (hedef)</span><b>${fmtMoney(I.wealth)}</b></div>`;
    if (br.isPPO(s.brain) || s.brain === 'bandit') h += `<div class="kv"><span>Son ödül / toplam</span><b>${(I.reward ?? 0).toFixed(3)} / ${(s.rewardSum || 0).toFixed(2)}</b></div>`;
    if (s.brain === 'bandit' && I.samples != null) h += `<div class="kv"><span>Ortak modelin deneyimi</span><b>${I.samples} karar</b></div>`;
    return h;
  }
  bldHtml(b) {
    const e = this.e, def = b.def, o = b.owner;
    const stateTag = { construction: `İnşaatta — %${Math.round(b.progress * 100)}`, operational: b.isBusiness ? 'Faal' : 'Oturuluyor', abandoned: 'Kapalı / iflas' }[b.state] || b.state;
    let h = `<div class="head"><div class="avatar" style="background:${def.color}">${def.icon}</div><div><h2>${esc(b.name)}</h2><div class="muted">${def.name} · sahibi ${b.ownerId != null ? this.simLink(b.ownerId) : 'Kasaba'}</div><span class="tag ${b.state === 'abandoned' ? 'bad' : ''}">${stateTag}</span>${o ? `<span class="tag al" style="background:${o.align.color}">Sahip: ${o.align.name}</span>` : ''}</div></div>
    <div class="btns"><button data-act="focus">⌖ Odakla</button><button data-act="close">✕</button></div>`;
    if (b.greed() > 0.3) h += `<div class="asp">💰 Açgözlü sahip: fiyatlar şişirilmiş${b.greed() > 0.5 ? ', ücretler zaman zaman kesiliyor' : ''}.</div>`;
    if (b.robbedTimes) h += `<div class="asp">🌙 ${b.robbedTimes} kez soyuldu.</div>`;
    if (b.state === 'construction') {
      h += `<h3>İnşaat</h3>${this.bar('İlerleme', b.progress * 100)}${this.bar('Malzeme', b.matFrac() * 100)}`;
      h += Object.keys(b.required).map(g => `<div class="kv"><span>${GOODS[g].name}</span><b>${b.delivered[g] || 0} / ${b.required[g]}${b.incoming[g] ? ` <small>(+${b.incoming[g]} yolda)</small>` : ''}</b></div>`).join('');
      h += `<div class="kv"><span>Emek</span><b>${Math.round(b.laborDone)} / ${def.labor} inşaatçı-dk</b></div>`;
      h += `<div class="kv"><span>Yüklenici</span><b>${b.contractor != null ? this.bldLink(b.contractor) : 'yok (serbest inşaatçılar)'}</b></div>`;
      if (b.fundingGoal > 0) h += `<div class="kv"><span>Aranan yatırım</span><b>${fmtMoney(b.fundingGoal)}</b></div>`;
      if (b.stalledHours > 2) h += `<div class="asp">⚠ ${b.stalledHours} saattir duruyor — ${b.matFrac() <= b.progress + 0.01 ? 'malzeme bekleniyor' : 'inşaatçı bekleniyor'}.</div>`;
    }
    if (b.isBusiness) {
      h += `<h3>Finans</h3><div class="kv"><span>Kasa</span><b>${fmtMoney(b.money)}</b></div><div class="kv"><span>Bugünkü gelir</span><b>${fmtMoney(b.revenueToday)}</b></div><div class="kv"><span>Bugünkü gider</span><b>${fmtMoney(b.costToday)}</b></div><div class="kv"><span>Dünkü kâr</span><b class="${b.profitYesterday < 0 ? 'neg' : 'pos'}">${fmtMoney(b.profitYesterday)}</b></div><div class="kv"><span>Günlük ücret yükü</span><b>${fmtMoney(b.wageBill())}</b></div>`;
      if (b.profitHistory.length > 1) h += this.spark(b.profitHistory);
      if (b.state !== 'construction') {
        const goods = [...new Set([...def.sells, ...def.buys, ...Object.keys(b.inv)])];
        h += `<h3>Stok ve fiyatlar</h3><table class="tbl"><tr><th>Mal</th><th>Stok</th><th>Satış</th><th>Alış</th></tr>${goods.map(g => `<tr><td>${GOODS[g].name}</td><td>${b.inv[g] || 0}${def.cap[g] ? `<small>/${def.cap[g]}</small>` : ''}</td><td>${def.sells.includes(g) ? fmtMoney(b.sellPrice[g] || 0) : '–'}</td><td>${def.buys.includes(g) ? fmtMoney(b.buyPrice[g] || 0) : '–'}</td></tr>`).join('')}</table>`;
        if (def.recipes && def.recipes.length) h += `<h3>Tarifler</h3>${def.recipes.map(r => { const R = RECIPES[r]; return `<div class="recipe"><b>${R.name}</b> ${Object.entries(R.in).map(([g, q]) => q + ' ' + gname(g)).join(' + ') || '<i>toprak & emek</i>'} → ${Object.entries(R.out).map(([g, q]) => q + ' ' + gname(g)).join(' + ')} · ${R.dur} dk · 1 işçi · ${SKILL_TR[R.skill]}${R.minSkill ? ' ≥' + R.minSkill : ''}${R.tool ? ' · aletle ×1,5' : ''}</div>`; }).join('')}`;
        if (b.kind === 'mine') h += `<div class="kv"><span>Cevher rezervi</span><b>${b.reserve}</b></div>`;
        if (b.kind === 'constructionWorkshop') h += `<div class="kv"><span>Aktif sözleşmeler</span><b>${b.contracts.map(id => this.bldLink(id)).join(', ') || 'yok'}</b></div>`;
        const prod = Object.entries(b.producedTotal); if (prod.length) h += `<div class="kv"><span>Toplam üretim</span><b>${prod.map(([g, q]) => q + ' ' + gname(g)).join(', ')}</b></div>`;
      }
      h += `<h3>Personel</h3>`;
      h += b.jobs.length ? b.jobs.map(j => `<div class="kv"><span>${roleTr(j.role)}${j.open ? '' : ' <small>(kapalı)</small>'}</span><b>${j.simId != null ? this.simLink(j.simId) : j.open ? '<span class="vac">açık pozisyon</span>' : '—'} · ${fmtMoney(j.wage)}/sa</b></div>`).join('') : '<i class="muted">Pozisyon yok.</i>';
      if (b.kind === 'undertaker') { const T = this.e.economy.treasuryOf(b.faction); h += `<h3>Mezarlık</h3><div class="kv"><span>Gömülü</span><b>${b.graves.length}</b></div><div class="kv"><span>Bekleyen ceset</span><b>${this.e.health.corpses.filter(c => c.side === b.faction).length}</b></div><div class="kv"><span>Ücret (${esc(T.name)})</span><b>${fmtMoney(this.e.cfg.health.burialFee)} ${T.money < this.e.cfg.health.burialFee ? '<span class="vac">hazine boş!</span>' : ''}</b></div>` + [...b.graves].reverse().slice(0, 8).map(g => `<div class="kv"><span>🪦 ${esc(g.name)}</span><b><small>${esc(g.cause)} · G${Math.floor(g.t / DAY) + 1}</small></b></div>`).join(''); }
      if (b.shareholders.size) { let tot = 0; for (const v of b.shareholders.values()) tot += v; h += `<h3>Hissedarlar</h3>` + [...b.shareholders].map(([id, v]) => `<div class="kv"><span>${this.simLink(id)}</span><b>%${Math.round(v / tot * 100)} · ${fmtMoney(v)} yatırım</b></div>`).join(''); }
    } else {
      h += `<h3>Hane</h3><div class="kv"><span>Kira</span><b>${fmtMoney(b.rent)}/gün</b></div><div class="kv"><span>Odun</span><b>${b.inv.wood || 0} ${b.warm === false ? '<span class="vac">soğuk!</span>' : ''}</b></div><div class="kv"><span>Sakinler</span><b>${b.residents.length} / ${HOUSE.capacity}</b></div>` + b.residents.map(id => `<div class="kv"><span></span><b>${this.simLink(id)}${id === b.ownerId ? ' (sahibi)' : ''}</b></div>`).join('');
      if (b.state === 'construction') h += `<div class="kv"><span>İnşaat kesesi</span><b>${fmtMoney(b.money)}</b></div>`;
    }
    h += `<h3>Geçmiş</h3><div class="thoughts">${[...b.history].reverse().map(t => `<div><time>G${Math.floor(t.t / DAY) + 1} ${fmtTime(t.t)}</time>${esc(t.text)}</div>`).join('')}</div>`;
    return h;
  }
  spark(arr) {
    const w = 260, h = 40, mx = Math.max(1, ...arr.map(Math.abs)), z = h / 2;
    const pts = arr.map((v, i) => `${(i / (arr.length - 1) * w).toFixed(1)},${(z - v / mx * (h / 2 - 3)).toFixed(1)}`).join(' ');
    return `<div class="muted small">Günlük kâr, son ${arr.length} gün</div><svg class="spark" viewBox="0 0 ${w} ${h}"><line x1="0" y1="${z}" x2="${w}" y2="${z}" stroke="rgba(255,255,255,.15)"/><polyline points="${pts}" fill="none" stroke="${VIZ.s1}" stroke-width="2"/></svg>`;
  }
  renderLog(reset) {
    const e = this.e, list = this.logTab === 'tx' ? e.log.tx : this.logTab === 'econ' ? e.log.econ : this.logTab === 'moral' ? e.log.moral : e.log.all, el = $('#log');
    if (reset) { el.innerHTML = ''; this.lastLogId = 0; this.lastList = list; }
    if (this.lastList !== list) { el.innerHTML = ''; this.lastLogId = 0; this.lastList = list; }
    const fresh = list.filter(x => x.id > this.lastLogId).slice(-80); if (!fresh.length) return;
    this.lastLogId = list[list.length - 1].id;
    const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 30;
    const frag = document.createDocumentFragment();
    for (const x of fresh) { const d = document.createElement('div'); d.className = 'ev ' + x.cat; d.innerHTML = `<time>[${fmtTime(x.t)}]</time> ${esc(x.text)}`; frag.appendChild(d); }
    el.appendChild(frag); while (el.children.length > 220) el.removeChild(el.firstChild);
    if (atBottom || reset) el.scrollTop = el.scrollHeight;
  }
  renderLabel() {
    const lab = $('#simLabel'), sel = this.sel;
    if (!sel || sel.type !== 'sim') { lab.style.display = 'none'; return; }
    const s = this.e.simById(sel.id), rp = s && this.r.chars.renderPos(s.id);
    if (!s || !rp || s.hidden) { lab.style.display = 'none'; return; }
    const p = this.r.worldToScreen(rp.x, this.e.world.groundAt(rp.x, rp.z) + 2.9, rp.z);
    if (!p.visible) { lab.style.display = 'none'; return; }
    lab.style.display = 'block'; lab.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -100%)`;
    const html = `<b style="color:${s.align.color}">●</b> <span class="pill" style="background:${(BRAINS[s.brain] || BRAINS.rules).color}">${(BRAINS[s.brain] || BRAINS.rules).short}</span> <b>${esc(s.first)}</b> <span>${esc(s.objective)}</span>`; if (lab.dataset.h !== html) { lab.innerHTML = html; lab.dataset.h = html; }
  }
}
