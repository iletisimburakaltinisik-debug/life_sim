// =====================================================================
// BAŞLANGIÇ KOŞULLARI EKRANI — ayrıntılı senaryo ayarları
// =====================================================================
import { defaultConfig, mergeConfig, PRESETS } from '../core/config.js';
import { MORAL_TRAITS, PERS_TR, SEASONS, ALIGN, alignOf, RNG, clamp } from '../core/constants.js';

const pct = v => '%' + Math.round(v * 100);
const x = v => '×' + (+v).toFixed(2).replace(/\.?0+$/, '');
const TABS = [
  { id: 'general', name: '🏘️ Genel' }, { id: 'economy', name: '💰 Ekonomi & Politika' }, { id: 'world', name: '🌲 Dünya & Zaman' },
  { id: 'moral', name: '⚖️ Ahlak & Toplum' }, { id: 'people', name: '🧠 Kişilik' }, { id: 'ai', name: '🧠 Yapay Zekâ' }, { id: 'orcs', name: '🪓 Orklar & Sağlık' }, { id: 'audio', name: '🔊 Ses & Uyarılar' }, { id: 'gfx', name: '🎨 Grafik' },
];
const F = [
  { tab: 'general', h: 'Nüfus' },
  { tab: 'general', p: 'seed', l: 'Ada tohumu', d: 'Aynı tohum aynı adayı üretir; yaşam yine de her seferinde farklı akar', type: 'seed' },
  { tab: 'general', p: 'names', l: 'İsim kültürü', type: 'select', opts: { mixed: 'Karışık', turkish: 'Türkçe', medieval: 'Ortaçağ Avrupa' } },
  { tab: 'general', p: 'pop.initial', l: 'Başlangıç nüfusu', min: 20, max: 250, step: 5 },
  { tab: 'general', p: 'pop.max', l: 'Ada kapasitesi', d: 'İzole ada: göç yok; nüfus bu sınıra kadar doğumla artar', min: 50, max: 400, step: 10 },
  { tab: 'general', p: 'pop.skill', l: 'Başlangıç becerisi', d: 'Zanaat yeteneklerinin yaygınlığı', min: 0.2, max: 3, step: 0.1, f: x },
  { tab: 'general', p: 'pop.startBerries', l: 'Yanındaki erzak', d: 'Kişi başı ortalama böğürtlen', min: 0, max: 6, step: 1 },
  { tab: 'general', h: 'Aile ve yaşam' },
  { tab: 'general', p: 'life.daysPerYear', l: 'Bir yaş yılı (gün)', d: 'Sim\'lerin bir yaş büyümesi için geçen sim-günü (16 yaşında yetişkin)', min: 0.25, max: 6, step: 0.25 },
  { tab: 'general', p: 'life.fertility', l: 'Doğurganlık', d: 'Evli, aynı evde yaşayan ve tok çiftlerin çocuk sahibi olma hızı', min: 0, max: 3, step: 0.05, f: x },
  { tab: 'general', p: 'life.elderAge', l: 'Yaşlılık başlangıcı', d: 'Bu yaştan sonra yaşlılıktan ölüm riski artar', min: 40, max: 80, step: 1 },
  { tab: 'general', p: 'life.maxAge', l: 'En uzun ömür', min: 60, max: 110, step: 1 },
  { tab: 'general', h: 'İhtiyaçlar' },
  { tab: 'general', p: 'needs.hunger', l: 'Acıkma hızı', min: 0.5, max: 2, step: 0.05, f: x },
  { tab: 'general', p: 'needs.energy', l: 'Yorulma hızı', min: 0.5, max: 2, step: 0.05, f: x },

  { tab: 'economy', h: 'Servet dağılımı' },
  { tab: 'economy', p: 'pop.meanWealth', l: 'Ortalama birikim', d: 'Sıradan Sim\'in akçesi', min: 5, max: 200, step: 1 },
  { tab: 'economy', p: 'pop.inequality', l: 'Eşitsizlik', d: 'Log-normal yayılım (0.2 eşit · 1.4 çok eşitsiz)', min: 0.1, max: 1.5, step: 0.05 },
  { tab: 'economy', p: 'pop.wealthyPct', l: 'Varlıklı azınlık', d: 'Nüfusun yüzdesi', min: 0, max: 50, step: 1, f: v => '%' + v },
  { tab: 'economy', p: 'pop.wealthMin', l: 'Varlıklı: en az', min: 50, max: 1500, step: 10 },
  { tab: 'economy', p: 'pop.wealthMax', l: 'Varlıklı: en çok', min: 100, max: 3000, step: 10 },
  { tab: 'economy', h: 'Kasaba politikası' },
  { tab: 'economy', p: 'policy.treasury', l: 'Hazine başlangıcı', min: 0, max: 8000, step: 100 },
  { tab: 'economy', p: 'policy.taxRate', l: 'Satış vergisi', min: 0, max: 0.2, step: 0.005, f: pct },
  { tab: 'economy', p: 'policy.levyRate', l: 'Servet vergisi', d: 'Eşik üstü birikimden günlük', min: 0, max: 0.15, step: 0.005, f: pct },
  { tab: 'economy', p: 'policy.levyThreshold', l: 'Servet vergisi eşiği', min: 50, max: 1000, step: 10 },
  { tab: 'economy', p: 'policy.poorRelief', l: 'Yoksul yardımı', d: 'Hazine yoksullara sabah yardım dağıtır', type: 'check' },
  { tab: 'economy', p: 'policy.reliefThreshold', l: 'Yardım eşiği', d: 'Bu akçenin altındakiler yardım alır', min: 5, max: 80, step: 1 },
  { tab: 'economy', p: 'econ.productivity', l: 'Verimlilik', d: 'Tüm üretim ve inşaat hızı', min: 0.5, max: 2, step: 0.05, f: x },

  { tab: 'world', h: 'Arazi ve kaynaklar' },
  { tab: 'world', p: 'world.hills', l: 'Engebe', min: 0.3, max: 2, step: 0.05, f: x },
  { tab: 'world', p: 'world.forest', l: 'Orman yoğunluğu', min: 0.3, max: 2, step: 0.05, f: x },
  { tab: 'world', p: 'world.rocks', l: 'Taş yatakları', min: 30, max: 300, step: 5 },
  { tab: 'world', p: 'world.iron', l: 'Demir damarı sayısı', min: 0, max: 8, step: 1 },
  { tab: 'world', p: 'world.berries', l: 'Böğürtlen çalıları', min: 30, max: 350, step: 5 },
  { tab: 'world', p: 'world.river', l: 'Nehir genişliği', min: 0.6, max: 1.8, step: 0.05, f: x },
  { tab: 'world', h: 'Zaman ve iklim' },
  { tab: 'world', p: 'time.startSeason', l: 'Başlangıç mevsimi', type: 'select', opts: Object.fromEntries(SEASONS.map((s, i) => [i, s])), num: true },
  { tab: 'world', p: 'time.seasonDays', l: 'Mevsim uzunluğu (gün)', min: 2, max: 15, step: 1 },
  { tab: 'world', p: 'time.startHour', l: 'Başlangıç saati', min: 0, max: 23, step: 1, f: v => String(v).padStart(2, '0') + ':00' },
  { tab: 'world', p: 'weather.enabled', l: 'Değişken hava durumu', d: 'Yağmur, fırtına, kar, sis', type: 'check' },
  { tab: 'world', p: 'weather.rain', l: 'Yağış sıklığı', min: 0, max: 3, step: 0.1, f: x },

  { tab: 'moral', h: 'Ahlaki eğilim' },
  { tab: 'moral', p: 'moral.enabled', l: 'Ahlak sistemi', d: 'Suç, iyilik, adalet ve ahlaki kayma', type: 'check' },
  { tab: 'moral', p: 'moral.mean', l: 'Ortalama ahlak', d: '−100 zalim … +100 erdemli', min: -80, max: 80, step: 1 },
  { tab: 'moral', p: 'moral.spread', l: 'Ahlaki çeşitlilik', d: 'Dağılımın genişliği', min: 5, max: 70, step: 1 },
  { tab: 'moral', h: 'Davranış' },
  { tab: 'moral', p: 'moral.crimeRate', l: 'Suç eğilimi', d: 'Kötülerin hırsızlık/soygun/saldırı sıklığı', min: 0, max: 3, step: 0.05, f: x },
  { tab: 'moral', p: 'moral.kindness', l: 'Yardımseverlik', d: 'İyilerin sadaka, doyurma, gönüllülük sıklığı', min: 0, max: 3, step: 0.05, f: x },
  { tab: 'moral', p: 'moral.justice', l: 'Adalet gücü', d: 'Tanıkların ihbar ve yakalanma olasılığı', min: 0, max: 3, step: 0.05, f: x },
  { tab: 'moral', p: 'moral.jailHours', l: 'Pranga cezası (saat)', min: 1, max: 24, step: 1 },
  { tab: 'moral', p: 'moral.drift', l: 'Ahlaki kayma hızı', d: 'Deneyimlerin karakteri ne kadar değiştirdiği', min: 0, max: 3, step: 0.05, f: x },
  { tab: 'moral', p: 'moral.contagion', l: 'Sosyal bulaşma', d: 'Sohbet eden Sim\'lerin ahlakı birbirine yaklaşır', min: 0, max: 3, step: 0.05, f: x },
  { tab: 'moral', h: 'Ahlaki özellik ağırlıkları' },
  ...Object.keys(MORAL_TRAITS).map(k => ({ tab: 'moral', p: 'moral.traitWeights.' + k, l: `${MORAL_TRAITS[k].icon} ${MORAL_TRAITS[k].name}`, d: MORAL_TRAITS[k].desc, min: 0, max: 3, step: 0.1, f: x })),

  { tab: 'people', h: 'Birincil kişilik ağırlıkları' },
  ...Object.keys(PERS_TR).map(k => ({ tab: 'people', p: 'personality.' + k, l: PERS_TR[k], d: { Entrepreneurial: 'İşletme kurmaya meyilli', Ambitious: 'Çok çalışır, yükselmek ister', Lazy: 'Az çalışır, çok dinlenir', Frugal: 'Tasarruf eder, harcamaz', 'Risk-averse': 'Güvenli işleri tercih eder', Social: 'Sohbet ve arkadaşlık arar' }[k], min: 0, max: 3, step: 0.1, f: x })),

  { tab: 'ai', h: 'Beyin dağılımı (ağırlık)' },
  { tab: 'ai', p: 'ai.mix.rules', l: '⚙️ Kural tabanlı (if-else)', d: 'Orijinal sistem: sabit kurallar ve elle ayarlanmış skorlar', min: 0, max: 100, step: 1 },
  { tab: 'ai', p: 'ai.mix.utility', l: '📈 Utility AI', d: 'İhtiyaç eğrileri + çarpımsal fayda + atalet', min: 0, max: 100, step: 1 },
  { tab: 'ai', p: 'ai.mix.goap', l: '🗺️ GOAP', d: 'Hedef seçimi + A* ile eylem planlama', min: 0, max: 100, step: 1 },
  { tab: 'ai', p: 'ai.mix.ppo', l: '🤖 PPO (RL)', d: 'Önceden eğitilmiş pekiştirmeli öğrenme politikası (çıkarım)', min: 0, max: 100, step: 1 },
  { tab: 'ai', p: 'ai.mix.ppoWealth', l: '💰 PPO-Servet', d: 'Hedefi yalnızca azami servet olan ayrı eğitilmiş PPO politikası', min: 0, max: 100, step: 1 },
  { tab: 'ai', p: 'ai.mix.bandit', l: '🎰 LinUCB bandit', d: 'Simülasyon sırasında anında öğrenen hızlı model', min: 0, max: 100, step: 1 },
  { tab: 'ai', h: 'Organiklik ve öngörülemezlik' },
  { tab: 'ai', p: 'chaos.entropy', l: '🎲 Öngörülemez yaşam', d: 'Rastgelelik her saat gerçek (kriptografik) entropiyle karışır; aynı tohum bile farklı hayatlar üretir', type: 'check' },
  { tab: 'ai', p: 'chaos.individuality', l: '🧬 Bireysellik', d: 'Kişisel eylem eğilimleri, mizaç, ruh hâli, kişisel deneyim ve sıkılma (kural tabanlılar hariç)', min: 0, max: 2, step: 0.05, f: x },
  { tab: 'ai', p: 'chaos.events', l: '⚡ Dünya olayları', d: 'Şenlik, bereket, kuraklık, kurtlar, define, yangın, ozan, fare salgını', min: 0, max: 3, step: 0.05, f: x },
  { tab: 'ai', p: 'ai.freeWill', l: '🕊️ Özgür irade', d: 'Yapay zekâlı Sim\'ler iyi ya da kötü olmayı kendileri seçer: suç ve iyilik eylemleri maskelerinde hep açıktır, karar modeli tercih eder (kural tabanlılar eski eşikleri kullanır)', type: 'check' },
  { tab: 'ai', p: 'ai.inherit', l: 'Beynin çocuğa geçme olasılığı', d: 'Doğan çocuk bu olasılıkla bir ebeveyninin beynini alır; kalanı mutasyondur (başlangıç dağılımından rastgele beyin). %100 = saf doğal seçilim: hangi beyin türü uzun vadede hayatta kalıyor, İzleme Merkezi → Yapay zekâ → Doğal seçilim', min: 0, max: 1, step: 0.05, f: pct },
  { tab: 'orcs', h: 'Nehrin doğusundaki Orklar' },
  { tab: 'orcs', p: 'orcs.enabled', l: 'Ork obası', d: 'Nehrin karşı yakasında kendi ekonomisiyle yaşayan ork klanı', type: 'check' },
  { tab: 'orcs', p: 'orcs.initial', l: 'Başlangıç ork nüfusu', min: 10, max: 150, step: 5 },
  { tab: 'orcs', p: 'orcs.meanWealth', l: 'Orkların ortalama birikimi', min: 5, max: 150, step: 1 },
  { tab: 'orcs', p: 'orcs.treasury', l: 'Klan hazinesi', min: 0, max: 5000, step: 100 },
  { tab: 'orcs', p: 'orcs.relation', l: 'Başlangıç ilişkisi', d: '−100 kan davası … +100 dostluk (−30 altı: gerginlik, ticaret kapalı)', min: -90, max: 60, step: 1 },
  { tab: 'orcs', p: 'orcs.aggression', l: 'Ork saldırganlığı', d: 'Ekonomileri iyiyken baskın düzenleme ve haraç isteme eğilimi', min: 0, max: 3, step: 0.05, f: x },
  { tab: 'orcs', p: 'orcs.humanAggression', l: 'İnsan saldırganlığı', d: 'Kasaba lordlarının ork topraklarına göz dikme eğilimi', min: 0, max: 3, step: 0.05, f: x },
  { tab: 'orcs', h: 'Sağlık ve ölüm' },
  { tab: 'orcs', p: 'health.starveHours', l: 'Açlıktan ölüm süresi (saat)', d: 'Tokluğu sıfırda bu kadar saat kalan ölür', min: 12, max: 96, step: 2 },
  { tab: 'orcs', p: 'health.disease', l: 'Salgın şiddeti', d: 'Çürüyen cesetlerden, açlıktan ve temastan hastalık yayılımı', min: 0, max: 3, step: 0.05, f: x },
  { tab: 'orcs', p: 'health.burialFee', l: 'Cenaze ücreti', d: 'Her gömme için hazinenin Cenaze Evi\'ne ödediği akçe', min: 0, max: 40, step: 1 },
  { tab: 'audio', h: 'Ses' },
  { tab: 'audio', p: 'audio.enabled', l: 'Ses açık', d: 'Tüm sesler tarayıcıda sentezlenir (N tuşu: sessiz)', type: 'check' },
  { tab: 'audio', p: 'audio.master', l: 'Ana ses düzeyi', min: 0, max: 1, step: 0.05, f: pct },
  { tab: 'audio', p: 'audio.ambient', l: 'Ortam sesleri', d: 'Rüzgâr, yağmur, kuşlar, cırcır böcekleri, ateş, atölyeler', min: 0, max: 1, step: 0.05, f: pct },
  { tab: 'audio', p: 'audio.sfx', l: 'Olay sesleri', d: 'Suç, iyilik, açılış, iflas, gök gürültüsü', min: 0, max: 1, step: 0.05, f: pct },
  { tab: 'audio', p: 'audio.musicOn', l: 'Müzik', d: 'Oyunun durumuna göre değişen, kod içinde üretilen ortaçağ müziği (gündüz, gece, savaş, yas, şenlik)', type: 'check' },
  { tab: 'audio', p: 'audio.music', l: 'Müzik düzeyi', min: 0, max: 1, step: 0.05, f: pct },
  { tab: 'audio', p: 'audio.spatial', l: 'Uzamsal ses (HRTF)', d: 'Sesler kameraya göre konumlanır; kapalıyken daha hafif stereo kaydırma', type: 'check' },
  { tab: 'audio', p: 'audio.reverb', l: 'Ortam yankısı', d: 'Açık arazi, köy, orman ve maden yankıları', type: 'check' },
  { tab: 'audio', p: 'audio.voices', l: 'İnsan ve ork sesleri', d: 'Efor homurtusu, acı, şaşkınlık, kahkaha, savaş narası', type: 'check' },
  { tab: 'audio', h: 'Uyarılar' },
  { tab: 'audio', p: 'alerts.enabled', l: 'Uyarı bildirimleri', d: 'Önemli olaylar köşede belirir; tıklayınca kamera oraya gider (B tuşu)', type: 'check' },
  { tab: 'audio', p: 'alerts.sound', l: 'Uyarı sesleri', type: 'check' },
  { tab: 'audio', p: 'alerts.crime', l: '🚨 Suç ve adalet', type: 'check' },
  { tab: 'audio', p: 'alerts.good', l: '🤲 İyilik ve karakter değişimi', type: 'check' },
  { tab: 'audio', p: 'alerts.econ', l: '💼 İşletme açılış ve iflasları', type: 'check' },
  { tab: 'audio', p: 'alerts.life', l: '🧳 Göç, mevsim ve hava', type: 'check' },
  { tab: 'audio', p: 'alerts.war', l: '⚔️ Savaş, baskın ve diplomasi', type: 'check' },
  { tab: 'audio', p: 'alerts.death', l: '💀 Ölüm, cenaze ve salgın', type: 'check' },
  { tab: 'audio', p: 'alerts.thresholds', l: '⚠️ Eşik uyarıları', d: 'Açlık, konut krizi, hazine, suç dalgası, nüfus eşikleri', type: 'check' },
  { tab: 'gfx', h: 'Görüntü kalitesi' },
  { tab: 'gfx', p: 'gfx.physics', l: 'Fizik ayrıntısı', d: 'Yaylı animasyon, parçalar, ragdoll, kumaş, ayak IK. Yalnızca görseldir, simülasyonu etkilemez', type: 'select', opts: { high: 'Yüksek', low: 'Düşük (IK, ikincil hareket yok)', off: 'Kapalı (eski animasyon)' } },
  { tab: 'gfx', p: 'gfx.ragdoll', l: 'Ragdoll ölüm', d: 'Ölen Sim son pozundan, darbe yönünde fiziksel olarak yığılır', type: 'check' },
  { tab: 'gfx', p: 'gfx.cloth', l: 'Kumaş (bayraklar)', d: 'Meydan ve pazar bayrakları rüzgârda dalgalanır', type: 'check' },
  { tab: 'gfx', p: 'gfx.charModel', l: 'Sim modeli', d: 'İskeletli: tüm beden tek ağ, kemikler GPU dokusunda, uzaklığa göre 3 ayrıntı düzeyi (daha az çizim çağrısı). Parçalı: eski 31 parçalı model (WebGPU her zaman bunu kullanır)', type: 'select', opts: { skinned: 'İskeletli + LOD (önerilen)', parts: 'Parçalı (eski, yedek)' } },
  { tab: 'gfx', p: 'gfx.footIK', l: 'Ayak IK', d: 'Eğimli zeminde ayaklar zemine basar, kalça alçalır', type: 'check' },
  { tab: 'gfx', p: 'gfx.backend', l: 'Çizim arka ucu', d: 'WebGPU deneyseldir: bloom, ortam ışığı ve bazı shader efektleri devre dışı kalır; desteklenmezse otomatik WebGL', type: 'select', opts: { webgl: 'WebGL (önerilen)', webgpu: 'WebGPU (deneysel)' } },
  { tab: 'gfx', p: 'gfx.quality', l: 'Kalite ön ayarı', d: 'Gölge çözünürlüğü, çimen yoğunluğu, ışık sayısı', type: 'select', opts: { low: 'Düşük', medium: 'Orta', high: 'Yüksek', ultra: 'Ultra' } },
  { tab: 'gfx', p: 'gfx.bloom', l: 'Parlama (bloom) & renk derecelendirme', type: 'check' },
  { tab: 'gfx', p: 'gfx.weatherFx', l: 'Hava efektleri', d: 'Yağmur, kar, ateş böcekleri, yapraklar, kuşlar', type: 'check' },
  { tab: 'gfx', p: 'gfx.clouds', l: 'Hacimli bulutlar', type: 'check' },
];

