// Sim modeli testleri (Node) — Aşama 2: sürekli, deri ağırlıklı beden.
//  • Geometri: sonlu köşeler, geçerli kemik/parça indeksleri, ağırlıklar [0,1], LOD'lar giderek hafifler
//  • GLSL köşe programı JS'de taklit edilir (iki kemik harmanı, 64 bit maske, biçim kanalları, parmak kıvrılması)
//  • Bağlama pozunda deri matrisi birim olmalı: çizilen köşe = yazılan köşe
//  • Eklem sürekliliği: dirsek/diz/bel/omuz dikişinde komşu parçaların köşeleri pozlanınca da çakışır
//  • Biçim kanallarının 32 uç birleşimi ve el pozları sonlu, makul sınırlar içinde
//  • Canlı Sim'ler, ragdoll, LOD listeleri, gizleme ve seçim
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
const { CharacterView, AnimationManager } = await import('../js/render/characters.js');
const { PARTS, BONES, PIDX, HAND_REST } = await import('../js/render/sim/rig.js');
const { NM } = await import('../js/render/sim/bodygen.js');
const { Ragdoll } = await import('../js/render/physics/verlet.js');
let fail = 0; const ok = (c, m) => { console.log((c ? '✔' : '✘') + ' ' + m); if (!c) fail++; };
const ROW = 72, MASK_T = 66, MORPH_T = 68, HAND_T = 70;

const scene = new THREE.Scene();
const cv = new CharacterView(scene, { model: 'skinned' }), S = cv.B;
ok(S.kind === 'skinned', 'iskeletli yol etkin');
const G = S.geos, tri = g => (g.index ? g.index.count : g.attributes.position.count) / 3;

// 1) geometri
for (let q = 0; q < 3; q++) {
  const g = G[q], A = n => g.attributes[n].array, bp = A('aBP'), f = A('aF');
  let bad = 0; for (const n of ['position', 'normal', 'aF', ...Array.from({ length: NM }, (_, k) => 'aM' + k)]) for (const v of A(n)) if (!Number.isFinite(v)) bad++;
  let idx = 0;
  for (let i = 0; i < bp.length; i += 4) {
    const [b0, b1, w, p] = [bp[i], bp[i + 1], bp[i + 2], bp[i + 3]];
    if (!(b0 >= 0 && b0 < BONES.length && b1 >= 0 && b1 < BONES.length && w >= 0 && w <= 1 && p >= 0 && p < PARTS.length) || [b0, b1, p].some(x => x !== Math.floor(x))) idx++;
  }
  let fg = 0; for (let i = 3; i < f.length; i += 4) if (f[i] < 0 || f[i] > 6 || f[i] !== Math.floor(f[i])) fg++;
  ok(bad === 0 && idx === 0 && fg === 0, `LOD${q}: ${g.attributes.position.count} köşe, ${tri(g)} üçgen; sonlu, indeksler ve ağırlıklar geçerli`);
}
ok(tri(G[1]) < tri(G[0]) && tri(G[2]) < tri(G[1]), `LOD üçgenleri azalıyor: ${G.map(tri).join(' / ')}`);
ok(PARTS.length <= 64 && BONES.length * 3 <= MASK_T, `${PARTS.length} parça (64 bit maske), ${BONES.length} kemik → ${BONES.length * 3} texel < maske texeli ${MASK_T}`);
{ const parts = new Set(); const bp = G[0].attributes.aBP.array; for (let i = 3; i < bp.length; i += 4) parts.add(bp[i]); const miss = ['torso', 'hips', 'upperL', 'foreR', 'handL', 'thighR', 'shinL', 'footL', 'bareR', 'head', 'headOrc', 'neck', 'baby', 'babyHead', 'skirt'].filter(k => !parts.has(PIDX[k])); ok(!miss.length, `LOD0 beden parçaları eksiksiz${miss.length ? ' — eksik: ' + miss : ''}`); }
{ const f = G[0].attributes.aF.array, gs = new Set(); for (let i = 3; i < f.length; i += 4) if (f[i]) gs.add(f[i]); ok(gs.size === 6 && !G[2].attributes.aF.array.some((v, i) => i % 4 === 3 && v), `parmak grupları: LOD0'da ${gs.size}/6, LOD2'de parmak yok`); }

