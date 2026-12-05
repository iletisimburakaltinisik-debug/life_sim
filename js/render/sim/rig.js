// =====================================================================
// SİM MODELİ ALTYAPISI — iki çizim yolu, aynı arayüz:
//  • SkinnedBackend: bütün beden tek ağ; kemik matrisleri her kare bir float
//    dokuya yazılır, vertex shader instance'ın satırından okur (WebGL2).
//    3 ayrıntı düzeyi (LOD) + LOD0 için LOD1 geometrisinden gölge vekili.
//  • PartsBackend: 31 ayrı InstancedMesh (eski yol; WebGPU ve yedek).
// Arayüz: set(slot, parça, matris) · color(slot, parça, renk) · hide(slot)
//         lod(slot, düzey) · flush() · info()
// ZERO_M verilen parça gizlenir (iskeletli yolda görünürlük maskesi kapanır).
// =====================================================================
import * as THREE from 'three';
import { MAX_SIMS } from '../../core/constants.js';
import { mergeParts, trs, ZERO_M } from '../materials.js';
import { MeshBuilder, buildBody, NM } from './bodygen.js';

export const PARTS = ['hips', 'torso', 'belt', 'neck', 'head', 'eyes', 'hairCap', 'hairLong', 'beard', 'hat', 'hood', 'skirt', 'belly', 'handle', 'toolHead', 'crate', 'body', 'tusk', 'shield',
  'upperL', 'upperR', 'foreL', 'foreR', 'handL', 'handR', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR',
  'headOrc', 'bareL', 'bareR', 'tuskBig', 'tuskBroken', 'baby', 'babyHead']; // Aşama 2: ork başı, çıplak ayak, diş çeşitleri, kundaklı bebek
