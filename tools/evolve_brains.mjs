// Doğal seçilim deneyi: beyin türleri eşit dağıtılır, çocuklar ebeveynin beynini alır
// (kalıtım olasılığı ayarlanabilir; kalanı mutasyon). Uzun simülasyon sonunda hangi soyun
// hayatta kaldığı, payları, doğum/ölüm ve nesil sayıları raporlanır.
// Kullanım: node tools/evolve_brains.mjs [gün=200] [tohum sayısı=3] [kalıtım=1] [nüfus=200]
// Not: 1 yıl = 1 gün (cfg.life.daysPerYear); 16 günde yetişkin olunur, ~85 günde ölünür.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { SimulationEngine } from '../js/sim/engine.js';
import { BRAIN_KEYS, BRAINS } from '../js/ai/brains.js';
const days = +(process.argv[2] || 200), seeds = +(process.argv[3] || 3), inherit = +(process.argv[4] ?? 1), pop = +(process.argv[5] || 200);
const load = p => existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null;
const model = load('models/ppo_policy.json'), wmodel = load('models/ppo_wealth.json');
const runs = [], every = Math.max(1, Math.round(days / 10));
const pct = (a, b) => b ? (100 * a / b).toFixed(1) + '%' : '-';
for (let k = 0; k < seeds; k++) {
  const seed = 4100 + k * 31, t0 = Date.now();
  const e = new SimulationEngine({ seed, pop: { initial: pop }, ai: { mix: Object.fromEntries(BRAIN_KEYS.map(b => [b, 1])), inherit }, chaos: { entropy: false } });
  e.brains.loadModel(model, 'ppo'); e.brains.loadModel(wmodel, 'ppoWealth');
  const rows = [];
  for (let d = 1; d <= days; d++) {
    for (let i = 0; i < 1440; i++) e.tick();
    if (d % every === 0 || d === days) {
      const c = e.brains.census(); rows.push({ gün: d, nüfus: c.total, ...Object.fromEntries(BRAIN_KEYS.map(b => [BRAINS[b].short, c.n[b]])), nesil: Math.max(...Object.values(c.maxGen)) });
    }
    if (!e.sims.length) { console.log(`  tohum ${seed}: ${d}. günde nüfus tükendi`); break; }
  }
  const c = e.brains.census(), br = e.brains, F = br.founders;
  console.log(`\nTohum ${seed} (${((Date.now() - t0) / 1000).toFixed(0)} sn):`); console.table(rows);
  const res = Object.fromEntries(BRAIN_KEYS.map(b => [b, { kurucu: F[b], son: c.n[b], pay: c.total ? c.n[b] / c.total : 0, doğum: br.births[b], ölüm: br.deaths[b], enİleriNesil: c.maxGen[b], tükendiğiGün: br.extinct[b] ?? null }]));
  runs.push({ seed, days: e.day, total: c.total, mutations: br.mutations, res, curve: br.evo.map(s => ({ day: s.day, n: s.n })) });
}
// özet: tohumlar boyunca ortalama son pay, kazanma sayısı, hayatta kalma
const sum = Object.fromEntries(BRAIN_KEYS.map(b => [b, { pay: 0, kazandı: 0, hayatta: 0, kurucu: 0, son: 0, doğum: 0, ölüm: 0 }]));
for (const r of runs) {
  const win = BRAIN_KEYS.reduce((a, b) => r.res[b].son > r.res[a].son ? b : a, BRAIN_KEYS[0]);
  for (const b of BRAIN_KEYS) { const o = sum[b], x = r.res[b]; o.pay += x.pay / runs.length; o.kurucu += x.kurucu; o.son += x.son; o.doğum += x.doğum; o.ölüm += x.ölüm; if (x.son > 0) o.hayatta++; if (b === win && x.son > 0) o.kazandı++; }
}
const table = Object.fromEntries(BRAIN_KEYS.map(b => [BRAINS[b].name, { 'ort. son pay': pct(sum[b].pay, 1), 'birinci': `${sum[b].kazandı}/${runs.length}`, 'hayatta kaldı': `${sum[b].hayatta}/${runs.length}`, kurucu: sum[b].kurucu, son: sum[b].son, doğum: sum[b].doğum, ölüm: sum[b].ölüm, 'büyüme': sum[b].kurucu ? '×' + (sum[b].son / sum[b].kurucu).toFixed(2) : '-' }]));
console.log(`\n=== ÖZET: ${runs.length} tohum × ${days} gün, kalıtım %${Math.round(inherit * 100)} ===`); console.table(table);
const best = BRAIN_KEYS.reduce((a, b) => sum[b].pay > sum[a].pay ? b : a, BRAIN_KEYS[0]);
console.log(`En başarılı soy: ${BRAINS[best].name} (ortalama pay ${pct(sum[best].pay, 1)})`);
writeFileSync('models/evolve_report.json', JSON.stringify({ days, seeds, inherit, pop, date: new Date().toISOString(), summary: table, runs }, null, 1));
console.log('Rapor: models/evolve_report.json');
