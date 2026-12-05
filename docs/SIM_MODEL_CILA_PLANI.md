# Sim Modelleri Cilalama Planı — görünüş, kimlik ve okunabilirlik

> **Durum:** Aşama 1 (teknik altyapı) ve Aşama 2 (anatomi ve silüet) uygulandı; ayrıntılar en alttaki "Uygulama durumu" bölümünde. Diğer aşamalar bekliyor.

## Hedef
Kamera bir Sim'e yaklaştığında onun **kim olduğu, ne iş yaptığı, ne kadar varlıklı olduğu, nasıl hissettiği ve başından neler geçtiği** etiket okumadan anlaşılabilmeli. Uzaktan bakınca da kalabalık hâlâ çeşitli, canlı ve tutarlı görünmeli. Bunları yaparken şunlar korunacak:
- 300+ Sim'in akıcı biçimde çizilmesi.
- Az önce eklenen fizik sistemi (yaylar, ayak IK, ragdoll).
- WebGL ve WebGPU desteği.

## Bugünkü durum (`js/render/characters.js`)
| Alan | Şu an | Sorun |
|---|---|---|
| Geometri | 31 ayrı `InstancedMesh`. Silindir, küre ve kutu parçaları 7–8 segmentli, düz gölgeli (flat shading); Sim başına ~1400 üçgen ve uzaklıktan bağımsız. | Gölgelerle birlikte kare başına yaklaşık 62 çizim çağrısı. Dirsek, diz, omuz ve bel birleşim yerlerinde kopukluk var; siluet "boru adam" gibi duruyor. |
| Malzeme | Tüm parçalar aynı `MeshStandardMaterial` (pürüzlülük 0.8); yalnızca instance rengi değişiyor. | Ten, kumaş, deri ve metal birbirinden ayırt edilmiyor. Desen, kir ve aşınma yok. |
| Çeşitlilik | 5 ten, 12 gömlek, 6 pantolon, 5 saç rengi. Kısa, uzun ve kel olmak üzere 3 saç biçimi, 1 sakal, 2 şapka, 1 kukuleta. Boy ve kilo değişiyor. | Kalabalıkta aynı tipler çok sık tekrar ediyor. Meslek ve servet görünmüyor; aile benzerliği yalnızca ten ve saç renginden geliyor. |
| Yüz | Kutu kaşlar, küre gözler, çizgi ağız. | İfade yok. Göz kırpma, gözlerin dikeyde ezilmesiyle yapılıyor. Konuşurken ağız oynamıyor. |
| Eller ve ayaklar | El küre, ayak kutu. | Alet ele "yapışık" duruyor; kavrama ya da açık el pozu yok. |
| Yaş | Çocuklar küçültülmüş yetişkin. Yaşlılar biraz öne eğik ve bastonlu. | Bebekler annesinin peşinden yürüyen minik yetişkinler gibi görünüyor. Çocuklarda kafa-gövde oranı yanlış. Yaşlanınca saç ağarmıyor. |
| Orklar | Yeşil ten, iki diş, kukuleta. | Siluet insanla aynı; boy-kilo dışında belirgin bir ork kimliği yok. |
| Durum | Hamilelik karnı ve topallama var. | Yara, hastalık, açlık, ıslaklık, kir ve yorgunluk bedende görünmüyor. |
| Taşıma | Genel bir sandık ve tek tip ceset modeli. | Ne taşındığı anlaşılmıyor (odun, taş, tahıl). |
| Ölü | Ragdoll süresi bitince `DeadView`'ın ayrı ve sade modeline geçiliyor. | Geçişte Sim'in kıyafeti ve rengi değişiyor; süreklilik kopuyor. |

## Temel ilkeler
1. **Simülasyon hâkimdir.** Görünüş sim verisinden türetilir; render katmanı sim'e yazmaz.
   - Sim tarafına yalnızca kalıtsal görünüş "genleri" (`look` içinde birkaç sayı) eklenir.
   - Bu alanlar eksik olan eski kayıtlar için değerler `id`'den deterministik olarak türetilir.
   - Node ortamındaki sim ve eğitim betikleri etkilenmez.
2. **Eklem sözleşmesi değişmez.** 15 eklem (`RJ`), poz anahtarları (`aL … lean`) ve `draw()`/`drawRagdoll()` arayüzü korunur. Animasyon, IK ve ragdoll yeni modelle hiç değiştirilmeden çalışmalı.
3. **Hikâye anlatan görünüş.** Her görsel ayrıntının bir sim karşılığı olmalı: meslek, servet, mevsim, sağlık, ruh hâli, aile, ahlak. Rastgele süs eklenmez.
4. **Stilize, abartılı, okunur.** Tarz gerçekçi değil, "el yapımı minyatür" olacak. Silüet ve renk 30 m'den, yüz ifadesi 15 m'den okunabilmeli.
5. **Bütçe önce gelir.** Her aşamanın bir ölçülebilir performans hedefi var (son bölüm). Hedefi tutmayan özellik kalite ayarına bağlanır.

---

## Aşama 1 — Teknik altyapı: tek ağ, GPU iskeleti, LOD
Diğer tüm aşamaların temeli bu.