export const BONES = ['hips', 'tor', 'skirt', 'head', 'eyes', 'hairLong', 'hat', 'upperL', 'foreL', 'upperR', 'foreR', 'handle', 'toolHead', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR', 'crate', 'body', 'baby'];
// aynı matrisi paylaşan parçalar aynı kemiğe bağlanır
const BONE_OF = { torso: 'tor', belt: 'tor', neck: 'tor', belly: 'tor', hairCap: 'head', beard: 'head', hood: 'head', tusk: 'head', handL: 'foreL', shield: 'foreL', handR: 'foreR', headOrc: 'head', tuskBig: 'head', tuskBroken: 'head', bareL: 'footL', bareR: 'footR', babyHead: 'baby' };
const ALIAS = { headOrc: 'head', bareL: 'footL', bareR: 'footR', tuskBig: 'tusk', tuskBroken: 'tusk' }; // parçalı yolda karşılığı
export const PIDX = Object.fromEntries(PARTS.map((k, i) => [k, i]));
export const PBONE = PARTS.map(k => BONES.indexOf(BONE_OF[k] || k));
const RM = { toolHead: [0.4, 0.55], eyes: [0.3, 0] }; // pürüzlülük, metaliklik (diğerleri 0.8, 0)
const ROW = 72, MASK_T = 66, MORPH_T = 68, HAND_T = 70; // satır başına texel: 22 kemik × 3 (afin satırlar), 2 maske, 2 biçim, 2 el

// Parça geometrileri. q = 0 (tam ayrıntı; eski modelle birebir), 1 (orta), 2 (uzak; küçük parçalar yok)
export function buildGeoms(q = 0) {
  const sg = (n, min) => q === 0 ? n : Math.max(min, Math.round(n * (q === 1 ? 0.6 : 0.42)));
  const cyl = (rt, rb, h, seg = 8) => new THREE.CylinderGeometry(rt, rb, h, sg(seg, q === 2 ? 4 : 5));
  const limb = (rt, rb, h, seg = 7) => new THREE.CylinderGeometry(rt, rb, h, sg(seg, q === 2 ? 4 : 5), 1, q === 2); // uzakta uç kapakları yok
  const sph = (r, w, h, ...rest) => new THREE.SphereGeometry(r, sg(w, 4), sg(h, q === 2 ? 2 : 3), ...rest);
  const cone = (r, h, seg) => new THREE.ConeGeometry(r, h, sg(seg, 4));
  const near = q === 0, mid = q < 2;
  const G = {
    hips: mergeParts([[cyl(0.2, 0.215, 0.24), trs(0, 0.0, 0)]]),
    torso: mergeParts([[cyl(0.235, 0.2, 0.5), trs(0, 0.33, 0)], [cyl(0.265, 0.235, 0.14), trs(0, 0.63, 0)], [sph(0.12, 8, 5), trs(0, 0.66, 0.0, 0, 0, 0, 2.2, 0.6, 1.0)]]),
    neck: mergeParts([[limb(0.068, 0.075, 0.12, 6), trs(0, 0.74, 0)]]),
    head: mergeParts(mid ? [[sph(0.155, 12, 9), trs(0, 0.15, 0, 0, 0, 0, 0.92, 1.06, 0.98)], [cone(0.028, 0.07, 5), trs(0, 0.13, 0.155, Math.PI / 2, 0, 0)],
      [sph(0.035, 6, 4), trs(0.145, 0.14, 0, 0, 0, 0, 0.5, 1, 0.8)], [sph(0.035, 6, 4), trs(-0.145, 0.14, 0, 0, 0, 0, 0.5, 1, 0.8)],
      [sph(0.08, 8, 5), trs(0, 0.05, 0.06, 0, 0, 0, 1.1, 0.8, 1.0)]] : [[sph(0.155, 12, 9), trs(0, 0.15, 0, 0, 0, 0, 0.92, 1.06, 0.98)], [sph(0.08, 8, 5), trs(0, 0.05, 0.06, 0, 0, 0, 1.1, 0.8, 1.0)]]),
    hairCap: (() => { const g = sph(0.168, 12, 7, 0, Math.PI * 2, 0, Math.PI * 0.58); g.translate(0, 0.17, -0.012); return g; })(),
    hairLong: mergeParts([[new THREE.BoxGeometry(0.28, 0.34, 0.08), trs(0, 0.04, -0.13, 0.12, 0, 0)], [sph(0.16, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.62), trs(0, 0.17, -0.02, 0, 0, 0, 1.06, 1, 1.08)]]),
    beard: mergeParts([[sph(0.11, 8, 6, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55), trs(0, 0.13, 0.03, 0, 0, 0, 1.05, 1.15, 1.1)], ...(mid ? [[new THREE.BoxGeometry(0.11, 0.025, 0.03), trs(0, 0.105, 0.15)]] : [])]),
    hat: mergeParts([[cyl(0.3, 0.3, 0.025, 12), trs(0, 0.255, 0)], [cone(0.17, 0.24, 9), trs(0, 0.37, 0)]]),
    hood: mergeParts([[sph(0.19, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.68), trs(0, 0.16, -0.025, -0.2, 0, 0, 1, 1.05, 1.08)], [cyl(0.2, 0.25, 0.12, 10), trs(0, -0.02, -0.02)]]),
    upper: mergeParts([[limb(0.075, 0.064, 0.32, 7), trs(0, -0.16, 0)], ...(mid ? [[sph(0.08, 7, 5), trs(0, 0, 0)]] : [])]),
    fore: mergeParts([[limb(0.062, 0.05, 0.3, 7), trs(0, -0.15, 0)]]),
    thigh: mergeParts([[limb(0.098, 0.08, 0.42, 7), trs(0, -0.21, 0)]]),
    shin: mergeParts([[limb(0.078, 0.062, 0.42, 7), trs(0, -0.21, 0)], ...(mid ? [[cyl(0.085, 0.08, 0.16, 7), trs(0, -0.34, 0)]] : [])]),
    foot: mergeParts([[new THREE.BoxGeometry(0.13, 0.085, 0.25), trs(0, -0.02, 0.055)]]),
    skirt: (() => { const g = cyl(0.22, 0.4, 0.6, 10); g.translate(0, -0.27, 0); return g; })(),
    belly: (() => { const g = new THREE.IcosahedronGeometry(0.2, near ? 1 : 0); g.translate(0, 0.25, 0.17); return g; })(),
    handle: (() => { const g = cyl(0.024, 0.024, 1, 5); g.translate(0, 0.5, 0); return g; })(),
    toolHead: new THREE.BoxGeometry(1, 1, 1),
    crate: new THREE.BoxGeometry(0.46, 0.38, 0.38),
    body: mergeParts([[new THREE.BoxGeometry(0.42, 0.32, 1.25), trs(0, 0, 0)], [new THREE.IcosahedronGeometry(0.17, 0), trs(0, 0.05, 0.7)]]),
    shield: (() => { const g = mergeParts([[cyl(0.3, 0.3, 0.05, 12), trs(0, 0, 0, 0, 0, Math.PI / 2)], ...(mid ? [[sph(0.07, 6, 4), trs(0.04, 0, 0)]] : [])]); g.translate(-0.09, -0.18, 0.04); return g; })(),
  };
  if (mid) {
    G.belt = mergeParts([[cyl(0.218, 0.218, 0.06, 10), trs(0, 0.1, 0)], [new THREE.BoxGeometry(0.07, 0.06, 0.02), trs(0, 0.1, 0.22)]]);
    G.hand = mergeParts([[sph(0.058, 7, 5), trs(0, -0.33, 0.01, 0, 0, 0, 0.9, 1.1, 0.8)]]);
    G.tusk = mergeParts([[cone(0.024, 0.1, 4), trs(0.065, 0.07, 0.12, -0.5, 0, 0.25)], [cone(0.024, 0.1, 4), trs(-0.065, 0.07, 0.12, -0.5, 0, -0.25)]]);
    G.tuskBig = mergeParts([[cone(0.032, 0.15, 5), trs(0.07, 0.085, 0.13, -0.45, 0, 0.3)], [cone(0.032, 0.15, 5), trs(-0.07, 0.085, 0.13, -0.45, 0, -0.3)]]);
    G.tuskBroken = mergeParts([[cone(0.026, 0.11, 4), trs(0.066, 0.07, 0.12, -0.5, 0, 0.25)], [cyl(0.02, 0.026, 0.035, 4), trs(-0.066, 0.06, 0.125, -0.5, 0, -0.25)]]);
  }
  if (near) G.eyes = mergeParts([[sph(0.022, 6, 4), trs(0.055, 0.175, 0.135)], [sph(0.022, 6, 4), trs(-0.055, 0.175, 0.135)],
    [new THREE.BoxGeometry(0.06, 0.014, 0.02), trs(0.056, 0.212, 0.138, 0, 0, -0.12)], [new THREE.BoxGeometry(0.06, 0.014, 0.02), trs(-0.056, 0.212, 0.138, 0, 0, 0.12)], [new THREE.BoxGeometry(0.05, 0.01, 0.01), trs(0, 0.08, 0.148)]]);
  // sol/sağ uzuvlar aynı geometriyi kullanır
  for (const k of ['upper', 'fore', 'hand', 'thigh', 'shin', 'foot']) if (G[k]) { G[k + 'L'] = G[k]; G[k + 'R'] = G[k]; }
  return G;
}
const triCount = g => (g.index ? g.index.count : g.attributes.position.count) / 3;

// ---------------------------------------------------------------- eski yol
export class PartsBackend {
  constructor(scene, G = buildGeoms(0)) {
    this.kind = 'parts'; this.M = {}; this.tris = {};
    const mat = () => new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, flatShading: true });
    for (const k of PARTS) {
      if (!G[k] || ALIAS[k] || k === 'baby' || k === 'babyHead') continue; // eski modelde olmayan parçalar
      const m = new THREE.InstancedMesh(G[k], mat(), MAX_SIMS); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.castShadow = true; m.receiveShadow = false; m.frustumCulled = false;
      for (let i = 0; i < MAX_SIMS; i++) { m.setMatrixAt(i, ZERO_M); m.setColorAt(i, new THREE.Color(0xffffff)); }
      if (RM[k]) { m.material.roughness = RM[k][0]; m.material.metalness = RM[k][1]; }
      scene.add(m); this.M[k] = m; this.tris[k] = triCount(G[k]);
    }
    this.colDirty = true; this.count = 0;
  }
  set(slot, k, m) { const M = this.M[k] || this.M[ALIAS[k]]; if (M) M.setMatrixAt(slot, m); }
  color(slot, k, c) { const M = this.M[k]; if (M) { M.setColorAt(slot, c); this.colDirty = true; } }
  hide(slot) { for (const k in this.M) this.M[k].setMatrixAt(slot, ZERO_M); }
  lod() { }
  flush(maxSlot) {
    this.count = maxSlot + 1;
    for (const k in this.M) { const m = this.M[k]; m.count = this.count; m.instanceMatrix.needsUpdate = true; if (this.colDirty) m.instanceColor.needsUpdate = true; }
    this.colDirty = false;
  }
  info() { let t = 0; for (const k in this.M) t += this.tris[k] * this.count; return { model: 'parçalı', calls: Object.keys(this.M).length * 2, tris: t, lod: null }; }
}

