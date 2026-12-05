# ⚜ Yaşayan Dünya — Otonom Ortaçağ Medeniyeti

Tarayıcıda çalışan, kendi kendine işleyen bir ortaçağ vadisi simülasyonu. Yüzlerce otonom Sim; çalışır, ticaret yapar, işletme kurar, ev inşa eder, sosyalleşir — ve artık **iyilik ya da kötülük** de yapar.

## Çalıştırma

Derleme adımı yok; ES modülleri doğrudan tarayıcıda yüklenir. Modüller `file://` üzerinden yüklenemediği için basit bir yerel sunucu gerekir:

```bash
python3 -m http.server 8000
```

Ardından `http://localhost:8000` adresini açın. Three.js, `index.html` içindeki import map ile CDN'den (jsDelivr) yüklenir.

- `?quick` parametresi ayar ekranını atlayıp varsayılan senaryoyu başlatır (`?quick&quality=low&seed=42`, WebGPU denemek için `&backend=webgpu`, fizik ayrıntısı için `&physics=off|low|high`, nüfus için `&pop=250`).
- Sim modeli testi (three.js gerekir): `THREE_DIR=/yol/node_modules/three node tools/test_models.mjs`.
- Sim model galerisi (simülasyonsuz, bütün beden çeşitleri ve uç pozlar): `tools/gallery.html` (`?view=side`, `&focus=N`, `&lod=1` gibi parametrelerle).
- Doğal seçilim deneyi (beyin türleri soydan soya): `node tools/evolve_brains.mjs [gün=200] [tohum=3] [kalıtım=1] [nüfus=200]`; rapor `models/evolve_report.json`.
- Fizik ve ses testleri: `node tools/test_physics.mjs`. Tarayıcıda ses öz testi: konsolda `await LIVING_WORLD.ui.audio.selfTest()`.

## Özellikler

- **Ayrıntılı başlangıç koşulları:** 6 hazır senaryo (Dengeli Vadi, Ütopya, Distopya, Kıtlık, Altın Çağ, Haydut Kasabası) ve 60'tan fazla ayar — nüfus, servet dağılımı ve eşitsizlik, vergi/yardım politikası, arazi ve kaynaklar, mevsim ve hava, ahlak eğilimi, kişilik ağırlıkları, grafik kalitesi.
- **Ahlak sistemi:** Her Sim'in −100 (zalim) ile +100 (erdemli) arası bir ahlak puanı, bir ahlaki özelliği (Cömert, Dürüst, Merhametli, Pragmatik, Açgözlü, Hilekâr, Zalim) ve itibarı vardır.
  - Kötü eylemler: yankesicilik, gece dükkân soygunu, saldırı, açgözlü işverenlerin fiyat şişirmesi ve ücret kesmesi.
  - İyi eylemler: sadaka, açları doyurma, komşu evine gönüllü inşaat, hazineye bağış, kira borcunu affetme.
  - Adalet: tanıklar ihbar eder; yakalananlar para cezası öder ve meydandaki prangada bekler. İtibarı yerle bir olan tekrarlayan suçlular sürgün edilebilir.
  - Ahlaki kayma: açlık, evsizlik, işsizlik ve mağduriyet insanları kötüye; yardım görmek iyiye iter. Sohbet eden Sim'lerin ahlakı birbirine yaklaşır (sosyal bulaşma).