// GLSL taklidi: (yuva, köşe) → dünya konumu; parça gizliyse null
const _r = [new Float64Array(4), new Float64Array(4), new Float64Array(4)];
function skinV(g, slot, v) {
  const A = n => g.attributes[n].array, bp = A('aBP'), d = S.bd, o = slot * ROW * 4;
  const b0 = bp[v * 4], b1 = bp[v * 4 + 1], w = bp[v * 4 + 2], part = bp[v * 4 + 3];
  const hi = part >= 32 ? 1 : 0, pp = part - hi * 32, by = pp >> 3, ch = d[o + (MASK_T + hi) * 4 + by];
  if (Math.floor(ch / 2 ** (pp - by * 8) + 0.001) % 2 !== 1) return null;
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) { const a = d[o + (b0 * 3 + r) * 4 + c], b = d[o + (b1 * 3 + r) * 4 + c]; _r[r][c] = w < 0.999 ? a * w + b * (1 - w) : a; }
  const p = [0, 1, 2].map(i => A('position')[v * 3 + i]), mw = [0, 1, 2, 3].map(i => d[o + MORPH_T * 4 + i]).concat(d[o + (MORPH_T + 1) * 4]);
  for (let k = 0; k < NM; k++) for (let i = 0; i < 3; i++) p[i] += A('aM' + k)[v * 3 + i] * mw[k];
  const f = A('aF'), gi = f[v * 4 + 3];
  if (gi > 0) {
    const hc = d.subarray(o + (HAND_T + (gi > 3 ? 1 : 0)) * 4), j = gi > 3 ? gi - 3 : gi, th = hc[j - 1] * (gi > 3 ? -1 : 1), c = Math.cos(th), s = Math.sin(th);
    const dx = p[0] - f[v * 4], dy = p[1] - f[v * 4 + 1]; p[0] = f[v * 4] + c * dx - s * dy; p[1] = f[v * 4 + 1] + s * dx + c * dy;
  }
  return [0, 1, 2].map(r => _r[r][0] * p[0] + _r[r][1] * p[1] + _r[r][2] * p[2] + _r[r][3]);
}
const sim = (o = {}) => ({ id: 9000 + Math.floor(Math.random() * 1000), sex: 'm', age: 30, x: 0, z: 0, heading: 0, hunger: 80, skills: {}, pregnantUntil: 0, pregnant: false, ...o, look: { orc: false, height: 1, girth: 1, hat: 0, skin: 1, shirt: 1, pants: 1, hair: 1, ...(o.look || {}) } });
const zeroPose = () => { const p = {}; for (const k of AnimationManager.keys) p[k] = 0; return p; };
const OPTS = { hurt: 0, elder: false, shield: false, tool: null, crate: 0, body: false, blink: false };

// 2) bağlama pozu: nötr kadın (bindPose ile aynı) çizilince deri matrisleri birim → köşe = geometri
{
  const s = sim({ sex: 'f', look: { hat: 1 } }), slot = cv.assign(s), st = cv.rs.get(s.id);
  Object.assign(st.look, { long: true, hat: true, hood: false, beard: true, bald: false, variant: 0 }); st.heading = 0; st.mv = [0, 0, 0, 0, 0];
  cv.draw(slot, s, st, 0, 0, 0, zeroPose(), 'idle', { ...OPTS, shield: true, bind: true });
  S.morph(slot, [0, 0, 0, 0, 0]); S.hands(slot, [0, 0, 0, 0, 0, 0]); S.flush(slot); // draw() kendi el pozunu yazar; geometri açık elle yazıldı
  const g = G[0], pos = g.attributes.position.array, bp = g.attributes.aBP.array, prop = new Set(['handle', 'toolHead', 'crate', 'body', 'baby'].map(k => BONES.indexOf(k)));
  let n = 0, maxE = 0, worst = '';
  for (let v = 0; v < pos.length / 3; v++) {
    if (prop.has(bp[v * 4]) || prop.has(bp[v * 4 + 1])) continue;
    const r = skinV(g, slot, v); if (!r) continue; n++;
    const err = Math.hypot(r[0] - pos[v * 3], r[1] - pos[v * 3 + 1], r[2] - pos[v * 3 + 2]); if (err > maxE) { maxE = err; worst = PARTS[bp[v * 4 + 3]]; }
  }
  ok(n > 1000 && maxE < 1e-4, `bağlama pozunda köşe = geometri (${n} köşe, en büyük sapma ${maxE.toExponential(1)} m${maxE >= 1e-4 ? ', ' + worst : ''})`);
  cv.release(s.id);
}