1. **Parçalı modelden iskeletli instanced modele.**
   - Bütün beden tek bir geometri olacak. Her köşe noktası (vertex) 1–2 kemik indeksi ve ağırlık taşır.
   - Kemik matrisleri her kare bir `DataTexture`'a yazılır: 300 Sim × 16 kemik ≈ 300 KB/kare.
   - Vertex shader, instance kimliğine göre matrisi dokudan okur (WebGL tarafında `onBeforeCompile` ile).
   - Dirsek, diz ve omuzda iki kemik arasında ağırlık harmanlanır; kopukluklar kapanır.
   - Kazanç: 31 çizim çağrısı 3–5'e iner. Bunlar beden, saç ve başlık, aletler, yüz.
2. **Kemik eşlemesi.** Bugünkü `T.hips / T.tor / T.head / upper / fore / thigh / shin / foot` matrisleri doğrudan kemik olur. `draw()` matrisleri `setMatrixAt` yerine kemik dokusuna yazar. Mevcut animasyon kodunun tamamı korunur.
3. **Instance öznitelikleri.** Renk paleti indeksleri (ten, ana kumaş, ikinci kumaş, deri, saç, aksesuar), kıyafet ve saç varyantı maskesi, kir, ıslaklık, solgunluk, kızarma, ağarma ve ifade kanalları. Bu sayede her parça için ayrı `setColorAt` çağrısı gerekmez.
4. **Varyant maskesi.** Tek geometride birden çok kıyafet ve saç parçası bulunur: uzun ve kısa etek, kollu ve kolsuz, önlük, pelerin. Shader, instance maskesinde kapalı olan parçaları sıfıra ezer. Böylece yeni bir varyant yeni bir çizim çağrısı getirmez.
5. **LOD (ayrıntı düzeyi).**
   | Düzey | Uzaklık | Üçgen sayısı | İçerik |
   |---|---|---|---|
   | LOD0 | `nearR` içinde | ~1600 | Tam yüz, parmak gruplu eller, tüm aksesuarlar, ikincil hareket |
   | LOD1 | ~150 m'ye kadar | ~450 | Basit yüz, eldiven eller, ana kıyafet parçaları |
   | LOD2 | daha uzak | ~90 | Silüet ve renk blokları; yalnızca gövde ve bacak hareketi |
   - Gölge, her zaman LOD1 geometrisiyle çizilir.
   - Uzaklık sınırları kalite ayarıyla ölçeklenir. Düzeyler arası geçişte titreme olmaması için histerezis kullanılır.
6. **WebGPU yolu.** Node malzemeleri `onBeforeCompile`'ı desteklemiyor. Aynı iskelet okuması TSL ile ayrıca yazılacak (`textureLoad` + `instanceIndex`). TSL yolu hazır olana kadar WebGPU'da bugünkü parçalı model yedek olarak kalır; özellik bayrağı `gfx.charModel = 'skinned' | 'parts'`.
7. **Yeni dosyalar.**
   - `js/render/sim/rig.js`: kemik dokusu ve shader eki.
   - `js/render/sim/bodygen.js`: prosedürel beden ağı.
   - `js/render/sim/wardrobe.js`: kıyafet kuralları.
   - `js/render/sim/face.js`: yüz ve ifade.
   - `characters.js` yalnızca animasyon ve yönetimde kalır.

**Kabul ölçütü:** Görünüş bugünküyle aynıyken yeni yol çalışmalı. Ragdoll, IK, saç ve etek yayları birebir çalışmalı. Çizim çağrısı ≤ 6 olmalı (gölge hariç). CPU maliyeti bugünkünden fazla olmamalı.

## Aşama 2 — Anatomi ve silüet
1. **Profil tabanlı beden.** Gövde, kollar ve bacaklar, `LatheGeometry` benzeri profil eğrileri ve kesit halkalarından üretilir.
   - Göğüs ve sırt kavisi, omuz başı, bel ve kalça yuvarlağı oluşur. Uyluk, baldır ve ön kolda kas hatları belirir.
   - Halkalar arası yumuşak gölgelendirme (smooth shading) kullanılır; kumaş kıvrımları için seçili kenarlar sert kalır.
2. **Beden biçimleri (morph).** Instance başına 4 kanal tutulur; değerleri sim'den gelir:
   | Kanal | Kaynak |
   |---|---|
   | `girth` (kilo) | `look.girth`; açlık zamanla zayıflatır |
   | `muscle` (kas) | Madencilik, odunculuk ve demircilik becerileri; orklarda yüksek |
   | `sex` (omuz/kalça oranı, göğüs) | Stilize ve ölçülü |
   | `age` | Kafa-gövde oranı; yaşlıda omuz düşüklüğü ve kambur |
   Biçimler vertex shader'da uygulanır; geometri kopyalanmaz.
3. **Eller.**
   - Başparmak ve iki parmak grubu (işaret ve diğerleri) ayrı kemikler olur; toplam 4 kemik.
   - Pozlar: açık, kavrama (alet tutarken), yumruk (savaşta), işaret (konuşurken arada bir) ve gevşek.
   - Alet tutan el kavrama pozuna geçer; alet sapı avucun içinden geçer.
