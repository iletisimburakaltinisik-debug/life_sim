# Fizik ve Ses Güncellemesi Planı — organik animasyon ve ses

> **Durum: uygulandı.** Planın 5 aşaması da uygulandı. Sapmalar ve ölçümler en alttaki "Uygulama notları" bölümünde.

## Hedef
Hiçbir hareket ve hiçbir ses birebir tekrar etmesin. Her balta darbesi, her adım ve her düşüş o anki koşullardan doğsun: kim vurdu, ne kadar yorgun, neye vurdu, zemin ne, rüzgâr nereden esiyor. Bunu yaparken simülasyonun hızı ve mevcut mimari korunacak.

## Temel ilkeler
1. **Simülasyon hâkimdir, fizik görseldir.** Fizik yalnızca render katmanında (`js/render/physics/`) çalışır ve sim durumunu değiştirmez. Simülasyon Node'da çalışmaya devam eder, eğitim ve değerlendirme betikleri etkilenmez.
2. **Tek olay hattı.** Karakterler, bitki örtüsü ve fizik ortak bir `fx` olay hattına olay yazar; görsel efekt de ses de oradan okur. Bugünkü `impacts` dizisi buna genişler. Olay yapısı: `{ type, x, y, z, material, strength, dir, sim }`. Görüntüyle ses böylece aynı kaynaktan beslenir ve eşzamanlı kalır.
3. **Tek rüzgâr alanı.** Zamanda ve uzayda değişen, ani esintili tek bir rüzgâr vektörü olacak. Çimen, ağaç, saç, etek, bayrak, parçacık ve rüzgâr sesi hep bu alanı okur.
4. **Sabit değil, parametrik.** Animasyon eğrileri ve ses sentezi her Sim'e, her nesneye ve her olaya göre parametre alır: mizaç, yaş, yorgunluk, ruh hâli, malzeme ve darbe gücü. Üstüne entropi eklenir; tekrarlanabilirlik zaten bilerek kapalı.
5. **Yeni ağır bağımlılık yok.** Önce yay, verlet ve modal sentez gibi küçük ve hızlı kendi çözümlerimizle gidilecek. Ragdoll yetersiz kalırsa yedek seçenek Rapier'dir (`@dimforge/rapier3d-compat`, CDN üzerinden WASM).
6. **Kameraya göre LOD.** Bütçeyi yalnızca kameraya yakın Sim'ler ve nesneler harcar:
   - 0–60 m: tüm özellikler.
   - 60–150 m: basitleştirilmiş.
   - Daha uzak: bugünkü sistem.
   Grafik kalitesi ayarı bu sınırları ölçekler.

---

## Aşama 1 — Fizik altyapısı (`js/render/physics/`)
| Modül | İçerik |
|---|---|
| `springs.js` | İkinci derece dinamik (f = frekans, ζ = sönüm, r = tepki). Pozlarda aşma, gecikmeli takip ve geri yaylanma sağlar. Vektör ve açı sürümleri olacak. |
| `verlet.js` | Noktalar, mesafe kısıtları, zemin çarpışması (`world.groundAt`) ve rüzgâr kuvveti. Zincir, kumaş ve hafif ragdoll bunun üzerine kurulur. |
| `debris.js` | Instanced küçük katı parçalar: yonga, taş, tahta, kemik. Yer çekimi, sekme, sürtünme, yuvarlanma ve uyku durumu olacak. Yere çarpınca `fx`'e `land` olayı yazar, böylece sesi de olur. |
| `wind.js` | Global rüzgâr alanı (gürültü + esinti). Hem shader uniform'larına hem ses motoruna veri verir. |
| `fx.js` | Olay hattı ve kare bütçesi (en fazla aktif gövde ve kare başına olay sayısı). |

**Kazanç:** Parçacıkların çoğu nokta (Points) yerine instanced mesh'e geçer. Bu, WebGPU'da şu an kapalı olan kıvılcım ve yonga efektlerini de geri açar.
**Kabul ölçütü:** 300 Sim ve 400 aktif parça varken render maliyeti kare başına 2 ms'nin altında kalmalı (orta sınıf dizüstü).

## Aşama 2 — Organik karakter hareketi
1. **Yaylı poz geçişi:** Bugünkü üstel `lerp`, poz anahtarı başına ikinci derece dinamikle değişecek.
   - f ve ζ değerleri mizaçtan, yaştan ve yorgunluktan gelir: gençler çevik ve hafif aşmalı, yaşlılar ağır ve sönümlü, yorgunlar gecikmeli hareket eder.
   - Kol savrulduktan sonra gövde biraz takip eder (follow-through).
