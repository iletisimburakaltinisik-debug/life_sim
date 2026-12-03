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
| PPO | Proximal Policy Optimization | **Önceden** (tarayıcısız) | 31 boyutlu gözlem → 2×64 tanh MLP → maskeli softmax; tarayıcıda yalnızca çıkarım |
| BANDIT | LinUCB bağlamsal haydut | **Anında** (simülasyon içinde) | Her eylemin iyilik hâline etkisini doğrusal modelle öğrenir, güven aralığıyla keşif yapar |

## Eğitim kararı: PPO neden önceden?
- PPO yüz binlerce karar örneği ister; tarayıcıda eğitim kareleri dondurur ve her oturumda sıfırdan başlar.
- Önceden eğitim tekrarlanabilir: tohum, süre ve sonuç `models/` altında saklanır.
- Aynı simülasyon kodu Node'da çalıştığı için eğitim ortamı ile oyun ortamı **birebir aynıdır** (Python'a kopyalamak tutarsızlık riski doğururdu).
- Anında öğrenmenin değerini göstermek için ayrı bir beyin var: LinUCB bandit, oyun sırasında halk başına ortak bir modelle öğrenir.

## Ödül
`wellbeing(s)` = tokluk, enerji, barınma, sosyal, para (log), can, iş ve evin ağırlıklı toplamı − hastalık − hapis.
Ödül = iki karar arasındaki iyilik hâli değişimi ×10 + 0,02 hayatta kalma bonusu; ölüm −3.

## Araçlar
- `node tools/train_ppo.mjs [dakika] [bölüm günü]` → `models/ppo_policy.json`, `models/training_log.json`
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