const get = (o, p) => p.split('.').reduce((a, k) => a?.[k], o);
const set = (o, p, v) => { const ks = p.split('.'); let a = o; for (let i = 0; i < ks.length - 1; i++) a = a[ks[i]] = a[ks[i]] || {}; a[ks.at(-1)] = v; };

export function showSetup(onStart) {
  let cfg = defaultConfig(), preset = 'balanced';
  try { const saved = JSON.parse(localStorage.getItem('lw-config') || 'null'); if (saved) { cfg = mergeConfig(defaultConfig(), saved.cfg); preset = saved.preset || null; cfg.seed = Math.floor(Math.random() * 1e6); } } catch (e) { /* depolama yok */ }
  const root = document.getElementById('setup');
  const $ = s => root.querySelector(s);
  let tab = 'general';
  const renderPresets = () => {
    $('#presets').innerHTML = Object.entries(PRESETS).map(([k, p]) => `<button class="preset ${k === preset ? 'on' : ''}" data-preset="${k}"><b>${p.name}</b><span>${p.desc}</span></button>`).join('');
  };
  const fieldHtml = f => {
    if (f.h) return `<h3>${f.h}</h3>`;
    const v = get(cfg, f.p), id = 'f_' + f.p.replace(/\./g, '_');
    const lab = `<label for="${id}">${f.l}${f.d ? `<small>${f.d}</small>` : ''}</label>`;
    if (f.type === 'check') return `<div class="field check">${lab}<input type="checkbox" id="${id}" data-p="${f.p}" ${v ? 'checked' : ''}></div>`;
    if (f.type === 'select') return `<div class="field">${lab}<select id="${id}" data-p="${f.p}" ${f.num ? 'data-num="1"' : ''}>${Object.entries(f.opts).map(([k, n]) => `<option value="${k}" ${String(v) === String(k) ? 'selected' : ''}>${n}</option>`).join('')}</select><span></span></div>`;
    if (f.type === 'seed') return `<div class="field">${lab}<input type="number" id="${id}" data-p="${f.p}" data-num="1" value="${v}"><button type="button" id="rerollSeed" title="Rastgele tohum">🎲</button></div>`;
    return `<div class="field">${lab}<input type="range" id="${id}" data-p="${f.p}" data-num="1" min="${f.min}" max="${f.max}" step="${f.step}" value="${v}"><output>${(f.f || (a => a))(v)}</output></div>`;
  };
  const renderPanes = () => {
    $('#stabs').innerHTML = TABS.map(t => `<button data-stab="${t.id}" class="${t.id === tab ? 'on' : ''}">${t.name}</button>`).join('');
    $('#spanes').innerHTML = TABS.map(t => `<div class="spane ${t.id === tab ? 'on' : ''}" data-pane="${t.id}">${F.filter(f => f.tab === t.id).map(fieldHtml).join('')}</div>`).join('');
  };
  const renderSummary = () => {
    // ahlak dağılımı önizlemesi (normal dağılım örneklemi)
    const r = new RNG(cfg.seed), bins = new Array(20).fill(0);
    for (let i = 0; i < 600; i++) { const m = clamp(cfg.moral.mean + r.normal() * cfg.moral.spread, -100, 99.9); bins[Math.floor((m + 100) / 10)]++; }
    const mx = Math.max(...bins);
    const hist = bins.map((b, i) => `<i style="height:${Math.max(2, b / mx * 100)}%;background:${alignOf(i * 10 - 95).color}" title="${i * 10 - 100}…${i * 10 - 90}"></i>`).join('');
    const p = cfg.pop;
    $('#summary').innerHTML = `<h3 style="margin-top:0">Özet</h3>
      <div class="kv"><span>Senaryo</span><b>${preset ? PRESETS[preset].name : 'Özel'}</b></div>
      <div class="kv"><span>Yerleşimci</span><b>${p.initial} (azami ${p.max})</b></div>
      <div class="kv"><span>Ortalama birikim</span><b>${p.meanWealth} akçe</b></div>
      <div class="kv"><span>Varlıklı azınlık</span><b>%${p.wealthyPct} · ${p.wealthMin}–${p.wealthMax}</b></div>
      <div class="kv"><span>Hazine</span><b>${cfg.policy.treasury} akçe</b></div>
      <div class="kv"><span>Başlangıç</span><b>${SEASONS[cfg.time.startSeason]}, ${String(cfg.time.startHour).padStart(2, '0')}:00</b></div>
      <div class="kv"><span>Orklar</span><b>${cfg.orcs.enabled ? `${cfg.orcs.initial} ork · ilişki ${cfg.orcs.relation}` : 'yok'}</b></div>
      <div class="kv"><span>Ahlak</span><b>${cfg.moral.enabled ? `ort. ${cfg.moral.mean} ± ${cfg.moral.spread}` : 'kapalı'}</b></div>
      <div class="muted small">Beklenen ahlak dağılımı</div><div class="mhist">${hist}</div>
      <div class="mscale"><span>Zalim</span><span>Nötr</span><span>Erdemli</span></div>
      <button class="start" id="btnStart">▶ Simülasyonu Başlat</button>
      <button id="btnReset">Varsayılanlara dön</button>
      <div class="help">Kısayollar: Boşluk duraklat · 1–4 hız · Tab izleme merkezi · M ahlak görünümü · N ses · B uyarılar · F takip · C kamera</div>`;
  };
  const renderAll = () => { renderPresets(); renderPanes(); renderSummary(); };
  root.addEventListener('click', ev => {
    const pb = ev.target.closest('[data-preset]');
    if (pb) { preset = pb.dataset.preset; const seed = cfg.seed, gfx = cfg.gfx; cfg = mergeConfig(defaultConfig(), structuredClone(PRESETS[preset].patch)); cfg.seed = seed; cfg.gfx = gfx; renderAll(); return; }
    const tb = ev.target.closest('[data-stab]'); if (tb) { tab = tb.dataset.stab; renderPanes(); return; }
    if (ev.target.id === 'rerollSeed') { cfg.seed = Math.floor(Math.random() * 1e6); renderPanes(); renderSummary(); return; }
    if (ev.target.id === 'btnReset') { preset = 'balanced'; const gfx = cfg.gfx; cfg = defaultConfig(); cfg.gfx = gfx; renderAll(); return; }
    if (ev.target.id === 'btnStart') {
      try { localStorage.setItem('lw-config', JSON.stringify({ cfg, preset })); } catch (e) { /* depolama yok */ }
      root.style.display = 'none'; onStart(structuredClone(cfg));
    }
  });
  root.addEventListener('input', ev => {
    const el = ev.target; if (!el.dataset.p) return;
    let v = el.type === 'checkbox' ? el.checked : el.dataset.num ? +el.value : el.value;
    set(cfg, el.dataset.p, v);
    const f = F.find(q => q.p === el.dataset.p); const out = el.parentElement.querySelector('output'); if (out && f) out.textContent = (f.f || (a => a))(v);
    if (el.dataset.p !== 'seed' && !el.dataset.p.startsWith('gfx')) { preset = null; renderPresets(); }
    renderSummary();
  });
  renderAll();
  root.style.display = 'flex';
}