- **İzleme Merkezi** (`Tab`): KPI kutuları, nüfus/istihdam/ahlak/ihtiyaç zaman serileri, para arzı, fiyatlar, Gini, servet dağılımı, kâr ve üretim grafikleri, hizalama dağılımı, en erdemli/en zalim listeleri, sıralanabilir ve filtrelenebilir Sim ve işletme tabloları, aranabilir olay günlüğü.
- **Oyun kalitesinde karakterler ve animasyon:** Kalça, gövde, boyun, burunlu ve kulaklı baş, kaşlı gözler, eklemli kol/dirsek/el ve bacak/diz/ayak; saç, sakal, şapka, kukuleta, etek ve göbek çeşitleri; orklarda diş ve kalkan. İş animasyonları gerçek hareket döngüleriyle oynar: balta kaldırılıp vurulur, kazma taşa iner, kılıç iki farklı kombinasyonla savrulur, çekiç ve kürek ritimle çalışır. Vurma anında etki doğar: odun yongaları ve ağaç sarsıntısı, taş parçaları ve kıvılcım, kan ve çelik kıvılcımı, toprak ve adım tozu, uzaklığa göre kısılan balta/çelik/taş sesleri. Kesilen ağaç yer çekimiyle devrilir, yere çarpınca toz halkası çıkarır; ölen Sim önce yere yığılır, sonra ceset olur.
- **Skybox:** saat, güneş ve havaya göre renklenen gökyüzü kubbesi; ufukta boyanmış üç katmanlı dağ silüetleri ve deniz pusu, yüksek irtifada sirrus ve kümülüs bulut kuşağı.
- **Büyük ada:** Harita 192×192 hücreye (eskisinin yaklaşık 2,25 katı alan) çıktı: 5 köprü, 320 kaya, 380 böğürtlen çalısı, yaklaşık 2.500 ağaç.
- **WebGL ve deneysel WebGPU:** Varsayılan çizici WebGL 2'dir. Ayar ekranında **Grafik → Çizim arka ucu** ya da `?quick&backend=webgpu` ile Three.js WebGPURenderer seçilebilir. WebGPU yolunda bloom, IBL ortam ışığı, özel shader'lar (rüzgâr salınımı, su dalgası) ve nokta tabanlı efektler (kıvılcım, yıldız, kar) kapalıdır. Tarayıcı WebGPU desteklemiyorsa ya da çalışırken hata verirse simülasyon aynı ayarlarla otomatik olarak WebGL'de yeniden başlar ve bunu günlüğe yazar.
- **Görsel iyileştirmeler:** gökyüzünden ortam aydınlatması (IBL), bloom ve renk derecelendirme, yakınlaştırmaya göre keskinleşen gölgeler, gece fenerleri ve dinamik nokta ışık havuzu, derinliğe göre renklenen su ve kıyı köpüğü, gölge düşüren hacimli bulutlar, yağmur, kar, sis, fırtına ve şimşek, ateş böcekleri, sonbahar yaprakları, kuş sürüleri, rüzgârla sallanan bitki örtüsü, yeni karakter animasyonları (sinsi yürüyüş, çalma, kavga, yardım etme, pranga) ve ahlak halkaları (`M`).

