# Yapay Zekâ Geliştirme Planı

## Hedef
Sim'lerin bir kısmını farklı karar modelleriyle akıllandırmak; geri kalanı eskisi gibi
kural tabanlı (if-else) devam etmek. Her Sim'in hangi modeli kullandığı her yerde
etiketli olmalı ve modeller canlı olarak karşılaştırılabilmeli.

## Mimari ilke: ortak eylem maskesi
Mevcut karar sistemi (`js/sim/ai.js`) her Sim için o an **uygulanabilir** üst düzey
eylemleri (uyu, ye, çalış, iş ara, sat, ev yap, çal, sadaka ver…) gerekçeleriyle üretir.
Bu liste tüm beyinler için **eylem maskesidir**: beyinler yalnızca seçim yapar, eylemi
planlayıp yürütmek yine aynı kodla olur. Böylece:
- simülasyon kuralları hiçbir beyin tarafından çiğnenemez,
- beyinler adil karşılaştırılır (aynı seçenekler, aynı yürütme),
- yeni beyin eklemek tek bir `rank()` dalı yazmaktır (`js/ai/brains.js`).

## Beyinler
| Etiket | Model | Öğrenme | Nasıl karar verir |
|---|---|---|---|
| IF-ELSE | Kural tabanlı | Yok | Orijinal sabit skorlar + küçük rastgelelik |
| UTILITY | Utility AI | Yok | İhtiyaç başına tepki eğrileri (lojistik, karesel), çarpımsal değerlendirme, mevcut işe atalet |
| GOAP | Goal-Oriented Action Planning | Yok (planlar) | En acil hedefi seçer, sembolik dünya durumunda A* ile ≤4 adımlık plan kurar, ilk adımı uygular |
| PPO | Proximal Policy Optimization | **Önceden** (tarayıcısız) | 31 boyutlu gözlem → 2×64 tanh MLP → maskeli softmax; hedef: iyilik hâli |
| PPO-₺ | PPO-Servet | **Önceden** (tarayıcısız) | Aynı ağ yapısı, ayrı model; hedef: yalnızca azami net servet |
| BANDIT | LinUCB bağlamsal haydut | **Anında** (simülasyon içinde) | Her eylemin iyilik hâline etkisini doğrusal modelle öğrenir, güven aralığıyla keşif yapar |

## Eğitim kararı: PPO neden önceden?
- PPO yüz binlerce karar örneği ister; tarayıcıda eğitim kareleri dondurur ve her oturumda sıfırdan başlar.
- Önceden eğitim tekrarlanabilir: tohum, süre ve sonuç `models/` altında saklanır.
- Aynı simülasyon kodu Node'da çalıştığı için eğitim ortamı ile oyun ortamı **birebir aynıdır** (Python'a kopyalamak tutarsızlık riski doğururdu).
- Anında öğrenmenin değerini göstermek için ayrı bir beyin var: LinUCB bandit, oyun sırasında halk başına ortak bir modelle öğrenir.

## Ödül
`wellbeing(s)` = tokluk, enerji, barınma, sosyal, para (log), can, iş ve evin ağırlıklı toplamı − hastalık − hapis.
Ödül = iki karar arasındaki iyilik hâli değişimi ×10 + 0,02 hayatta kalma bonusu; ölüm −3.

## PPO-Servet ödülü
`wealthOf(s)` = nakit + envanter değeri + sahip olunan işletmelerin (kasa + stok) ×0,6 + ev başına 35.
Ödül = ln(1+servet) değişimi ×6 + 0,005; tokluk < 20 iken −0,06, ağır hastalıkta −0,03; ölüm −10. Ahlak ve konfor ödüle girmez.
İlk sürüm (yalnızca −3 ölüm cezası) en yüksek serveti biriktirdi ama açlıktan öldü — tipik ödül istismarı; hayatta kalma kısıtı bu yüzden eklendi.
Suç eylemleri yine ahlak sisteminin izin verdiği Sim'lerin maskesinde görünür; servet odaklı ajan kuralları çiğneyemez.