4. **Ayaklar.** Taban, burun ve topuk biçimli ayakkabı ya da çizme. Fakir çocuklarda çıplak ayak.
5. **Boyun ve baş geçişi.** Boyun kemiği eklenir ve gövdeyle başın arasında yay gibi takip eder. Çene ile boyun arasındaki kopukluk kapanır.
6. **Yaş evreleri.**
   | Evre | Yaş | Görünüm |
   |---|---|---|
   | Bebek | 0–2 | Sarılı kundak. Annenin kolunda ya da sırttaki askıda taşınır, yürümez. Sim tarafında `follow` sürer; render bebeği annenin `T.tor` matrisine bağlar. |
   | Küçük çocuk | 3–7 | Büyük kafa (oranı 1:4), kısa bacak, tombul yanaklar |
   | Çocuk ve genç | 8–15 | Oranlar giderek yetişkine yaklaşır |
   | Yetişkin | 16–49 | Tam morf aralığı |
   | Orta yaş | 50–64 | Saçlarda ağarma başlar, bel kalınlaşır |
   | Yaşlı | 65+ | Kambur, ince kol ve bacaklar, ak saç, kırışık dokusu, baston |
7. **Ork anatomisi.**
   - Öne eğik duruş, kalın boyun, geniş omuz ve büyük eller.
   - Alçak alın, iri çene ve sivri kulaklar.
   - Dişlerin boyu ve biçimi Sim'e göre değişir: 3 boy, kırık diş ihtimali.
   - Ork kadınlarında ve çocuklarında ayrı oranlar.

**Kabul ölçütü:** Ön, yan ve arka görünüşte kopukluk olmamalı. 8 morf köşe kombinasyonunda kendi içine geçme olmamalı. Ragdoll'daki uç pozlarda dirsek ve diz çökmemeli.

## Aşama 3 — Yüz, ifade ve dudak
1. **Yüz parçaları.**
   - Göz akı ve iris (göz rengi kalıtsal).
   - Üst göz kapağı, ayrı kemik ve gerçek kırpma.
   - Kaşlar (2 kemik); ağız (3 kemik: köşeler ve çene).
   - Burun (4 biçim) ve kulak (insanda 2, orkta 2 biçim).
   - Yanakta kızarma bölgesi.
2. **Yüz genleri** (yeni sim alanı `look.face`; `family.js` anne ve babadan karışım + mutasyon ile aktarır):
   - çene genişliği, çene ucu, elmacık kemiği;
   - göz aralığı, göz rengi, kaş kalınlığı;
   - burun biçimi, çil ve ben yoğunluğu, saç dokusu (düz/dalgalı/kıvırcık).
   Kardeşler gözle görülür biçimde birbirine benzer.
3. **İfadeler.** 8 temel ifade: mutlu, üzgün, öfkeli, korkmuş, acı, şaşkın, iğrenmiş, uykulu. Kaynaklar:
   | Durum | İfade |
   |---|---|
   | Ruh hâli ve ihtiyaçlar (açlık, enerji, sosyal) | Temel ifade, yavaşça değişir |
   | Darbe, yara (`hurtT`) | Acı; ani tepki |
   | Suç işlenirken veya suça tanık olunca | Korku ya da öfke |
   | Düğün, doğum, şenlik | Mutlu |
   | Cenaze, yakın kaybı | Üzgün; birkaç gün sürer |
   | Uyurken | Gözler kapalı |
   | Kararsızlık duraksaması | Hafif şaşkınlık, kaş kalkar |
   İfadeler yaylarla harmanlanır ve her Sim'in mizacına göre abartı katsayısı değişir.
4. **Konuşma ve dudak.** Ses motorundaki `voice` olayları ve sohbet animasyonu (`TALKY`) ağzı açıp kapatır. Formant türü (a/e/o) ağız biçimini seçer. Bağırma, gülme ve inleme ayrı şekillerdir.
5. **Bakış.** Gözler, bugünkü baş bakışından bağımsız olarak hedefe önce döner (sakkad). Baş, gözü gecikmeyle izler.
6. **Mesafe kuralı.** İfade kemikleri yalnızca LOD0'da (~25 m'ye kadar) güncellenir. LOD1'de yalnızca göz kırpma ve temel ağız eğimi, LOD2'de hiçbiri.

**Kabul ölçütü:** 15 m'den çekilmiş ekran görüntüsünde 8 ifade birbirinden ayırt edilebilmeli. Aynı aileden 4 kişi, rastgele 4 kişiden belirgin biçimde daha çok birbirine benzemeli (genlerin ortalama uzaklığı).