- **Orklar:** Nehrin doğusunda kendi ekonomisi, hazinesi, işletmeleri ve evleriyle yaşayan bir ork klanı. İki halk birbirinin topraklarına yerleşemez, birbirinin işletmesinde çalışamaz. Barışta ticaret yapar ve dostluk kurarlar; bu ilişkiyi iyileştirir. Sınır olayları, haraç talepleri ve toprak iddiaları ilişkiyi bozar. İlişki −30'un altına düşünce ticaret kapanır, −60'ın altında savaş başlar. Ekonomisi güçlü olan taraf baskın düzenler: savaşçılar nehri geçer, savunucularla çarpışır, işletmeleri yağmalar. Ağır kayıplar ateşkese yol açabilir.
- **İzole ada:** Vadi denizle çevrili bir adadır; göç yoktur, nüfus yalnızca doğumla artar (ada kapasitesine kadar). Sürgün edilenler sandalla adadan kovulur.
- **Aile, doğum ve yaşlanma:** Birbirini seven iki yetişkin evlenir. Aynı evde yaşayan, karnı tok çiftler kolayca çocuk sahibi olur; toplumda kıtlık varsa doğurganlık düşer. Çocuklar anne-babalarıyla yaşar, onlar tarafından beslenir, oynar ve 16 yaşında yetişkin olur. Görünüm, kişilik ve ahlak kısmen ebeveynlerden gelir. Herkes yaşlanır (varsayılan: 1 sim-günü = 1 yaş); yaşlılar bastonla kambur yürür, 68'de emekli olur ve yaşlılıktan ölür.
- **Miras:** Ölenin evi, işletmeleri, hisseleri ve parası çocuklarına (yoksa eşine) kalır. Varissiz ya da sahipsiz evler, ahlakı yüksek ama durumu kötü kişilere verilir.
- **Ölüm, cenaze ve salgın:** Uzun süre aç kalanlar ve ağır hastalar artık göç etmez, ölür. Cenaze Evi açan Sim'lerin cenazecileri cesetleri mezarlığa gömer; her gömme için ırkın hazinesi ücret öder. Hazine boşsa cesetler sokakta çürür ve çevresine hastalık yayar. Hastalık açlık ve temasla da bulaşır.
- **Arayüzü düzenleme:** Üst çubuktaki ⚙ ile istenmeyen istatistikler, sol panel bölümleri, denetçi, günlük ve bildirimler gizlenebilir. Sol paneldeki başlıklara tıklayınca bölümler daralır. Seçimler hatırlanır.
- **Yapay zekâ beyinleri:** Her Sim'in bir karar modeli var ve her yerde etiketli: Kural tabanlı (if-else, orijinal sistem), Utility AI, GOAP (hedef + A* planlama), PPO (iyilik hâline göre önceden eğitilmiş pekiştirmeli öğrenme politikası), PPO-Servet (yalnızca azami servet hedefiyle eğitilmiş ayrı politika) ve LinUCB bandit (oyun sırasında anında öğrenir). Dağılım başlangıç ekranından ayarlanır; denetçi her kararın gerekçesini (skorlar, olasılıklar, GOAP planı, ödül) gösterir; İzleme Merkezi'nde beyinler karşılaştırılır. Ayrıntılar: `docs/YAPAY_ZEKA_PLANI.md`. PPO'yu yeniden eğitmek: `node tools/train_ppo.mjs 8` (servet modeli: `node tools/train_ppo.mjs 8 12 wealth`), karşılaştırmak: `node tools/eval_brains.mjs 20 4`.
- **Doğal seçilim:** Çocuklar beyin türünü anne ya da babasından alır (olasılık başlangıç ekranındaki **Yapay Zekâ → Beynin çocuğa geçme olasılığı** ile ayarlanır, kalanı rastgele bir türe mutasyondur). Ada dış göçe kapalı olduğundan, uzun simülasyonlarda hangi karar modelinin soyunun büyüdüğü ve hangisinin tükendiği görülür. **İzleme Merkezi → Yapay zekâ** sekmesindeki *Doğal seçilim* kartları soyların nüfus eğrisini, nüfustaki payını ve soy tablosunu gösterir: kurucu sayısı, doğum, ölüm, en ileri nesil ve tükenme günü. 3 tohum × 250 gün, %100 kalıtım ile yapılan denemede PPO soyu nüfusun ortalama %96,5'ini oluşturdu ve her tohumda birinci oldu. Utility AI ve GOAP soyları her tohumda tükendi.
- **Özgür irade (ahlakı kendileri seçer):** Yapay zekâ beyinli Sim'lerde (Utility, GOAP, PPO, PPO-Servet, bandit) suç ve iyilik eylemleri ahlak puanına bakılmaksızın aday listesinde hep açıktır; iyi ya da kötü olmayı karar modelleri ve deneyimleri belirler. Ahlak puanı yalnızca tercihi etkiler, yapılan eylemler de puanı değiştirir. Kural tabanlı Sim'ler eski eşikleri kullanır. Başlangıç ekranındaki **Yapay Zekâ → Özgür irade** ile kapatılabilir.
- **Organik ve öngörülemez yaşam:** Ada tohumdan gelir ama yaşam gerçek entropiyle akar; aynı tohum bile her seferinde farklı bir tarih üretir. Sim'lerin kişisel eğilimleri, mizaçları, ruh hâlleri, kişisel deneyimleri ve sıkılmaları vardır; şenlik, kuraklık, kurt saldırısı, define, yangın gibi rastgele dünya olayları yaşanır.
- **Sim modeli altyapısı:** Bütün beden tek ağ olarak çizilir. Kemik matrisleri her kare bir GPU dokusuna yazılır ve kameraya uzaklığa göre 3 ayrıntı düzeyi (LOD) kullanılır. Karakterlerin çizim çağrısı 62'den 3–7'ye iner, görünüş eskisiyle aynı kalır. WebGPU'da ve **Grafik → Sim modeli** ayarıyla eski parçalı model kullanılır. Yol haritası: `docs/SIM_MODEL_CILA_PLANI.md`.
- **Anatomi (Sim modeli Aşama 2):** Gövde, kollar ve bacaklar eklemlerde iki kemikle harmanlanan kesintisiz tüplerdir. Kas, kilo, kadın, yaş ve gebelik biçimleri Sim'in becerisinden, beslenmesinden ve yaşından gelir. Ellerde parmaklar var: alet tutarken kavrar, savaşta yumruk yapar, konuşurken işaret eder. Ayakkabı ya da çıplak ayak, ayrı boyun, ork başı ve üç tür ork dişi var. Bebekler kundakta, annesinin kucağında ya da sırtında taşınır.
- **Fizik ve organik animasyon (yalnızca görsel; simülasyonu etkilemez):**
  - Pozlar yaylarla geçer: aşma, gecikmeli takip, geri yaylanma. Gençler çevik, yaşlılar ağır, yorgunlar gecikmeli hareket eder.
  - Adım fazı katedilen mesafeye bağlıdır, ayaklar kaymaz. Eğimde ayak IK devreye girer: kalça alçalır, yukarıdaki ayak dizden bükülür, ayak zemine paralel basar.
  - Uzun saç ve etek ivmeyle ve rüzgârla sallanır. Göz kırpma, yorgunluğa göre nefes, boşta ağırlık aktarma var.
  - Baş; konuşulan kişiye, yakındaki düşmana ya da yeni bir olaya döner.
  - Ruh hâli ve ahlak yürüyüşe yansır: üzgünler başı önde, mutlular zıplayarak, zalimler sinsice yürür.
  - Yapay zekâ seçenekler arasında kalınca Sim duraksar, başını kaşıyıp etrafına bakınır.
  - İşte tempo enerjiye göre değişir. Iska, alın silme, odunda saplı kalan balta, taştan geri tepen kazma görülür.
  - Savaşta darbe yönünde sarsılma ve kalkanla blok var. Ölen Sim 15 eklemli verlet ragdoll ile darbe yönüne yığılır.
  - Yonga, kabuk, taş, cevher, toprak, yaprak, kan, su damlası, kıvılcım, tahta ve saman fizikli parçalar olarak seker, yuvarlanır, suya düşünce halka yapar.
  - Ağaçlar pivot dinamiğiyle kesenin tersine devrilir ve seker; kayalar kazıldıkça kararır.
  - Meydan ve pazar bayrakları verlet kumaştır ve tek bir rüzgâr alanına bağlıdır.
  - İnşaat parçaları yerine oturur; yağma ve yıkımda tahta ve saman savrulur.
  - Yağmurda zemin koyulaşıp parlar; çamurda adımlar su sıçratır, karda iz kalır.
  - Ayrıntı düzeyi ayar ekranından seçilir (**Grafik → Fizik ayrıntısı**, ragdoll, kumaş, ayak IK).