// ---------------------------------------------------------------- iskeletli yol
// köşe: aB (2 kemik) + aW (ilk kemiğin ağırlığı) ile harmanlanır; önce biçim kanalları (aM0..4), sonra parmak kıvrılması (aF)
const HEAD = `
uniform highp sampler2D uBones;
uniform vec3 uPB[${PARTS.length}];
attribute float aSlot; attribute vec4 aBP; attribute vec4 aF;
attribute vec3 aM0; attribute vec3 aM1; attribute vec3 aM2; attribute vec3 aM3; attribute vec3 aM4;
vec4 sR0, sR1, sR2; float sVis; int sPart; int sSlot; vec3 sP, sN;
void simRows(int b, out vec4 a0, out vec4 a1, out vec4 a2) { int t = b * 3; a0 = texelFetch(uBones, ivec2(t, sSlot), 0); a1 = texelFetch(uBones, ivec2(t + 1, sSlot), 0); a2 = texelFetch(uBones, ivec2(t + 2, sSlot), 0); }
void simPrep(vec3 p, vec3 n) {
  sSlot = int(aSlot + 0.5); sPart = int(aBP.w + 0.5);
  vec4 a0, a1, a2; simRows(int(aBP.x + 0.5), a0, a1, a2);
  if (aBP.z < 0.999) { vec4 b0, b1, b2; simRows(int(aBP.y + 0.5), b0, b1, b2); float w = aBP.z; sR0 = a0 * w + b0 * (1.0 - w); sR1 = a1 * w + b1 * (1.0 - w); sR2 = a2 * w + b2 * (1.0 - w); }
  else { sR0 = a0; sR1 = a1; sR2 = a2; }
  int hi = sPart >= 32 ? 1 : 0, pp = sPart - hi * 32, by = pp / 8;
  vec4 mk = texelFetch(uBones, ivec2(${MASK_T} + hi, sSlot), 0);
  float ch = by == 0 ? mk.x : by == 1 ? mk.y : by == 2 ? mk.z : mk.w;
  sVis = mod(floor(ch / exp2(float(pp - by * 8)) + 0.001), 2.0);
  vec4 mw = texelFetch(uBones, ivec2(${MORPH_T}, sSlot), 0); float m4 = texelFetch(uBones, ivec2(${MORPH_T} + 1, sSlot), 0).x;
  sP = p + aM0 * mw.x + aM1 * mw.y + aM2 * mw.z + aM3 * mw.w + aM4 * m4; sN = n;
  int g = int(aF.w + 0.5);
  if (g > 0) { // parmak kıvrılması: boğum ekseni (Z) etrafında, avuca doğru
    vec4 hc = texelFetch(uBones, ivec2(${HAND_T} + (g > 3 ? 1 : 0), sSlot), 0); int gi = g > 3 ? g - 3 : g;
    float th = (gi == 1 ? hc.x : gi == 2 ? hc.y : hc.z) * (g > 3 ? -1.0 : 1.0), c = cos(th), s = sin(th);
    vec3 d = sP - aF.xyz; sP = aF.xyz + vec3(c * d.x - s * d.y, s * d.x + c * d.y, d.z); sN = vec3(c * sN.x - s * sN.y, s * sN.x + c * sN.y, sN.z);
  }
}
vec3 simPos() { vec4 h = vec4(sP, 1.0); return sVis > 0.5 ? vec3(dot(sR0, h), dot(sR1, h), dot(sR2, h)) : vec3(0.0); }
vec3 simNrm() { mat3 bm = transpose(mat3(sR0.xyz, sR1.xyz, sR2.xyz)); vec3 l = max(vec3(dot(bm[0], bm[0]), dot(bm[1], bm[1]), dot(bm[2], bm[2])), vec3(1e-8)); return bm * (sN / l); }
`;