2. **İkincil hareket:** Uzun saç, sakal, etek ucu, kukuleta ucu ve kemerdeki kese kısa verlet zincirleriyle sallanır. Göbek ve sırtta taşınan sandık yaylı olur. Hepsi rüzgârdan etkilenir.
3. **Ayak IK ve adım kilidi:**
   - İki kemikli IK ile ayaklar eğimli zemine basar; yokuşta kalça alçalır.
   - Yürüme fazı zamana göre değil katedilen mesafeye göre ilerler; ayak kayması biter.
   - Adım anında `step` olayı oluşur ve zemin türünü taşır.
4. **Bakış ve canlılık:**
   - Baş ve göz; konuşulan kişiye, yakındaki tehlikeye, yeni bir sese ve geçen birine döner.
   - Göz kırpılır.
   - Nefes hızı yorgunluğa ve koşuya bağlı olur.
   - Boşta dururken ağırlık bir ayaktan diğerine geçer; her Sim'in kendi gürültü tohumu vardır, hareket döngüye girmez.
5. **Ruh hâli ve ahlak yürüyüşe yansır:**
   - Aç ve üzgün Sim: baş önde, adımlar kısa.
   - Mutlu Sim: zıplamalı yürür.
   - Zalim Sim: sinsi ve omuzları içe dönük.
   - Erdemli Sim: dik duruşlu.
   - Yaralı Sim: topallar; bu zaten var, yay sistemiyle doğallaşacak.
6. **Kararsızlık görünür olur:** PPO veya bandit olasılıkları birbirine yakınsa (entropi yüksekse) Sim eyleme başlamadan önce kısa bir an durur, etrafına bakar ya da başını kaşır. Yapay zekânın iç durumu böylece bedenden okunur.
7. **Gerçekçi iş:**
   - Darbe gücü ve hızı yorgunluğa ve güce göre değişir.
   - Zaman zaman ıska geçilir.
   - Alın silinir, bele dayanılıp soluklanılır.
   - Balta odunda bir an saplı kalır ve çekilip çıkarılır.
   - Kazmanın taşa çarpınca geri teptiği görülür.
8. **Savaş tepkileri:**
   - Darbe yiyen Sim, vuruş yönünde yaylı bir sarsılma ve geri sendeleme yaşar.
   - Kalkanlı Sim bazı darbeleri bloklar; bu `block` olayıyla gösterilir ve ayrı bir sesi olur.
   - Savaşçılar birbirinin etrafında döner, mesafe kollar.
9. **Ragdoll ölüm:** Senaryolu `die` pozu kaldırılır. Ölen Sim, son pozundan ve öldürücü darbenin yönünden başlayan 10 noktalı bir verlet ragdoll'a döner. Yere oturunca ceset görünümüne geçer. Cenazecinin taşıdığı ceset gevşek bir zincir olarak sallanır.
10. **Yerel kaçınma:** Kalabalıkta Sim'lerin iç içe geçmesini önlemek için render tarafında hafif bir ayrışma ofseti uygulanır. Sim konumu değişmez.

## Aşama 3 — Dünya fiziği
- **Ağaç devrilmesi:** Gerçek bir pivot dinamiği kullanılır (açısal ivme ∝ g/L · sin θ).
  - Ağaç, kesenin tersi yönüne devrilir.
  - Yere çarpınca bir kez seker; dallar ve yapraklar patlar, kütük kalır.
  - Devrilmeden önce gıcırtı ve çatırtı olayları sırayla oluşur.
- **Taş madenciliği:** Kaya, miktar azaldıkça adım adım küçülür ve çatlak dokusu kazanır. Kopan parçalar sekip durur.
- **Kumaş:** Belediye ve pazar bayrakları, çamaşır ipleri ve tente kenarları verlet kumaş olur; rüzgâr alanına tepki verir.
- **Su:**
  - Kıyıda, nehirde ve köprüde suya düşen parça, su shader'ında halka (ripple) ve sıçrama oluşturur.
  - Sürgün sandalı ve iskeledeki tekneler kaldırma kuvvetiyle sallanır.
- **İnşaat ve yıkım:**
  - İnşaatta tahtalar yerine otururken hafif bir oturma animasyonu oynar.
  - Baskında yağmalanan binadan tahta ve saman parçaları savrulur.
  - Yanan yapı çökme parçaları bırakır.