- **Ses motoru 2.0 (dosyasız, Web Audio ile sentezlenir):**
  - Her ses kameraya göre konumlanır (HRTF). Uzaklıkla kısılır ve boğuklaşır, bina arkasında örtülür.
  - Ortama göre yankı vardır: açık arazi, köy, orman, maden.
  - Vuruşlar malzeme ve darbe gücüyle modal sentezlenir; her ağaç ve kaya kendi tınısıyla çalar.
  - Adımlar zemin türüne göre değişir: çimen, toprak, taş meydan, köprü tahtası, kar, çamur.
  - Diğer olay sesleri:
    - Vuruştan önce savuruş.
    - Ağaçta gıcırtı, çatırtı ve gümbürtü.
    - Yere düşen parçaların tıkırtısı ve su sıçraması.
    - Kalkan bloğu, isabet ve ceset düşüşü.
    - Yıkım ve yağma.
  - Formant sentezli insan ve ork sesleri: efor, acı, şaşkınlık, kahkaha, savaş narası, ölüm iniltisi.
  - Hayvanlar: kurt olayında uluma, çiftliklerde tavuk ve inek, evlerde köpek.
  - Ortam katmanları: deniz, nehir, yaprak hışırtısı, pazar uğultusu, çatıda yağmur. Fırın, demirhane ve kamp ateşinde çıtırtı duyulur.
  - Şafakta ve öğlende çan, cenazede yas çanı, obada davul, baskında savaş davulu çalar.
  - Durumlara göre uyarlanan müzik (gündüz, gece, savaş, yas, şenlik) kod içinde üretilir: Dorian, Mixolydian, Aeolian ve Phrygian modlarında Karplus-Strong lavta, flüt, drone ve davul.
  - Önemli olaylarda ortam sesi kısılır (ducking). Ses havuzu en fazla 32 eş zamanlı ses çalar ve yüksek hızda olayları inceltir.
  - Bildirim sesleri (suç, yakalanma, iyilik, açılış, iflas, mevsim) eskisi gibidir.
