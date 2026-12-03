// Beyinleri karşılaştırır: her tohumda tüm beyinler eşit oranda dağıtılır,
// N gün sonra beyin başına iyilik hâli, para, istihdam, ölüm vb. ölçülür.
// Kullanım: node tools/eval_brains.mjs [gün=20] [tohum sayısı=4] [model=models/ppo_policy.json]
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { SimulationEngine } from '../js/sim/engine.js';
import { BRAIN_KEYS } from '../js/ai/brains.js';
const days = +(process.argv[2] || 20), seeds = +(process.argv[3] || 4), mp = process.argv[4] || 'models/ppo_policy.json';
const model = existsSync(mp) ? JSON.parse(readFileSync(mp, 'utf8')) : null;
const wmodel = existsSync('models/ppo_wealth.json') ? JSON.parse(readFileSync('models/ppo_wealth.json', 'utf8')) : null;
const acc = Object.fromEntries(BRAIN_KEYS.map(k => [k, { n0: 0, alive: 0, deaths: 0, wb: 0, wealth: 0, money: 0, hunger: 0, employed: 0, homed: 0, kids: 0, samples: 0 }]));
for (let k = 0; k < seeds; k++) {
  const e = new SimulationEngine({ seed: 9000 + k * 17, ai: { mix: Object.fromEntries(BRAIN_KEYS.map(b => [b, 1])), inherit: 1 }, chaos: { entropy: false } }); // adil karşılaştırma için entropi kapalı
  e.brains.loadModel(model, 'ppo'); e.brains.loadModel(wmodel, 'ppoWealth');
  for (const s of e.sims) acc[s.brain].n0++;
  for (let d = 0; d < days; d++) {
    for (let i = 0; i < 1440; i++) e.tick();
    const st = e.brains.stats();
    for (const b of BRAIN_KEYS) { const o = st[b], a = acc[b]; if (!o.n) continue; a.wb += o.wb; a.wealth += o.wealth; a.money += o.money; a.hunger += o.hunger; a.employed += o.employed; a.homed += o.homed; a.samples++; }
  }
  const st = e.brains.stats();
  for (const b of BRAIN_KEYS) { acc[b].deaths += e.brains.deaths[b]; acc[b].alive += st[b].n; acc[b].kids += st[b].kids * st[b].n; }
  process.stdout.write(`tohum ${k + 1}/${seeds} bitti\n`);
}
const rep = {};
for (const b of BRAIN_KEYS) { const a = acc[b], n = Math.max(1, a.samples); rep[b] = { başlangıç: a.n0, hayatta: a.alive, ölüm: a.deaths, ölümOranı: +(a.deaths / Math.max(1, a.n0)).toFixed(3), iyilikHali: +(a.wb / n).toFixed(3), servet: +(a.wealth / n).toFixed(1), para: +(a.money / n).toFixed(1), tokluk: +(a.hunger / n).toFixed(1), istihdam: +(a.employed / n).toFixed(3), evSahibi: +(a.homed / n).toFixed(3) }; }
console.table(rep);
writeFileSync('models/eval_report.json', JSON.stringify({ days, seeds, model: model ? model.meta : null, results: rep, date: new Date().toISOString() }, null, 1));