## Aşama 4 — Saç, sakal ve başlık
1. **Saç biçimleri** (en az 12): kısa kesik, kıvırcık, dalgalı orta boy, uzun düz, tek örgü, iki örgü, at kuyruğu, topuz, başörtüsü altı topuz, çocuk perçemi, ork ibiği, ork tepe topuzu ve ork örgüleri. Saç dokusu yüz genlerinden gelir.
2. **Sakal biçimleri** (6): sakalsız, kirli sakal (doku tonu), kısa, dolgun, uzun ve bıyık. Erkekler yaşla sakal bırakma eğilimi kazanır.
3. **Yaşlanma.** Saç rengi 40–65 yaş arasında gen tohumuna göre kır, sonra ak olur. Erkeklerde yaşla birlikte kelleşme olasılığı artar (alından ya da tepeden).
4. **İkincil hareket.** Örgüler ve at kuyruğu, mevcut verlet zinciriyle sallanır; yalnızca en yakın 32 Sim'de ve 3 noktalı. Uzun saç bugünkü yay sistemiyle kalır.
5. **Başlıklar meslek ve servete bağlanır** (ayrıntı Aşama 5'teki tabloda): hasır şapka, keçe şapka, deri başlık, keten başlık (koif), başörtüsü, kukuleta, tüccar kavuğu ve bekçi miğferi.
6. **Kural tabanlı görünüm.**
   - Yağmurda kukuleta takılır.
   - Kışın bere ya da kukuleta takılır.
   - Evde ve uykuda başlık çıkarılır.
   - Cenazede başlık elde tutulur.

## Aşama 5 — Kıyafet sistemi (`wardrobe.js`)
1. **Katmanlar.**
   - İç kat: keten gömlek.
   - Ana giysi: tunik, uzun elbise (kirtle) ya da kısa elbise.
   - Dış kat: önlük, yelek, pelerin, kapitone zırh (gambeson), zincir zırh.
   - Bacak: tozluk, pantolon, sargı.
   - Ayak: çıplak, çarık, ayakkabı, çizme.
   - Aksesuar: kese, bıçak, anahtar, kuşak, broş.
   Her katmanın geometri varyantı ve renk yuvası vardır.
2. **Meslek kıyafetleri.**
   | Meslek | Belirgin parça |
   |---|---|
   | Çiftçi | Hasır şapka, sıvalı kollar, bacaklarda çamur |
   | Oduncu | Deri yelek, kalın çizme, sırtta balta |
   | Bıçkıcı | Deri önlük, kolluk, talaş tozu |
   | Madenci | Deri başlık, is lekeleri, dizlik |
   | Demirci | Ağır deri önlük, kolsuz gömlek, kurumlu eller, kas morfu |
   | Fırıncı | Beyaz keten başlık ve önlük, un lekesi |
   | Tüccar | Boyalı uzun cübbe, kavuk, kemerde kese ve anahtar, broş |
   | İnşaatçı | Kısa tunik, alet kemeri, omuzda tahta |
   | Hamal | Omuz yastığı, sırt askısı, sargılı baldırlar |
   | Bekçi | Kapitone zırh, miğfer, mızrak ya da kılıç, gece feneri |
   | Cenazeci | Koyu kukuleta, uzun koyu pelerin, kürek |
   | İşletme sahibi | Tüccar ile meslek kıyafeti arası; kaliteli kumaş |
   | İşsiz | Eski ve yamalı ana giysi; meslek parçası yok |
   | Çocuk | Kısa tunik, çoğu zaman çıplak ayak |
   | Ork | Deri ve kürk parçaları, kemik omuzluk, savaş boyası, ganimet takıları |
3. **Servet kademeleri** (`money`, mülk ve itibardan hesaplanır, birkaç günde bir güncellenir):
   | Kademe | Görünüm |
   |---|---|
   | Yoksul | Boyasız keten ve kahverengi yün, solgun renkler, yamalar, yırtık etek, çıplak ayak |
   | Orta | Doğal boyalar: kök boya kırmızısı, çivit mavisi, muhabbet çiçeği sarısı. Sade kemer. |
   | Varlıklı | Doygun renkler, kenar şeridi (trim), kürk yaka, metal toka, ikinci kat |
   Renk paleti bugünkü 12 gömlek renginin yerine ortaçağ boyalarına göre yeniden kurulur. Mor ve parlak kırmızı yalnızca varlıklılara ayrılır.
4. **Mevsim ve hava.**
   - Kışın pelerin ve yün tozluk.
   - Yazın sıvanmış kollar; çiftçilerde kolsuz.
   - Yağmurda kukuleta ve ıslak kumaş.
   - Gece nöbetinde fener.
5. **Kumaş hareketi.**
   - Etek ve pelerin ucu, mevcut yaylarla çok kemikli sallanır (etek 4, pelerin 3 kemik).
   - En yakın 24 Sim'in pelerini ayrıca küçük bir verlet şeridiyle rüzgâra tepki verir (`ClothGrid` yeniden kullanılır).
6. **Ahlak sinyali** ölçülü kalır:
   - Zalim karakterler hırsızlık sırasında kukuletayı takar.
   - Erdemli karakterler temiz giyimli olmaya eğilimlidir.
   - Ahlak halkası (`aura`) olduğu gibi kalır.

**Kabul ölçütü:** 11 mesleğin hepsi kıyafetinden, 3 servet kademesi de renk ve kumaştan ayırt edilmeli (kör test: 10 ekran görüntüsünde en az %80 doğru tahmin). 300 kişilik bir kalabalıkta birebir aynı görünen iki yetişkin olmamalı.

## Aşama 6 — Durumun bedende görünmesi
| Durum | Görsel | Kaynak | Süre |
|---|---|---|---|
| Kir ve is | Bacaklarda çamur, ellerde ve yüzde is, giysilerde un, talaş ve toz | İş türü ve süresi; yağmur ve yıkanma (evde uyku) temizler | Gün içinde birikir |
| Islaklık | Koyulaşan kumaş, parlak ten, yatışmış saç | Yağmur ve suya girme; mevcut `wetK` | Kuruma 10–20 dk |
| Yara | Kan lekesi; savaştan sonra sargı (kol, baş ya da bacak) | `hp`, `hurtT` | Can dolana kadar |
| Hastalık | Solgun ya da yeşilimsi ten, ter parlaklığı, çökük göz, kambur duruş, öksürük animasyonu | `sick` | Hastalık süresince |
| Açlık | Zayıflama morfu, solgunluk | `hunger`, `starveMin` | Günler içinde |
| Yorgunluk | Yarı kapalı göz kapakları, sarkık omuzlar | `energy` | Anlık |
| Hamilelik | İlerlemeye göre büyüyen karın morfu; ayrı bir parça kullanılmaz | `pregnantUntil` | Gebelik süresince |
| Yaşlılık | Kırışık dokusu, ak saç, ince kol ve bacaklar | `age` | Kalıcı |
| Hapis | Soluk ve yırtık giysi, zincir izi | `jailUntil` | Tahliyeden birkaç gün sonrasına kadar |
| Yas | Koyu kumaş ya da kol bandı | Yakınının ölümü (`relations`) | 3 gün |

Kir, ıslaklık, solgunluk, kızarma ve sargı instance öznitelikleri olarak shader'da maskelerle uygulanır; yeni geometri gerekmez.

## Aşama 7 — Aletler, taşınan yükler ve aksesuarlar
1. **Aletler yeniden modellenir:**
   - Balta: kavisli ağız ve sapta kalınlaşma.
   - Kazma: çift uç.
   - Çapa: yassı ağız.
   - Çekiç: tokmak ve sap.
   - Kürek: ağız ve D sapı.
   - Kılıç: balçak ve topuz.
   - Satır ve baston.
   Ork aletleri daha kaba olur; çentikler ve kemik süsler taşır.
2. **Alet yeri.** Çalışmıyorken alet ortadan kaybolmaz:
   - Balta ve kürek sırtta, çekiç kemerde, kılıç kında durur.
   - İşe başlarken "aleti çıkarma", bitirince "geri takma" kısa animasyonları oynar.
3. **Taşınan yük ne olduğunu gösterir.**
   - Odun omuzda demet, taş sepette, tahıl çuvalda.
   - Tahta yığın hâlinde, ekmek kucakta ya da sepette, cevher el arabasında.
   - Kaynak: `carry`/`inv` içeriği. Bugünkü sandık genel yedek olarak kalır.
4. **Kalkanlar.** Fraksiyon ve kasaba armasına göre boyanır: 2 renk + 6 basit desen. Kalkanda çivi göbeği ve kenar şeridi olur; darbeyle oluşan çizikler kalıcıdır.
5. **Gece ışığı.**
   - Bekçi feneri ve ork meşalesi emissive (kendinden ışıklı) malzemeyle çizilir.
   - Kameraya en yakın 2–4 tanesi gerçek nokta ışığı olur; bütçe kalite ayarındaki `lights` değerinden gelir.

## Aşama 8 — Ölüm ve ceset sürekliliği
1. Ragdoll durduktan sonra Sim, aynı model, kıyafet ve pozla `DeadView`'a devredilir. Son ragdoll pozu dondurulur ve ayrı bir model kullanılmaz.
2. Ölünün teni solgunlaşır, gözleri kapanır; kan lekesi ölüm nedenine göre değişir.
3. Cenazeci taşırken ceset kefene sarılır (kefen geometrisi). Mezara konunca görünmez olur.
4. Savaş alanında düşen silah ve kalkanlar ölünün yanında, parça (`Debris`) olarak kalır.

## Aşama 9 — Malzeme ve ışık
1. **Malzeme kanalları.** Doku yerine her köşe noktasında malzeme kimliği tutulur: ten, keten, yün, deri, metal, saç, göz. Shader her kimliğe ayrı pürüzlülük, metaliklik ve parlaklık verir.
   - Ten: sarmalı (wrap) dağınık ışık ve hafif kırmızı yüzey altı (subsurface) kayması.
   - Saç: anizotropik parlama şeridi (basitleştirilmiş).
   - Metal: ortam haritası yansıması.
2. **Ortam kapatması (AO).** Koltuk altı, çene altı ve giysi kıvrımları için köşe noktası rengine işlenmiş AO kullanılır; gerçek zamanlı maliyeti yoktur.
3. **Desen.** Kumaşa küçük bir prosedürel desen dokusu (dokuma, ekose, şerit) uygulanır. Desen dokusu tek bir 256×256 atlas olur; hangi desen kullanılacağı instance özniteliği seçer.
4. **Okunabilirlik yardımcıları.**
   - Uzak Sim'lere hafif bir kenar ışığı (rim light) uygulanır; arazide kaybolmazlar.
   - LOD2'de ayak altında yumuşak temas gölgesi gösterilir.
   - İsteğe bağlı "stilize kontur" ayarı eklenir (ters yüz yöntemiyle, varsayılan kapalı).
5. **Gece.** Fener ve ocak ışığı yüzleri aydınlatır. Göz bebeklerinde küçük bir yansıma noktası (catchlight) olur, böylece karakterler ölü görünmez.

## Aşama 10 — İnceleme ve portre
1. **Portre.** Denetçi panelinde seçili Sim'in yüzü küçük bir render hedefinde (128×128) çizilir ve önbelleğe alınır. Görünüş değişince (yaş evresi, yara, ifade) güncellenir.
2. **Aile sekmesi.** Ebeveyn, kardeş ve çocukların portreleri yan yana gösterilir; kalıtım görünür olur.
3. **Model galerisi.** `?gallery=1` adresi tüm yaş evrelerini, meslekleri, servet kademelerini, ork çeşitlerini ve 8 ifadeyi bir sahnede sıralar. Hem tasarım hem regresyon testi için kullanılır.

## Aşama 11 — Ayarlar, performans bütçesi ve test
1. **Yeni grafik ayarları.**
   - Karakter ayrıntısı: Düşük, Orta, Yüksek, Ultra. LOD sınırlarını ve LOD0'daki Sim sayısını ölçekler.
   - Yüz ifadeleri: açık veya kapalı.
   - Kıyafet fiziği: kapalı, yaylar ya da yaylar + verlet.
   - Kir ve ıslaklık: açık veya kapalı.
   - Stilize kontur: açık veya kapalı.
   - Karakter modeli: iskeletli ya da parçalı (yedek).
2. **Bütçe** (orta sınıf dizüstü, 300 Sim, kasaba merkezinde kamera):
   | Ölçüt | Bugün | Hedef |
   |---|---|---|
   | Karakter çizim çağrısı (gölge dahil) | ~62 | ≤ 12 |
   | Görünür üçgen (gölge hariç) | ~0,42 M (Sim başına ~1400, hepsi aynı ayrıntıda) | ≤ 0,3 M; yakındaki Sim'ler daha ayrıntılı olduğu hâlde LOD sayesinde toplam düşer |
   | Karakter CPU süresi | 3,7 ms | ≤ 3,5 ms (matris yükleme tek dokuya iner) |
   | GPU'ya yüklenen veri | 31 instance tamponu | 1 kemik dokusu + 1 öznitelik tamponu |
   F9 katmanına karakter çizim çağrısı, LOD dağılımı ve kemik dokusu boyutu eklenir.
3. **Testler.**
   - `tools/test_models.mjs`:
     - Kemik ağırlıklarının toplamı 1 olmalı; NaN olmamalı.
     - Morf köşe kombinasyonlarında sınır kutusu dışına taşma olmamalı.
     - Her meslek, kademe ve yaş için kıyafet kuralı sonuç vermeli.
     - Aynı genlerden her seferinde aynı görünüş çıkmalı.
     - Kalıtımda çocuk genleri ebeveyn aralığında kalmalı.
   - `tools/gallery_shots.mjs`: Playwright ile galeri ekran görüntüleri alınır, önceki sürümle yan yana karşılaştırılır.
   - Mevcut `test_physics.mjs` ve ragdoll görsel testleri yeni modelle de geçmeli.
   - Eski kayıt dosyası açılınca genler `id`'den türetilmeli ve hata çıkmamalı.

---

## Uygulama sırası ve tahmini iş
| Sıra | Aşama | Bağımlılık | Kapsam |
|---|---|---|---|
| 1 | Altyapı (iskelet, kemik dokusu, LOD, yedek yol) | — | Büyük; en riskli bölüm |
| 2 | Anatomi ve yaş evreleri (bebek taşıma dahil) | 1 | Büyük |
| 3 | Kıyafet sistemi, meslek ve servet | 1, 2 | Büyük |
| 4 | Saç, sakal ve başlık | 2 | Orta |
| 5 | Yüz, genler ve ifadeler | 2 | Orta–büyük |
| 6 | Durum yansıtma (kir, ıslaklık, yara, hastalık) | 1, 3 | Orta |
| 7 | Aletler, yükler, kalkan, fener | 1 | Orta |
| 8 | Ceset sürekliliği | 1, 3 | Küçük |
| 9 | Malzeme ve ışık | 1 | Orta |
| 10 | Portre ve galeri | 5 | Küçük–orta |
| 11 | Ayarlar, bütçe, test | tümü | Her aşamayla birlikte |

Her aşama tek başına commitlenebilir ve oyun her adımda çalışır durumda kalır. Aşama 1 bitene kadar görünüş değişmez; yalnızca altyapı değişir.

## Riskler ve önlemler
- **Kemik dokusu kesinliği.** Eski mobil GPU'larda vertex shader'dan doku okuma ya da float dokular sınırlı olabilir. Önlem: `RGBA32F` desteklenmiyorsa `RGBA16F`; o da yoksa parçalı model yedeği.
- **WebGPU ayrı yol ister.** TSL uygulaması gecikirse WebGPU'da parçalı model kalır; görünüş farkı belgelenir.
- **Çeşitlilik ve okunabilirlik çatışması.** Çok fazla rastgelelik meslekleri ayırt edilemez hâle getirir. Önlem: meslek parçası her zaman ilk katmanda olur, rastgelelik ikincil renklerle sınırlanır.
- **Sim alanı eklemek kayıt biçimini değiştirir.** Önlem: yeni alanlar isteğe bağlı olur, eksikse `id`'den türetilir, sürüm numarası artırılır.
- **İfadelerin yapay görünmesi.** Önlem: ifade geçişleri yaylı olur, mizaca göre abartı katsayısı uygulanır, her Sim'in sabit bir "dinlenme yüzü" vardır.

---

## Uygulama durumu

### Aşama 1 — tamamlandı
**Dosyalar**
- `js/render/sim/rig.js`: parça geometrileri (3 LOD), tek ağ birleştirme ve iki çizim yolu.
  - `SkinnedBackend`: kemik dokusu, shader ekleri, LOD listeleri, gölge vekili.
  - `PartsBackend`: eski 31 parçalı model.
- `js/render/characters.js`: Animasyon, IK, ragdoll ve olay kodu aynen duruyor. Matris ve renk yazımı artık arka uç arayüzünden geçiyor (`set`, `color`, `hide`, `lod`, `flush`). LOD seçimi histerezisli. Sim seçimi, GPU'daki iskelete bağlı olmayan küre ışın testiyle yapılıyor.
- `js/render/renderer.js`: Çizim yolu ve LOD sınırları burada seçiliyor (kalite ön ayarına göre: düşük 40/100 m, orta 52/125 m, yüksek 65/150 m, ultra 90/200 m). Seçim de yeni ışın testini kullanıyor.
- Ayarlar ve araçlar:
  - **Grafik → Sim modeli**: İskeletli + LOD ya da Parçalı.
  - Hızlı başlatmada `?quick&chars=parts` parametresi.
  - F9 katmanında model, LOD dağılımı, çizim çağrısı ve üçgen sayısı.
- `tools/test_models.mjs`: eşdeğerlik testleri.

**Nasıl çalışıyor**
- Her köşe noktası yalnızca parça indeksini taşır. Kemik, malzeme (pürüzlülük/metaliklik) ve görünürlük biti parçadan türetilir.
- Kemik dokusu 64×400 boyutunda, RGBA32F biçiminde. Her Sim bir satır kullanır: 21 kemik × 3 texel (afin matris satırları) ve 1 texel 31 bitlik görünürlük maskesi. Doku her kare bir kez yüklenir (~410 KB). Eski yolda kare başına 31 instance tamponu, yani ~800 KB yükleniyordu.
- Renkler ayrı bir 32×400 dokuda tutulur ve yalnızca değiştiğinde yüklenir.
- Her LOD ağı kendi `aSlot` instance listesini çizer; listeler her kare yeniden doldurulur.
- LOD0 Sim'lerinin gölgesini LOD1 geometrisiyle bir "gölge vekili" çizer. Vekil, ana geçişte köşeleri kırpma hacminin dışına attığı için ekrana bir şey çizmez.

**Ölçümler (bu ortamda)**
| Ölçüt | Parçalı (eski) | İskeletli |
|---|---|---|
| Görünüş | — | Piksel piksel aynı: tarayıcıda iki yol aynı karede çizildi, fark %0,000. Karşılaştırmanın gerçek olduğunu doğrulamak için karakterler kapatılınca fark %19 çıkıyor. |
| Karakter çizim çağrısı (gölge dahil) | 62 | 3–7 |
| Üçgen (300 Sim, karışık görünüm) | ~640k | ~290–560k (kameraya göre) |
| Sim başına görünen üçgen (LOD0/1/2) | 1411 | 1411 / 617 / 231 |
| Karakter CPU süresi (Node, 300 Sim) | 2,73 ms | 2,60 ms |
| `test_models.mjs` | — | 17/17 geçti. Kontrol edilenler: görünürlük, kemik matrisi, renk, köşe konumu (sapma 0), ragdoll, LOD listeleri, seçim. |

**Plandan sapmalar ve açık noktalar**
- **WebGPU:** TSL ile iskeletli yol yazılmadı. WebGPU'da otomatik olarak parçalı model kullanılıyor. Bu ortamda tarayıcıda WebGPU olmadığı için WebGPU dalı canlı olarak denenemedi; parçalı yolun kendisi `?chars=parts` ile test edildi.
- **LOD üçgen sayıları:** LOD1'de 617, LOD2'de 231 üçgen kaldı; plandaki 450 ve 90 hedefleri Aşama 2'nin yeni bedenine göre konmuştu. Mevcut parçalarla LOD2'de gözler, eller, dişler ve kemer kaldırıldı, uzuvların uç kapakları açık bırakıldı.
- **Görünmeyen parçalar** (kapalı başlık, sakal vb.) GPU'da hâlâ köşe işlemesinden geçiyor, ancak tek noktaya çöktükleri için ekrana çizilmiyor. Eski yolda da durum aynıydı.
- **Eklem harmanlaması:** Kemik başına ağırlık harmanlaması henüz yok; her köşe noktası tek bir kemiğe bağlı. Shader iki kemikli harmanlamaya hazır değil, Aşama 2'de profil tabanlı bedenle birlikte eklenecek.
- **Kemik dokusu:** Her kare dokunun tamamı yükleniyor. Kullanılan satırları kısmen yüklemek three r160'ta desteklenmiyor.

### Aşama 2 — tamamlandı
**Dosyalar**
- `js/render/sim/bodygen.js` (yeni): prosedürel beden üreticisi.
  - `MeshBuilder`: köşe başına 2 kemik + ağırlık, parça, parmak grubu ve 5 biçim kanalı farkı yazar. Üçgen yönünü köşe normallerinden kendisi düzeltir.
  - `tube()`: halka listesinden kesit tüpü üretir. Halkalarda elips yarıçapı, kayma, süperelips köşeliği, ön/arka şişkinlik ve kanal başına farklar var.
  - `buildBody()`: leğen + gövde, boyun, kollar, eller, bacaklar, ayakkabı ve çıplak ayak, etek, insan ve ork başı, kundak. Saç, şapka, sakal, diş ve aletler eski sert parçalar olarak aynı geometriye eklenir.
- `js/render/sim/rig.js`: 38 parça, 22 kemik. Kemik dokusu satırı 72 texel: 66 matris + 2 maske (64 bit) + 2 biçim + 2 el. Deri matrisi = güncel × bağlama⁻¹; bağlama pozu nötr bir Sim çizilerek yakalanır.
- `js/render/characters.js`: `morphOf()` (biçim ağırlıkları), el pozları, ork duruşu, yaşa göre ayak, kundak taşıma, kadınlarda daha dar omuz.
- `tools/gallery.html` + `tools/gallery.js` (yeni): simülasyonsuz model galerisi. 15 beden çeşidi ve 15 uç poz. Parametreler: `?view=front|side|back|top|three`, `&focus=N`, `&row=0|1`, `&lod=0|1|2`, `&chars=parts`.
- `tools/test_models.mjs`: Aşama 2'ye göre yeniden yazıldı.

**Ne yapıldı**
1. **Sürekli beden.** Gövde, kollar ve bacaklar tek tüplerdir. Bel (kalça → gövde), omuz (gövde → üst kol), dirsek, kalça, diz, bilek ve boyunda iki kemik yumuşak geçişle harmanlanır. Yüzeyler yumuşak gölgelidir (`flatShading` kapalı).
2. **Biçim kanalları** (vertex shader'da, instance başına): kas, kilo, kadın, yaş (yaşlı +, çocuk −), gebelik.
   - Kas: madencilik, odunculuk, demircilik ve inşaat becerilerinin en yükseği; orklarda 0,85'ten başlar.
   - Kilo: `look.girth`, uzun açlıkta azalır; çocuklarda tombulluk.
   - Kadın: kalça, göğüs ve dar omuz. Çocuklarda 9–16 yaş arası yavaş yavaş belirir.
   - Gebelik: karın biçimi; eski ayrı karın parçasının yerine geçer.
3. **Eller.** LOD0'da avuç, başparmak, işaret parmağı ve üç parmak grubu; LOD1'de eldiven biçimi, LOD2'de el yok. Parmak kıvrılması shader'da yapılır. Pozlar: gevşek, kavrama (alet), yumruk (savaş), işaret (konuşma), taşıma ve ragdoll'da gevşek. Pozlar arası geçiş yumuşatılır.
4. **Ayaklar.** Topuklu, burunlu ayakkabı. 13 yaş altı çocukların bir kısmı çıplak ayak.
5. **Boyun.** Gövdeden başa harmanlanan ayrı tüp; çene–boyun kopukluğu kapandı.
6. **Yaş evreleri.** 2,5 yaşından küçük bebek kundak olarak çizilir. Annesi 6 m içindeyse onun kucağında, anne çalışıyorsa sırtında taşınır; bebeğin kendi yuvası gizlenir. Çocuk ve yaşlı oranları yaş kanalından gelir.
7. **Ork anatomisi.** Ayrı baş (geniş çene, basık burun, sivri kulak), öne eğik duruş ve kalın boyun. Üç diş biçimi var: normal, iri ve kırık.

**Ölçümler (bu ortamda)**
| Ölçüt | Aşama 1 | Aşama 2 |
|---|---|---|
| Sim başına köşe işlenen üçgen (LOD0/1/2)* | 1411 / 617 / 231 | 5011 / 2376 / 983 |
| Geometri üretim süresi (3 LOD) | — | ~95 ms (açılışta bir kez) |
| Karakter CPU süresi (Node, 300 Sim) | 2,60 ms | 3,23 ms (parçalı yol 3,68 ms) |
| Karakter çizim çağrısı | 3–7 | 3–7 |
| `test_models.mjs` | 17/17 | 21/21 |

\* Görünmeyen seçenekler (ork/insan başı, ayakkabı/çıplak ayak, saç türleri, kundak) de aynı geometride ve köşe işlemesinden geçer. Ekranda tek bir Sim'in gerçekten görünen kısmı bunun yaklaşık yarısıdır.

`test_models.mjs` neyi kontrol ediyor:
- Bütün LOD'larda köşeler sonlu, kemik ve parça indeksleri geçerli, ağırlıklar [0,1].
- Shader JS'de birebir taklit ediliyor. Bağlama pozunda çizilen köşe = yazılan köşe (sapma ~1e-16 m).
- Dirsek, diz ve bel dikişlerindeki 62 köşe çifti 3 zorlayıcı pozda ve 32 biçim birleşiminde açılmıyor (açıklık 0).
- Uç birleşimlerde beden dağılmıyor. Yumruk parmakları kıvırıyor.
- Canlı Sim'ler ve ragdoll'da çizilen bütün köşeler sonlu ve Sim'in yakınında.
- LOD listeleri, gizleme ve seçim.

**Plandan sapmalar ve açık noktalar**
- Eski parçalı yol ile birebir görünüş eşdeğerliği artık yok; parçalı model yalnızca WebGPU yedeği olarak kalıyor. Yeni parçalar (ork başı, çıplak ayak, iri dişler) orada eski karşılıklarıyla çizilir, kundak çizilmez.
- Göz, kaş, saç, şapka ve sakal henüz eski sert parçalar; yüz Aşama 3'ün, saç Aşama 4'ün işi. Gözler yeni başta biraz önde duruyor.
- Görünmeyen seçenekler yüzünden köşe yükü arttı. GPU'da darboğaz olursa ilk adım baş ve ayak seçeneklerini ayrı alt ağlara bölmek olur.
- Kendi içine geçme yalnızca seçili pozlarda gözle (galeri) ve dikiş testiyle kontrol edildi; otomatik bir kesişim testi yok.
- Kumaş kıvrımları için sert kenar bırakılmadı; bütün beden yumuşak gölgeli.