- **Uyarılar:** önemli olaylar (yakalanma, soygun, iflas, yeni işletme, sürgün, mevsim, fırtına) ve eşik aşımları (açlık, konut krizi, hazine, suç dalgası, nüfus eşikleri) köşede bildirim olarak çıkar; sık olaylar birleştirilir, tıklayınca kamera olay yerine gider. Kategoriler ve ses düzeyleri ayar ekranından seçilir.

## Kısayollar

| Tuş | İşlev |
|---|---|
| `Boşluk` | Duraklat / devam |
| `1` `2` `3` `4` | Hız 1× / 2× / 5× / 10× |
| `Tab` / `G` | İzleme Merkezi |
| `M` | Halkalar: ahlak → beyin → kapalı |
| `K` | Sinematik kamera |
| `N` | Sesi aç / kapat |
| `B` | Uyarıları aç / kapat |
| `F` | Seçili Sim'i takip et |
| `C` | Yörünge / serbest kamera |
| `WASD`, `Q`/`E` | Kamera hareketi |
| `F9` | Hata ayıklama katmanı (kare süresi, fizik gövdeleri, ses havuzu, yankı türü) |
| `Esc` | Seçimi ve paneli kapat |

## Kod yapısı

```
index.html            HTML iskeleti + import map
css/style.css         arayüz stilleri
js/main.js            başlatma ve sabit adımlı ana döngü
js/core/              sabitler, Türkçe ek yardımcısı, RNG/gürültü, senaryo yapılandırması
js/sim/               simülasyon (DOM/Three.js bağımsız — Node'da da çalışır)
  engine.js           saat, tick, istatistik, hava durumu
  world.js nav.js     arazi, kaynaklar, A* yol bulma
  economy.js market.js building.js construction.js jobs.js business.js
  agent.js ai.js      Sim durumu ve fayda tabanlı karar verme
  morality.js         ahlak sistemi
js/render/            Three.js görünümleri (arazi, su, gökyüzü, bitki, bina, karakter, hava, post-processing)
  sim/                Sim modeli: tek ağ + GPU kemik dokusu + LOD (rig.js), prosedürel beden (bodygen.js), eski parçalı model yedeği
  physics/            görsel fizik: yaylar, rüzgâr alanı, verlet (ragdoll, kumaş), parçalar, su halkası, ayak izi
js/audio/             ses sentezi (modal, formant, hayvan, çan), uzamsal ses + yankı, uyarlanabilir müzik
js/ai/                beyinler (Utility, GOAP, PPO, LinUCB), sinir ağı, PPO eğitici
models/               eğitilmiş PPO politikası ve raporlar
tools/                eğitim ve değerlendirme betikleri (Node)
js/ui/                ayar ekranı, HUD/denetçi, izleme merkezi, grafik çizici, ses motoru (audio.js)
```

Simülasyon katmanı tarayıcı gerektirmez:

```js
import { SimulationEngine } from './js/sim/engine.js';
const e = new SimulationEngine({ seed: 1, pop: { initial: 120 } });
for (let i = 0; i < 1440; i++) e.tick(); // bir sim-günü
console.log(e.counts(), e.morality.snapshot());
```
