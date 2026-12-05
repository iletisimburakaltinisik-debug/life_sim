// Sim modeli testleri (Node): iskeletli çizim yolu eski parçalı yolla birebir aynı sonucu vermeli.
//  • Her parça için: görünürlük, kemik matrisi (afin satırlar) ve renk iki yolda aynı
//  • GLSL'deki maske çözümü ve köşe dönüşümü JS'de taklit edilip dünya konumları karşılaştırılır
//  • Ragdoll çizimi de aynı sözleşmeyle çalışır; LOD listeleri tüm Sim'leri bir kez içerir
// three.js gerekir: THREE_DIR=/yol/node_modules/three node tools/test_models.mjs
//   (ya da depoda: npm i --no-save three@0.160.0 && node tools/test_models.mjs)
import { register } from 'node:module';
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
const repo = fileURLToPath(new URL('..', import.meta.url));
const TD = process.env.THREE_DIR || repo + 'node_modules/three';
if (!existsSync(TD + '/build/three.module.js')) { console.error('three.js bulunamadı. THREE_DIR=/yol/node_modules/three ile çalıştırın ya da: npm i --no-save three@0.160.0'); process.exit(2); }
const B = pathToFileURL(TD + '/').href;
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, n) {
  if (s === 'three') return { url: ${JSON.stringify(B + 'build/three.module.js')}, shortCircuit: true };
  if (s.startsWith('three/addons/')) return { url: ${JSON.stringify(B + 'examples/jsm/')} + s.slice(13), shortCircuit: true };
  return n(s, c); }`));

const THREE = await import('three');
const { SimulationEngine } = await import('../js/sim/engine.js');
const { CharacterView } = await import('../js/render/characters.js');
const { SkinnedBackend, PartsBackend, buildGeoms, mergeSkinned, PARTS, PBONE, BONES } = await import('../js/render/sim/rig.js');
const { Ragdoll } = await import('../js/render/physics/verlet.js');
let fail = 0; const ok = (c, m) => { console.log((c ? '✔' : '✘') + ' ' + m); if (!c) fail++; };

// 1) geometri: LOD0 eski modelle aynı üçgen sayısı, LOD'lar giderek hafifler, parça indeksleri geçerli
const tri = g => (g.index ? g.index.count : g.attributes.position.count) / 3;
const G0 = buildGeoms(0), per = [0, 1, 2].map(q => mergeSkinned(buildGeoms(q)));
const partsTris = PARTS.reduce((a, k) => a + tri(G0[k]), 0);
ok(tri(per[0]) === partsTris, `LOD0 üçgen sayısı parçalı modelle aynı (${tri(per[0])})`);
ok(tri(per[1]) < tri(per[0]) && tri(per[2]) < tri(per[1]), `LOD üçgenleri azalıyor: ${per.map(tri).join(' / ')}`);
ok(per.every(g => g.attributes.aPart.array.every(v => v >= 0 && v < PARTS.length && v === Math.floor(v))), 'parça indeksleri geçerli');
ok(PBONE.every(b => b >= 0 && b < BONES.length) && BONES.length * 3 <= 63, `${PARTS.length} parça → ${BONES.length} kemik, maske texeli ayrık`);

// 2) eşdeğerlik: aynı kareyi iki yola birden çiz (tee), parça parça karşılaştır
const scene = new THREE.Scene();
const P = new PartsBackend(scene, G0), S = new SkinnedBackend(scene);
const tee = { set: (s, k, m) => { P.set(s, k, m); S.set(s, k, m); }, color: (s, k, c) => { P.color(s, k, c); S.color(s, k, c); }, hide: s => { P.hide(s); S.hide(s); }, lod: (s, l) => { P.lod(s, l); S.lod(s, l); }, flush: m => { P.flush(m); S.flush(m); }, info: () => S.info() };
const e = new SimulationEngine({ seed: 7, pop: { initial: 160 } }); for (let i = 0; i < 240; i++) e.tick();
const cv = new CharacterView(scene, { model: 'parts' }); cv.B = tee;
const cam = { x: e.world.tc.x, z: e.world.tc.z };
for (let i = 0; i < 40; i++) { if (i % 10 === 0) e.tick(); cv.update(e, 1, 1 / 30, true, { phys: 2, cam, eye: { x: cam.x, y: 30, z: cam.z + 40 }, nearR: 60, recent: [] }); }

const m4 = new THREE.Matrix4(), col = new THREE.Color();
function compare(label) {
  let parts = 0, visBad = 0, matBad = 0, colBad = 0, posBad = 0, maxErr = 0;
  const slots = [...cv.slots.values(), ...[...cv.dying.values()].map(D => D.slot)];
  const g = per[0], pos = g.attributes.position.array, ap = g.attributes.aPart.array;
  for (const slot of slots) {
    const mk = S.bd.subarray((slot * 64 + 63) * 4, (slot * 64 + 63) * 4 + 4);
    PARTS.forEach((k, pi) => {
      parts++; P.M[k].getMatrixAt(slot, m4); const e = m4.elements;
      const pv = e.some((v, i) => i !== 15 && v !== 0);
      const by = pi >> 3, sv = Math.floor(mk[by] / 2 ** (pi - by * 8) + 0.001) % 2 === 1; // GLSL'deki çözümün aynısı
      if (pv !== sv) { visBad++; return; }
      if (!pv) return;
      const o = (slot * 64 + PBONE[pi] * 3) * 4, d = S.bd, rows = [e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14]];
      if (rows.some((v, i) => Math.abs(v - d[o + i]) > 1e-5)) matBad++;
      P.M[k].getColorAt(slot, col); const c = (slot * 32 + pi) * 4;
      if (Math.abs(col.r - S.cdat[c]) > 1e-6 || Math.abs(col.g - S.cdat[c + 1]) > 1e-6 || Math.abs(col.b - S.cdat[c + 2]) > 1e-6) colBad++;
    });
    // köşe dönüşümü (vertex shader taklidi) ↔ instanceMatrix × parça geometrisi
    for (let v = 0; v < ap.length; v += 7) {
      const pi = ap[v], k = PARTS[pi]; P.M[k].getMatrixAt(slot, m4); if (!m4.elements.some((x, i) => i !== 15 && x !== 0)) continue;
      const by = pi >> 3; if (Math.floor(mk[by] / 2 ** (pi - by * 8) + 0.001) % 2 !== 1) { posBad++; continue; }
      const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2], o = (slot * 64 + PBONE[pi] * 3) * 4, d = S.bd;
      const a = new THREE.Vector3(x, y, z).applyMatrix4(m4);
      const b = [0, 4, 8].map(r => d[o + r] * x + d[o + r + 1] * y + d[o + r + 2] * z + d[o + r + 3]);
      const err = Math.hypot(a.x - b[0], a.y - b[1], a.z - b[2]); maxErr = Math.max(maxErr, err); if (err > 1e-4) posBad++;
    }
  }
  ok(visBad === 0, `${label}: görünürlük aynı (${parts} parça, ${slots.length} Sim)`);
  ok(matBad === 0, `${label}: kemik matrisleri aynı`);
  ok(colBad === 0, `${label}: renkler aynı`);
  ok(posBad === 0, `${label}: köşe konumları aynı (en büyük sapma ${maxErr.toExponential(1)} m)`);
}
compare('canlı Sim\'ler');

// 3) LOD listeleri: her görünür Sim tam olarak bir listede; vekil = LOD0
{
  const L = S.lists, all = [...L[0], ...L[1], ...L[2]], vis = [...cv.slots.values()].filter(s => S.mask[s]);
  ok(all.length === new Set(all).size && all.length === vis.length, `LOD listeleri: ${L.map(l => l.length).join('/')} (toplam ${all.length} = görünür ${vis.length})`);
  ok(S.proxy.count === L[0].length && S.meshes.every((m, q) => m.count === L[q].length), 'örnek sayıları ve gölge vekili tutarlı');
  ok(L[2].length > 0 || L[1].length > 0, 'uzak Sim\'ler düşük ayrıntıya geçti');
}

// 4) ragdoll çizimi aynı sözleşmeyle
{
  const [id, slot] = [...cv.slots.entries()][3], st = cv.rs.get(id), s = st.sim, W = e.world, J = [];
  cv.draw(slot, s, st, st.rx, W.groundAt(st.rx, st.rz), st.rz, st.pose, 'idle', { hurt: 0, elder: false, shield: false, tool: null, crate: 0, body: false, capture: J });
  const rag = new Ragdoll(J, (x, z) => W.groundAt(x, z), { x: 1, z: 0 }, 3);
  for (let i = 0; i < 90; i++) rag.step(1 / 60);
  cv.drawRagdoll(slot, s, st, rag); tee.flush(Math.max(...cv.slots.values()));
  compare('ragdoll');
}

// 5) gizleme: hide sonrası Sim hiçbir listede yok
{ const slot = [...cv.slots.values()][0]; tee.hide(slot); tee.flush(Math.max(...cv.slots.values())); ok(!S.lists.flat().includes(slot), 'gizlenen Sim çizim listesinden çıktı'); }

// 6) seçim: Sim'in göğsüne gönderilen ışın o Sim'i bulur
{
  const [id] = [...cv.rs.entries()].find(([, st]) => st.rx != null && !st.sim.hidden); const st = cv.rs.get(id);
  const ray = new THREE.Ray(new THREE.Vector3(st.rx, st.ry + 1.2, st.rz + 12), new THREE.Vector3(0, 0, -1));
  const hit = cv.pick(ray); ok(hit && (hit.id === id || Math.abs(hit.t - 12) < 1.5), `seçim ışını Sim'i buluyor (${hit ? hit.t.toFixed(2) + ' m' : 'yok'})`);
}

const inf = S.info(); console.log(`\nİskeletli: ${inf.calls} çizim çağrısı, ${(inf.tris / 1000).toFixed(0)}k üçgen (LOD ${inf.lod.join('/')}) · Parçalı: ${P.info().calls} çağrı, ${(P.info().tris / 1000).toFixed(0)}k üçgen`);
console.log(fail ? `\n${fail} test başarısız` : '\nTüm testler geçti'); process.exit(fail ? 1 : 0);