// 3) eklem sürekliliği ve uç biçimler: zorlayıcı pozlarda dikiş köşeleri çakışmalı, beden dağılmamalı
{
  const g = G[0], pos = g.attributes.position.array, bp = g.attributes.aBP.array, nV = pos.length / 3;
  const pairs = [['upperL', 'foreL'], ['upperR', 'foreR'], ['thighL', 'shinL'], ['thighR', 'shinR'], ['hips', 'torso']].map(([a, b]) => [PIDX[a], PIDX[b]]);
  const key = v => [0, 1, 2].map(i => Math.round(pos[v * 3 + i] * 1e5)).join(',');
  const byKey = new Map(); for (let v = 0; v < nV; v++) { const k = key(v); (byKey.get(k) || byKey.set(k, []).get(k)).push(v); }
  const seams = []; for (const vs of byKey.values()) if (vs.length > 1) for (const [a, b] of pairs) { const va = vs.find(v => bp[v * 4 + 3] === a), vb = vs.find(v => bp[v * 4 + 3] === b); if (va != null && vb != null) seams.push([va, vb]); }
  const poses = {
    'dirsek/diz bükük': { eL: 2.2, eR: 2.4, kL: 2.2, kR: 2.0, lL: -1.2, lR: -1.0, aL: -1.0, aR: 0.8 },
    'burgu': { yaw: 0.9, tor: 0.9, aL: 1.2, aR: -2.2, eL: 2.4, eR: 2.6, aLz: 1.2, aRz: -1.4, headYaw: 1.1 },
    'kollar yukarı': { aL: -3, aR: -3, eL: 0.2, eR: 0.2 },
  };
  let worstSeam = 0, worstSpread = 0, badFinite = 0, combos = 0;
  const s = sim(), slot = cv.assign(s), st = cv.rs.get(s.id); st.heading = 0;
  for (const [name, pp] of Object.entries(poses)) {
    cv.draw(slot, s, st, 0, 0, 0, { ...zeroPose(), ...pp }, 'idle', OPTS);
    for (let c = 0; c < 32; c++) {
      const w = [0, 1, 2, 3, 4].map(i => (c >> i) & 1 ? 1 : 0); w[3] = w[3] ? (c & 1 ? 1 : -1) : 0; // yaş kanalı: yaşlı (+) / çocuk (−)
      S.morph(slot, w); S.hands(slot, c & 1 ? [1.1, 1.9, 1.95, 0.9, 0.08, 1.6] : HAND_REST); S.flush(slot); combos++;
      for (const [a, b] of seams) { const pa = skinV(g, slot, a), pb = skinV(g, slot, b); if (pa && pb) worstSeam = Math.max(worstSeam, Math.hypot(pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2])); }
      for (let v = 0; v < nV; v += 3) {
        const r = skinV(g, slot, v); if (!r) continue;
        if (!r.every(Number.isFinite)) { badFinite++; continue; }
        if (BONES[bp[v * 4]] === 'handle' || BONES[bp[v * 4]] === 'toolHead') continue;
        worstSpread = Math.max(worstSpread, Math.hypot(r[0], r[2]), r[1] - 2.3, -r[1] - 0.1);
      }
    }
  }
  cv.release(s.id);
  ok(seams.length >= 40, `dikiş köşeleri bulundu: ${seams.length} (dirsek, diz, bel)`);
  ok(worstSeam < 1e-4, `eklem dikişleri pozlanınca da kapalı (${Object.keys(poses).length} poz × 32 biçim, en büyük açıklık ${worstSeam.toExponential(1)} m)`);
  ok(badFinite === 0 && worstSpread < 1.25, `uç biçim/poz birleşimlerinde beden toplu kalıyor (${combos} birleşim, en uzak köşe ${worstSpread.toFixed(2)} m)`);
}

// 4) parmaklar: yumruk parmak uçlarını avuca yaklaştırır
{
  const g = G[0], f = g.attributes.aF.array, pos = g.attributes.position.array, nV = pos.length / 3;
  const s = sim(), slot = cv.assign(s), st = cv.rs.get(s.id); st.heading = 0;
  cv.draw(slot, s, st, 0, 0, 0, zeroPose(), 'idle', OPTS); S.morph(slot, [0, 0, 0, 0, 0]);
  const tips = []; for (let v = 0; v < nV; v++) if (f[v * 4 + 3] === 3 || f[v * 4 + 3] === 6) tips.push(v);
  const spread = () => { S.flush(slot); let y = 0; for (const v of tips) y += skinV(g, slot, v)[1]; return y / tips.length; };
  S.hands(slot, [0, 0, 0, 0, 0, 0]); const open = spread(); S.hands(slot, [1.1, 1.9, 1.95, 1.1, 1.9, 1.95]); const fist = spread();
  ok(tips.length > 0 && fist - open > 0.02, `yumruk: parmak grubu ${((fist - open) * 100).toFixed(1)} cm yukarı kıvrıldı`);
  cv.release(s.id);
}