export class SkinnedBackend {
  // binds: kemik başına bağlama matrisi (geometrinin yazıldığı dinlenme pozu); yoksa birim matris
  constructor(scene, binds = []) {
    this.kind = 'skinned';
    this.bind = BONES.map((_, i) => binds[i] ? binds[i].clone() : new THREE.Matrix4());
    this.inv = this.bind.map(m => m.clone().invert());
    this.bd = new Float32Array(ROW * MAX_SIMS * 4);
    this.boneTex = new THREE.DataTexture(this.bd, ROW, MAX_SIMS, THREE.RGBAFormat, THREE.FloatType);
    this.cdat = new Float32Array(64 * MAX_SIMS * 4).fill(1);
    this.colTex = new THREE.DataTexture(this.cdat, 64, MAX_SIMS, THREE.RGBAFormat, THREE.FloatType);
    for (const t of [this.boneTex, this.colTex]) { t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; }
    this.mask = new Uint32Array(MAX_SIMS); this.mask2 = new Uint32Array(MAX_SIMS); this.lodOf = new Uint8Array(MAX_SIMS); this._m = new THREE.Matrix4();
    for (let s = 0; s < MAX_SIMS; s++) this.hands(s, HAND_REST);
    const U = { uBones: { value: this.boneTex }, uCols: { value: this.colTex }, uPB: { value: PARTS.map((k, i) => new THREE.Vector3(PBONE[i], ...(RM[k] || [0.8, 0]))) } };
    const vtx = (sh, body) => { Object.assign(sh.uniforms, U); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + HEAD + body.head).replace('#include <beginnormal_vertex>', body.normal || '#include <beginnormal_vertex>').replace('#include <begin_vertex>', body.pos); };
    // görünür malzeme: yumuşak gölgeli ten ve kumaş; renk dokusundan parça rengi, parça başına pürüzlülük/metaliklik
    const std = this.mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 });
    std.onBeforeCompile = (sh) => {
      vtx(sh, { head: 'uniform highp sampler2D uCols;\nvarying vec3 vSimCol;\nvarying vec2 vRM;\n', normal: 'simPrep(position, normal);\nvec3 objectNormal = simNrm();\nvSimCol = texelFetch(uCols, ivec2(sPart, sSlot), 0).rgb;\nvRM = uPB[sPart].yz;', pos: 'vec3 transformed = simPos();' });
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSimCol;\nvarying vec2 vRM;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vSimCol;')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vRM.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vRM.y;');
    };
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), dist = new THREE.MeshDistanceMaterial();
    depth.onBeforeCompile = (sh) => vtx(sh, { head: '', pos: 'simPrep(position, vec3(0.0, 1.0, 0.0));\nvec3 transformed = simPos();' });
    dist.onBeforeCompile = (sh) => vtx(sh, { head: '', pos: 'simPrep(position, vec3(0.0, 1.0, 0.0));\nvec3 transformed = simPos();' });
    const proxyMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    proxyMat.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', 'vec4 mvPosition = vec4(0.0, 0.0, 0.0, 1.0);\ngl_Position = vec4(2.0, 2.0, 2.0, 1.0);'); };
    const geos = this.geos = [0, 1, 2].map(q => buildSkinned(q, this.bind));
    this.trisPer = geos.map(triCount);
    const ATTR = ['position', 'normal', 'aBP', 'aF', ...Array.from({ length: NM }, (_, k) => 'aM' + k)];
    const mk = (base, material, cast) => {
      const g = new THREE.BufferGeometry(); for (const a of ATTR) g.setAttribute(a, base.attributes[a]);
      const slots = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SIMS), 1); slots.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aSlot', slots);
      const m = new THREE.InstancedMesh(g, material, MAX_SIMS); m.count = 0; m.visible = false; m.frustumCulled = false; m.castShadow = cast; m.receiveShadow = false;
      m.customDepthMaterial = depth; m.customDistanceMaterial = dist; scene.add(m); return m;
    };
    this.meshes = [mk(geos[0], std, false), mk(geos[1], std, true), mk(geos[2], std, true)];
    this.proxy = mk(geos[1], proxyMat, true);
    this.lists = [[], [], []]; this.colDirty = true; this.counts = [0, 0, 0];
  }
  set(slot, k, m) {
    const pi = PIDX[k];
    if (pi >= 32) { if (m === ZERO_M) { this.mask2[slot] &= ~(1 << (pi - 32)); return; } this.mask2[slot] |= 1 << (pi - 32); }
    else { if (m === ZERO_M) { this.mask[slot] &= ~(1 << pi); return; } this.mask[slot] |= 1 << pi; }
    const b = PBONE[pi], e = this._m.multiplyMatrices(m, this.inv[b]).elements, d = this.bd, o = (slot * ROW + b * 3) * 4; // deri matrisi = güncel × bağlama⁻¹
    d[o] = e[0]; d[o + 1] = e[4]; d[o + 2] = e[8]; d[o + 3] = e[12];
    d[o + 4] = e[1]; d[o + 5] = e[5]; d[o + 6] = e[9]; d[o + 7] = e[13];
    d[o + 8] = e[2]; d[o + 9] = e[6]; d[o + 10] = e[10]; d[o + 11] = e[14];
  }
  // biçim ağırlıkları: [kas, kilo, kadın, yaş, gebelik]
  morph(slot, w) { const d = this.bd, o = (slot * ROW + MORPH_T) * 4; d[o] = w[0]; d[o + 1] = w[1]; d[o + 2] = w[2]; d[o + 3] = w[3]; d[o + 4] = w[4]; }
  // parmak kıvrılması (radyan): [sol başparmak, sol işaret, sol parmaklar, sağ başparmak, sağ işaret, sağ parmaklar]
  hands(slot, h) { const d = this.bd, o = (slot * ROW + HAND_T) * 4; d[o] = h[0]; d[o + 1] = h[1]; d[o + 2] = h[2]; d[o + 4] = h[3]; d[o + 5] = h[4]; d[o + 6] = h[5]; }
  color(slot, k, c) { const o = (slot * 64 + PIDX[k]) * 4; this.cdat[o] = c.r; this.cdat[o + 1] = c.g; this.cdat[o + 2] = c.b; this.colDirty = true; }
  hide(slot) { this.mask[slot] = 0; this.mask2[slot] = 0; }
  lod(slot, l) { this.lodOf[slot] = l; }
  flush(maxSlot) {
    const L = this.lists; L[0].length = L[1].length = L[2].length = 0;
    for (let s = 0; s <= maxSlot; s++) {
      const o = (s * ROW + MASK_T) * 4, d = this.bd;
      for (const [m, off] of [[this.mask[s], 0], [this.mask2[s], 4]]) { d[o + off] = m & 255; d[o + off + 1] = (m >>> 8) & 255; d[o + off + 2] = (m >>> 16) & 255; d[o + off + 3] = (m >>> 24) & 255; }
      if (this.mask[s] || this.mask2[s]) L[this.lodOf[s]].push(s);
    }
    const fill = (mesh, list) => { const a = mesh.geometry.attributes.aSlot; for (let i = 0; i < list.length; i++) a.array[i] = list[i]; a.needsUpdate = true; mesh.count = list.length; mesh.visible = list.length > 0; };
    for (let q = 0; q < 3; q++) { fill(this.meshes[q], L[q]); this.counts[q] = L[q].length; }
    fill(this.proxy, L[0]);
    this.boneTex.needsUpdate = true; if (this.colDirty) { this.colTex.needsUpdate = true; this.colDirty = false; }
  }
  info() {
    const c = this.counts, vis = c.filter(n => n > 0).length;
    // çizim çağrısı: ana geçişte görünür LOD'lar + vekil; gölgede LOD1, LOD2 ve vekil
    return { model: 'iskeletli', calls: vis * 2 + (c[0] > 0 ? 1 : 0), tris: c[0] * this.trisPer[0] + c[1] * this.trisPer[1] + c[2] * this.trisPer[2], lod: [...c], trisPer: this.trisPer };
  }
}
export const HAND_REST = [0.3, 0.35, 0.5, 0.3, 0.35, 0.5];

// Aşama 2 bedeni: prosedürel tüpler + eski sert parçalar (saç, şapka, alet…) tek geometride
export function buildSkinned(q, bindM) {
  const mb = new MeshBuilder(), old = buildGeoms(q);
  const boneIdx = k => BONES.includes(k) ? BONES.indexOf(k) : PBONE[PIDX[k]];
  buildBody(mb, q, k => bindM[boneIdx(k)], boneIdx, k => PIDX[k], old);
  return mb.geometry();
}