- **Hava etkileşimi:**
  - Yağmurda zemin ıslak görünür (roughness düşer), adımlar su sıçratır.
  - Karda geçici ayak izleri kalır (yakın LOD'da, halka tampon).

## Aşama 4 — Ses motoru 2.0 (`js/audio/`)
1. **Uzamsal ses:**
   - Her ses, kameraya göre `PannerNode` (HRTF) ile konumlanır.
   - Uzaklıkla birlikte hem ses düzeyi hem tizler düşer (hava yutumu, lowpass).
   - Bina arkasında kalan kaynak boğuklaşır (basit örtme ışını).
2. **Ortam yankısı:** Kod içinde üretilen dürtü yanıtlarıyla (`ConvolverNode`) çalışır. Açık arazide kuru, köy sokağında kısa yankılı, ormanda dağınık, maden çevresinde derin olur. Islak/kuru oranı kamera konumuna göre yumuşakça değişir.
3. **Ses havuzu ve öncelik:**
   - En fazla 32 eş zamanlı ses olur; düşük öncelikli olanlar sanallaştırılır.
   - Her ses türü için eş zamanlılık sınırı vardır.
   - Önemli olaylar (savaş borusu, ölüm, gök gürültüsü) ortamı kısar (ducking).
4. **Fiziğe dayalı sentez (modal sentez):** Darbe sesi, malzeme çiftinden (odun, taş, metal, et, toprak, saman) ve fizikten gelen darbe gücünden üretilir. Sönen sinüs rezonatörlerinin frekansı ve sönümü her nesneye özel bir "tını tohumu" ile, entropiyle birlikte hafifçe kayar. Böylece her ağaç ve her kaya biraz farklı ses verir.
5. **Yeni ses katmanları:**
   - **Adımlar:** Zemin türüne göre (çimen, toprak yol, taş meydan, ahşap köprü, kar, yağmurda çamur) değişir. Koşarken kumaş hışırtısı eklenir.
   - **Savuruş:** Vuruştan önce aletin hızına göre süzgeçli bir "vuuş" duyulur; kurulma eğrisiyle eşzamanlıdır.
   - **Ağaç:** Gıcırtı, ardından çatırtı, devrilme hışırtısı, gümbürtü ve yaprak yağmuru sırayla gelir.
   - **Parçalar:** Yere düşen yonga ve taş parçaları tıkırdar (`land` olaylarından).
   - **Sesler:**
     - Formant sentezle efor homurtusu, acı, şaşkınlık ve gülme sesleri üretilir. Ork formantları daha pestir.
     - Pazarda, yakındaki Sim sayısına göre kalabalık uğultusu duyulur.
   - **Hayvanlar:** Kurt olayında uluma, çiftliklerde tavuk ve inek sesleri, köpek havlaması.
   - **Su:** Kıyıya yakınken dalga sesi, nehir kenarında akıntı sesi. Yağmur, çatıda ve toprakta farklı duyulur.
   - **Ateş:** Faal fırın ve demirci bacalarında yerel çıtırtı (bugün yalnızca kamp ateşinde var).
   - **Çan ve davul:** Şafak ve öğle çanı, cenazede yas çanı, ork baskınında savaş davulu.
6. **Uyarlanabilir müzik (isteğe bağlı, ayarla kapatılabilir):**
   - Kod içinde üretilir ve ortaçağ modlarını kullanır (Dorian, Mixolydian).
   - Çalgılar: drone, Karplus-Strong ile lavta ve basit bir flüt.
   - Durumlar: barış/gündüz, gece, savaş, yas, şenlik. Geçişler ölçü sonunda yapılır.
7. **Zaman eşleme:** Olaylar `AudioContext` saatine planlanır. 5× ve 10× hızda olay bütçesi inceltilir; ses yığılması ve cızırtı olmaz.

## Aşama 5 — Ayarlar, performans ve test
- **Ayar ekranı:**
  - Grafik sekmesi: fizik ayrıntısı (kapalı/düşük/yüksek), ragdoll, kumaş, ayak IK.
  - Ses sekmesi: uzamsal ses, yankı, müzik, sesler (vokal) ve ses düzeyleri.
- **Hata ayıklama katmanı (`F9`):** Aktif gövde sayısı, kumaş ve zincir sayısı, aktif ses sayısı, kare süresi dağılımı.
- **Testler:**
  - Node birim testleri: yay kararlılığı (büyük dt'de patlamama), verlet enerji sönümü, modal sentez parametre sınırları.
  - Playwright: kesme, savaş ve devrilme sahnelerinin ekran görüntüleri; konsolda hata olmaması; WebGPU'dan WebGL'e geçiş.
  - `OfflineAudioContext` ile ses render testi: tepe seviye sınırı aşılmamalı, sessizlik ya da NaN olmamalı.

---

## Önerilen sıra ve kapsam
| Sıra | İş | Etki | Boyut |
|---|---|---|---|
| 1 | Aşama 1 altyapısı + yaylı poz + mesafe kilitli adım | En hızlı "organik his" kazancı | Orta |
| 2 | Uzamsal ses + zemin türüne göre adım + savuruş + modal darbe | Görüntüyle uyumlu, tekrarsız ses | Orta |
| 3 | İkincil hareket (saç, etek) + bakış + nefes + ruh hâli yürüyüşü | Karakterler canlı görünür | Orta |
| 4 | Fizikli parçalar + ağaç pivotu + ragdoll ölüm | Kesme ve savaş "gerçekçi" hissi | Büyük |
| 5 | Ayak IK + savaş tepkileri ve blok + kararsızlık animasyonu | Ayrıntı ve yapay zekâ görünürlüğü | Orta |
| 6 | Kumaş, su halkası, yıkım parçaları | Dünya canlılığı | Orta |
| 7 | Yankı, örtme, vokaller, hayvanlar, çan ve davul | Ses zenginliği | Orta |
| 8 | Uyarlanabilir müzik | Atmosfer | Orta |

## Riskler
- **CPU bütçesi:** IK, zincir ve ragdoll yalnızca yakın LOD'da çalışacak. Yaylar ucuzdur (Sim başına yaklaşık 25 anahtar).
- **Ses yığılması:** Bütçe ve havuz şart; 10× hızda olaylar inceltilecek.
- **WebGPU:** Instanced parçalar desteklenir. Kumaş için `onBeforeCompile` kullanılmayacak, köşe güncellemesi CPU'da yapılacak.
- **Mobil:** HRTF pahalıdır; düşük kalitede `StereoPannerNode`'a düşülecek.

---

## Uygulama notları

### Yapılanlar
| Aşama | Dosyalar |
|---|---|
| 1 — Altyapı | `js/render/physics/springs.js`, `wind.js`, `verlet.js`, `debris.js`, `worldfx.js`. Olay hattı: `Renderer3D.handleImpacts` → `lastImpacts` (görüntü ve ses aynı listeden beslenir) |
| 2 — Karakter | `js/render/characters.js`: yaylı poz, mesafe kilitli adım, ayak IK, saç/etek yayı, göz kırpma, nefes, bakış, ruh hâli/ahlak yürüyüşü, kararsızlık duraksaması, iş temposu, ıska, saplanma, geri tepme, soluklanma, darbe/blok tepkisi, 15 eklemli verlet ragdoll, yerel kaçınma, savaşta çevre dönme |
| 3 — Dünya | `vegetation.js`: pivot dinamikli ağaç devrilmesi ve kayaların kararması. `worldfx.js`: bayrak, su halkası, kar izi. `renderer.js`: ıslak zemin, yağmur halkaları, yıkım ve yağma parçaları. `buildings.js`: inşaat parçalarının yerine oturması |
| 4 — Ses | `js/audio/modal.js`, `synth.js`, `spatial.js`, `music.js`; `js/ui/audio.js` (motor) |
| 5 — Ayar/test | Ayar ekranı (Grafik ve Ses sekmeleri), `F9` katmanı, `tools/test_physics.mjs`, `LIVING_WORLD.ui.audio.selfTest()` |

### Plandan sapmalar
- **Su halkaları:** Su shader'ı değiştirilmedi; halkalar su yüzeyinde genişleyen halka mesh'leri olarak yapıldı (WebGPU'da da çalışır).
- **Kaya çatlakları:** Doku kullanılmadı; kazıldıkça renk koyulaşıyor ve her vuruşta kaya sarsılıyor.
- **Tekneler:** Oyunda sandal ya da tekne modeli olmadığı için kaldırma kuvveti eklenmedi.
- **Kumaş:** Yalnızca bayraklar yapıldı; çamaşır ipi ve tente kenarı yapılmadı.
- **HRTF:** Mobilde otomatik geçiş yok; **Ses → Uzamsal ses** kapatılırsa daha hafif stereo kaydırma (equalpower) kullanılır.
- **Ragdoll:** Ceset taşınınca ya da 40 sn sonra ceset modeline devreder. Aynı anda en fazla 40 ragdoll olur.

### Ölçümler (bu ortamda)
- **Node (300 Sim, kamera kasaba merkezinde, 255 Sim yakın planda):**
  - Karakter güncellemesi eski sistemde 2,1–2,4 ms; fizik "yüksek"te 3,7 ms, yani +1,4 ms.
  - Parça sistemi (400–800 gövde) 0,05–0,15 ms.
  - Toplam ek maliyet yaklaşık 1,5 ms; plan hedefi 2 ms'nin altında.
- **Testler:** `node tools/test_physics.mjs` 15/15 geçti. Tarayıcı ses öz testi: 31 sentezin tamamı NaN'sız ve tepe seviyesi sınırda.
- **Doğrulanamayanlar:** Testler başsız tarayıcıda (yazılımsal GPU) yapıldı. Gerçek ekran kartında kare hızı ve gerçek hoparlörde sesin nasıl duyulduğu burada doğrulanamadı.