## Özgür irade: iyi ya da kötü olmayı ajan seçer
- `ai.freeWill` (varsayılan açık): kural tabanlı olmayan beyinlerde ahlak eylemlerinin (yankesicilik, soygun, saldırı, sadaka, bağış, gönüllü inşaat…) maske eşikleri gevşetilir. Kötülük için kapı en az 0,65, iyilik için en az 0,55 eğilim düzeyinde açılır, yani aday hemen her zaman maskede görünür.
- Skorlar gerçek ahlak eğilimini kullanmaya devam eder. Yön; açlık, ödül, kişisel deneyim ve modelin politikasıyla belirlenir; yapılan eylemler de ahlak puanını kaydırır (geri besleme).
- Gözlem (büyük ada, 6 gün, tohum 777, ilk nesil): öğrenen beyinlerde iki yöne de belirgin kayma oldu (iyiye 5–8, kötüye 3–4 Sim/beyin). PPO-Servet'te iyiye geçen olmadı, ortalama ahlak düştü, yani servet hedefi kendiliğinden kötülüğe itiyor. Kural tabanlılarda ortalama değişim yaklaşık 0.
- PPO ve PPO-Servet modelleri büyük ada ve özgür irade ile yeniden eğitildi (7'şer dakika). `eval_brains 16 3` sonuçları: PPO en yüksek iyilik hâli (0,82) ve ev sahipliği (%98); PPO-Servet en yüksek servet (292, diğerlerinin yaklaşık 3,6–7 katı), ölüm oranı %4,2.

## Organiklik ve öngörülemezlik (tekrarlanabilirlik bilerek yok)
- **Gerçek entropi:** Ada tohumdan üretilir; yaşam başlarken ve her sim-saatinde rastgele üreteçler işletim sisteminin kriptografik entropisiyle karıştırılır. Aynı tohum aynı adayı, ama her seferinde farklı bir tarihi üretir.
- **Bireysellik:** Her Sim'in kalıcı kişisel eylem eğilimleri (ebeveynden kısmen geçer) ve bir mizacı (karar sıcaklığı) vardır.
- **Ruh hâli:** Açlık, hastalık ve yorgunluk kararları daha düzensiz (keşifçi) yapar.
- **Kişisel deneyim:** Her Sim, hangi eylemin kendisine iyi geldiğini kendi hafızasında biriktirir ve tercihlerini buna göre kaydırır (Utility, GOAP, PPO, bandit).
- **Sıkılma:** Aynı boş zaman eylemini art arda yapmak çekiciliğini azaltır.
- **Dünya olayları:** şenlik, bereket, kuraklık, kurt saldırısı, define, yangın, gezgin ozan, fare salgını.
- Değerlendirme betiği adil karşılaştırma için entropiyi kapatır (`chaos.entropy: false`); oyunun kendisinde varsayılan olarak açıktır.

## Araçlar
- `node tools/train_ppo.mjs [dakika] [bölüm günü]` → `models/ppo_policy.json`, `models/training_log.json`
- `node tools/train_ppo.mjs [dakika] [bölüm günü] wealth` → `models/ppo_wealth.json`, `models/ppo_wealth_log.json`
- `node tools/eval_brains.mjs [gün] [tohum sayısı]` → beyinleri eşit dağıtıp karşılaştırır, `models/eval_report.json`

## Arayüz
- Denetçi: beyin etiketi, öğrenme türü, karar izi (skorlar / olasılıklar / GOAP hedef ve planı / ödül).
- 3D: `M` tuşu halkaları ahlak → beyin → kapalı arasında değiştirir.
- İzleme Merkezi → 🧠 Yapay Zekâ: beyin başına iyilik hâli zaman serisi, para, istihdam, ölüm, model bilgisi.
- Başlangıç ekranı → 🧠 Yapay Zekâ: beyin dağılımı ve çocuğa geçme olasılığı.

## Sonraki adımlar
1. Değerlendirmeyi CI'da her değişiklikte çalıştırmak (denge + beyin regresyonu).
2. PPO'yu kendi kendine oynama ile (tüm Sim'ler PPO) ve daha uzun bölümlerle (tam yıl) eğitmek.
3. Davranış klonlama: GOAP/Utility kararlarından küçük bir ağ öğretip PPO'ya başlangıç noktası yapmak.
4. Çok ajanlı ödül: aile ve halk refahını ödüle katmak (bencil politikaları dengelemek).
5. Eylem içi kararlar (hangi işe başvurmalı, hangi fiyattan satmalı) için ikinci seviye politikalar.
