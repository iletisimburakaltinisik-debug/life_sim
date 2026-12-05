// Fizik ve ses parametre testleri (Node): yay kararlılığı, verlet enerji sönümü,
// ragdoll yerleşmesi, kumaş sınırlılığı, modal sentez parametre sınırları.
// Kullanım: node tools/test_physics.mjs
import { springK, springStep, damp } from '../js/render/physics/springs.js';
import { Ragdoll, ClothGrid } from '../js/render/physics/verlet.js';
import { modalModes, MATERIALS } from '../js/audio/modal.js';
let fail = 0; const ok = (c, m) => { console.log((c ? '✔' : '✘') + ' ' + m); if (!c) fail++; };

// 1) yay: büyük dt'de patlamaz, hedefe yakınsar, aşma sınırlı
for (const dt of [1 / 240, 1 / 60, 1 / 15, 0.1, 0.25]) {
  const K = springK(6, 0.6, 0), y = { a: 0 }, v = { a: 0 }, xp = { a: 0 }, x = { a: 1 }; let mx = 0;
  for (let i = 0; i < Math.ceil(4 / dt); i++) { springStep(['a'], y, v, x, xp, dt, K); mx = Math.max(mx, y.a); }
  ok(Number.isFinite(y.a) && Math.abs(y.a - 1) < 0.02 && mx < 1.25, `yay dt=${dt.toFixed(4)}: son ${y.a.toFixed(3)}, en yüksek ${mx.toFixed(3)}`);
}
{ const s = { y: 0, v: 0 }; for (let i = 0; i < 300; i++) damp(s, 0.5, 1 / 30, 9, 0.3); ok(Math.abs(s.y - 0.5) < 0.01, `sönümlü yay yakınsar (${s.y.toFixed(3)})`); }
{ const K = springK(2, 0.5, 1), y = { a: 0 }, v = { a: 0 }, xp = { a: 0 }, x = { a: 3 }; springStep(['a'], y, v, x, xp, 1 / 60, K); ok(Math.abs(v.a) < 50, `poz sıçramasında hız sınırlı (${v.a.toFixed(2)})`); }

// 2) ragdoll: düz zeminde yerleşir, uyur, kemik boyları korunur, yerin altına girmez
const J = [[0, 0.95, 0], [0, 1.65, 0], [0, 1.8, 0], [-0.29, 1.6, 0], [-0.29, 1.28, 0], [-0.29, 0.95, 0], [0.29, 1.6, 0], [0.29, 1.28, 0], [0.29, 0.95, 0], [-0.11, 0.93, 0], [-0.11, 0.51, 0], [-0.11, 0.09, 0], [0.11, 0.93, 0], [0.11, 0.51, 0], [0.11, 0.09, 0]];
for (const power of [0.9, 3.4]) {
  const r = new Ragdoll(J, () => 0, { x: 1, z: 0 }, power), L0 = r.dist(9, 10); let t = 0, minY = 9;
  while (!r.asleep && t < 10) { r.step(1 / 60); t += 1 / 60; for (let i = 0; i < 15; i++) minY = Math.min(minY, r.p[i * 3 + 1]); }
  const top = Math.max(...Array.from({ length: 15 }, (_, i) => r.p[i * 3 + 1]));
  ok(r.asleep && top < 0.6 && minY > -0.01 && Math.abs(r.dist(9, 10) - L0) < 0.05, `ragdoll (itki ${power}): ${t.toFixed(1)} sn'de yattı, en yüksek eklem ${top.toFixed(2)} m, en alçak ${minY.toFixed(3)} m, uyluk ${r.dist(9, 10).toFixed(2)}/${L0.toFixed(2)}`);
}
{ const r = new Ragdoll(J, (x) => x * 0.3, null, 0.5); for (let i = 0; i < 600; i++) r.step(1 / 60); let below = 0; for (let i = 0; i < 15; i++) if (r.p[i * 3 + 1] < r.p[i * 3] * 0.3 - 0.01) below++; ok(below === 0, `ragdoll eğimli zeminde yerin altına girmez`); }

// 3) kumaş: sert rüzgârda bile sınırlı kalır, sabit kenar yerinde
{ const c = new ClothGrid(0, 5, 0, 1.6, 1, 11, 7); let maxD = 0; for (let i = 0; i < 1200; i++) c.step(1 / 60, 1.5, 0.4, 1); for (let i = 0; i < c.n; i++) maxD = Math.max(maxD, Math.hypot(c.p[i * 3], c.p[i * 3 + 1] - 5, c.p[i * 3 + 2]));
  ok(Number.isFinite(maxD) && maxD < 2.4 && c.p[0] === 0 && c.p[1] === 5, `kumaş sınırlı (en uzak nokta ${maxD.toFixed(2)} m, sabit kenar yerinde)`); }

// 4) modal sentez: frekans/sönüm/genlik makul aralıkta; güç ve boyut beklenen yönde
for (const m of Object.keys(MATERIALS)) for (const st of [0.05, 1, 2]) {
  const P = modalModes(m, st, 42, 1, () => 0.5);
  const good = P.modes.length > 0 && P.modes.every(x => x.f > 20 && x.f < 16000 && x.d > 0 && x.d < 5 && x.a > 0 && x.a <= 1) && P.gain > 0 && P.gain <= 1;
  if (!good) ok(false, `modal ${m} güç ${st}`);
}
ok(true, 'modal: tüm malzemeler ve güçler için parametreler sınırda');
{ const a = modalModes('wood', 1, 7, 1, () => 0.5), b = modalModes('wood', 1, 8, 1, () => 0.5), big = modalModes('wood', 1, 7, 3, () => 0.5);
  ok(a.modes[0].f !== b.modes[0].f, `farklı nesneler farklı tınlar (${a.modes[0].f.toFixed(0)} / ${b.modes[0].f.toFixed(0)} Hz)`);
  ok(big.modes[0].f < a.modes[0].f, `büyük nesne daha pes (${big.modes[0].f.toFixed(0)} < ${a.modes[0].f.toFixed(0)} Hz)`);
  ok(modalModes('metal', 2, 1).modes.length > modalModes('metal', 0.2, 1).modes.length, 'sert darbe daha çok kip uyandırır'); }
console.log(fail ? `\n${fail} test başarısız` : '\nTüm testler geçti'); process.exit(fail ? 1 : 0);
