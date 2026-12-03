// PPO EĞİTİMİ (tarayıcısız). Aynı simülasyon kodu kullanılır; Sim'lerin yarısı
// PPO politikasıyla (stokastik) karar verir, diğerleri kural tabanlıdır.
// Her bölüm rastgele tohum ve mevsimle başlar (kış dahil). Sonuç: models/ppo_policy.json
// Kullanım: node tools/train_ppo.mjs [dakika=6] [bölüm günü=12]
import { writeFileSync } from 'node:fs';
import { SimulationEngine } from '../js/sim/engine.js';
import { PPOTrainer } from '../js/ai/ppo.js';
import { OBS_DIM, ACTIONS, OBS_NAMES } from '../js/ai/features.js';
const minutes = +(process.argv[2] || 6), epDays = +(process.argv[3] || 12);
let seed = 1234; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const trainer = new PPOTrainer(OBS_DIM, ACTIONS.length, { rng: rnd, batch: 4096 });
const t0 = Date.now(); let ep = 0, simDays = 0;
while ((Date.now() - t0) / 60000 < minutes) {
  ep++;
  const e = new SimulationEngine({ seed: Math.floor(rnd() * 1e6), time: { startSeason: Math.floor(rnd() * 4) }, ai: { mix: { rules: 1, ppo: 1, utility: 0, goap: 0, bandit: 0 }, inherit: 1 } });
  e.brains.trainer = trainer;
  for (let m = 0; m < epDays * 1440; m++) {
    e.tick();
    if (m % 60 === 0 && trainer.ready()) { const i = trainer.update(); if (i) console.log(`güncelleme ${i.update} · bölüm ${ep} · örnek ${i.samples} · ort. ödül ${i.meanReward.toFixed(4)} · entropi ${i.entropy.toFixed(3)} · KL ${i.kl.toFixed(4)} · ${((Date.now() - t0) / 1000).toFixed(0)} sn`); }
    if ((Date.now() - t0) / 60000 >= minutes) break;
  }
  simDays += e.day - 1;
  for (const s of e.sims) if (s.brain === 'ppo') trainer.terminal(s.id, 0); // bölüm sonu (ölüm değil)
}
const model = trainer.exportModel({ trainedAt: new Date().toISOString(), minutes, episodes: ep, simDays, obs: OBS_NAMES, actions: ACTIONS, algo: 'PPO (clip 0.2, GAE λ=0.92, γ=0.96), 2×64 tanh MLP, maskeli ayrık eylemler, parametre paylaşımı' });
writeFileSync('models/ppo_policy.json', JSON.stringify(model));
writeFileSync('models/training_log.json', JSON.stringify(trainer.log, null, 0));
console.log(`bitti: ${ep} bölüm, ${simDays} sim-günü, ${trainer.steps} karar, ${trainer.updates} güncelleme`);