// 5) canlı Sim'ler: motor + görünüm; çizilen her köşe sonlu ve Sim'in yakınında
const e = new SimulationEngine({ seed: 7, pop: { initial: 160 } }); for (let i = 0; i < 240; i++) e.tick();
const cam = { x: e.world.tc.x, z: e.world.tc.z };
for (let i = 0; i < 40; i++) { if (i % 10 === 0) e.tick(); cv.update(e, 1, 1 / 30, true, { phys: 2, cam, eye: { x: cam.x, y: 30, z: cam.z + 40 }, nearR: 60, recent: [] }); }
function liveCheck(label, slots) {
  let n = 0, bad = 0, far = 0;
  for (const slot of slots) {
    const id = cv.slotSim[slot], st = cv.rs.get(id) || [...cv.dying.values()].find(D => D.slot === slot)?.st; const q = S.lodOf[slot], g = G[q], nV = g.attributes.position.count;
    const cx = st && st.rx != null ? st.rx : null, cz = st ? st.rz : null;
    for (let v = 0; v < nV; v += 5) { const r = skinV(g, slot, v); if (!r) continue; n++; if (!r.every(Number.isFinite)) { bad++; continue; } if (cx != null && Math.hypot(r[0] - cx, r[2] - cz) > 2.6) far++; }
  }
  ok(n > 0 && bad === 0 && far === 0, `${label}: ${slots.length} Sim, ${n} köşe sonlu ve Sim'e yakın${far ? ` (uzak: ${far})` : ''}`);
}
liveCheck('canlı Sim\'ler', [...cv.slots.values()].filter(s => S.mask[s] || S.mask2[s]));
{ const mv = [...cv.rs.values()].map(st => st.mv).filter(Boolean); ok(mv.length > 0 && mv.every(w => w.length === 5 && w.every(Number.isFinite)), `biçim ağırlıkları hesaplandı (${mv.length} Sim)`); }

// 6) LOD listeleri: her görünür Sim tam olarak bir listede; vekil = LOD0
{
  const L = S.lists, all = [...L[0], ...L[1], ...L[2]], vis = [...cv.slots.values()].filter(s => S.mask[s] || S.mask2[s]);
  ok(all.length === new Set(all).size && vis.every(s => all.includes(s)), `LOD listeleri: ${L.map(l => l.length).join('/')} (toplam ${all.length}, görünür canlı ${vis.length})`);
  ok(S.proxy.count === L[0].length && S.meshes.every((m, q) => m.count === L[q].length), 'örnek sayıları ve gölge vekili tutarlı');
  ok(L[2].length > 0 || L[1].length > 0, 'uzak Sim\'ler düşük ayrıntıya geçti');
}

// 7) ragdoll çizimi aynı sözleşmeyle
{
  const [id, slot] = [...cv.slots.entries()][3], st = cv.rs.get(id), s = st.sim, W = e.world, J = [];
  cv.draw(slot, s, st, st.rx, W.groundAt(st.rx, st.rz), st.rz, st.pose, 'idle', { ...OPTS, capture: J });
  const rag = new Ragdoll(J, (x, z) => W.groundAt(x, z), { x: 1, z: 0 }, 3);
  for (let i = 0; i < 90; i++) rag.step(1 / 60);
  cv.drawRagdoll(slot, s, st, rag); S.flush(Math.max(...cv.slots.values()));
  liveCheck('ragdoll', [slot]);
}

// 8) gizleme: hide sonrası Sim hiçbir listede yok
{ const slot = [...cv.slots.values()][0]; S.hide(slot); S.flush(Math.max(...cv.slots.values())); ok(!S.lists.flat().includes(slot), 'gizlenen Sim çizim listesinden çıktı'); }

// 9) seçim: Sim'in göğsüne gönderilen ışın o Sim'i bulur
{
  const [id] = [...cv.rs.entries()].find(([, st]) => st.rx != null && !st.sim.hidden); const st = cv.rs.get(id);
  const ray = new THREE.Ray(new THREE.Vector3(st.rx, st.ry + 1.2, st.rz + 12), new THREE.Vector3(0, 0, -1));
  const hit = cv.pick(ray); ok(hit && (hit.id === id || hit.t < 12.6), `seçim ışını Sim'i (ya da önündekini) buluyor (${hit ? hit.t.toFixed(2) + ' m' : 'yok'})`);
}

const inf = S.info(); console.log(`\nİskeletli: ${inf.calls} çizim çağrısı, ${(inf.tris / 1000).toFixed(0)}k üçgen (LOD ${inf.lod.join('/')}; Sim başına ${inf.trisPer.join('/')})`);
console.log(fail ? `\n${fail} test başarısız` : '\nTüm testler geçti'); process.exit(fail ? 1 : 0);
