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
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MAX_SIMS } from '../../core/constants.js';
import { mergeParts, trs, ZERO_M } from '../materials.js';

export const PARTS = ['hips', 'torso', 'belt', 'neck', 'head', 'eyes', 'hairCap', 'hairLong', 'beard', 'hat', 'hood', 'skirt', 'belly', 'handle', 'toolHead', 'crate', 'body', 'tusk', 'shield',
  'upperL', 'upperR', 'foreL', 'foreR', 'handL', 'handR', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR'];
export const BONES = ['hips', 'tor', 'skirt', 'head', 'eyes', 'hairLong', 'hat', 'upperL', 'foreL', 'upperR', 'foreR', 'handle', 'toolHead', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR', 'crate', 'body'];
// aynı matrisi paylaşan parçalar aynı kemiğe bağlanır
const BONE_OF = { torso: 'tor', belt: 'tor', neck: 'tor', belly: 'tor', hairCap: 'head', beard: 'head', hood: 'head', tusk: 'head', handL: 'foreL', shield: 'foreL', handR: 'foreR' };
export const PIDX = Object.fromEntries(PARTS.map((k, i) => [k, i]));
export const PBONE = PARTS.map(k => BONES.indexOf(BONE_OF[k] || k));
const RM = { toolHead: [0.4, 0.55], eyes: [0.3, 0] }; // pürüzlülük, metaliklik (diğerleri 0.8, 0)
const ROW = 64, MASK_T = 63; // satır başına texel: 21 kemik × 3 (afin satırlar) + görünürlük maskesi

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
  }
  if (near) G.eyes = mergeParts([[sph(0.022, 6, 4), trs(0.055, 0.175, 0.135)], [sph(0.022, 6, 4), trs(-0.055, 0.175, 0.135)],
    [new THREE.BoxGeometry(0.06, 0.014, 0.02), trs(0.056, 0.212, 0.138, 0, 0, -0.12)], [new THREE.BoxGeometry(0.06, 0.014, 0.02), trs(-0.056, 0.212, 0.138, 0, 0, 0.12)], [new THREE.BoxGeometry(0.05, 0.01, 0.01), trs(0, 0.08, 0.148)]]);
  // sol/sağ uzuvlar aynı geometriyi kullanır
  for (const k of ['upper', 'fore', 'hand', 'thigh', 'shin', 'foot']) if (G[k]) { G[k + 'L'] = G[k]; G[k + 'R'] = G[k]; }
  return G;
}
const triCount = g => (g.index ? g.index.count : g.attributes.position.count) / 3;

// tek ağ: her köşe noktası parça indeksini taşır (kemik, renk, malzeme ve görünürlük parçadan gelir)
export function mergeSkinned(G) {
  const list = [];
  PARTS.forEach((k, i) => {
    const src = G[k]; if (!src) return;
    const g = src.index ? src.toNonIndexed() : src.clone();
    for (const a of Object.keys(g.attributes)) if (a !== 'position' && a !== 'normal') g.deleteAttribute(a);
    g.setAttribute('aPart', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(i), 1));
    list.push(g);
  });
  return mergeGeometries(list, false);
}

// ---------------------------------------------------------------- eski yol
export class PartsBackend {
  constructor(scene, G = buildGeoms(0)) {
    this.kind = 'parts'; this.M = {}; this.tris = {};
    const mat = () => new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, flatShading: true });
    for (const k of PARTS) {
      const m = new THREE.InstancedMesh(G[k], mat(), MAX_SIMS); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.castShadow = true; m.receiveShadow = false; m.frustumCulled = false;
      for (let i = 0; i < MAX_SIMS; i++) { m.setMatrixAt(i, ZERO_M); m.setColorAt(i, new THREE.Color(0xffffff)); }
      if (RM[k]) { m.material.roughness = RM[k][0]; m.material.metalness = RM[k][1]; }
      scene.add(m); this.M[k] = m; this.tris[k] = triCount(G[k]);
    }
    this.colDirty = true; this.count = 0;
  }
  set(slot, k, m) { this.M[k].setMatrixAt(slot, m); }
  color(slot, k, c) { this.M[k].setColorAt(slot, c); this.colDirty = true; }
  hide(slot) { for (const k of PARTS) this.M[k].setMatrixAt(slot, ZERO_M); }
  lod() { }
  flush(maxSlot) {
    this.count = maxSlot + 1;
    for (const k of PARTS) { const m = this.M[k]; m.count = this.count; m.instanceMatrix.needsUpdate = true; if (this.colDirty) m.instanceColor.needsUpdate = true; }
    this.colDirty = false;
  }
  info() { let t = 0; for (const k of PARTS) t += this.tris[k] * this.count; return { model: 'parçalı', calls: PARTS.length * 2, tris: t, lod: null }; }
}

// ---------------------------------------------------------------- iskeletli yol
const HEAD = `
uniform highp sampler2D uBones;
uniform vec3 uPB[${PARTS.length}];
attribute float aPart;
attribute float aSlot;
vec4 sR0, sR1, sR2; float sVis; int sPart; int sSlot;
void simBone() {
  sSlot = int(aSlot + 0.5); sPart = int(aPart + 0.5);
  int bi = int(uPB[sPart].x + 0.5) * 3;
  sR0 = texelFetch(uBones, ivec2(bi, sSlot), 0); sR1 = texelFetch(uBones, ivec2(bi + 1, sSlot), 0); sR2 = texelFetch(uBones, ivec2(bi + 2, sSlot), 0);
  vec4 mk = texelFetch(uBones, ivec2(${MASK_T}, sSlot), 0); int by = sPart / 8;
  float ch = by == 0 ? mk.x : by == 1 ? mk.y : by == 2 ? mk.z : mk.w;
  sVis = mod(floor(ch / exp2(float(sPart - by * 8)) + 0.001), 2.0);
}
vec3 simPos(vec3 p) { vec4 h = vec4(p, 1.0); return sVis > 0.5 ? vec3(dot(sR0, h), dot(sR1, h), dot(sR2, h)) : vec3(0.0); }
vec3 simNrm(vec3 n) { mat3 bm = transpose(mat3(sR0.xyz, sR1.xyz, sR2.xyz)); vec3 l = max(vec3(dot(bm[0], bm[0]), dot(bm[1], bm[1]), dot(bm[2], bm[2])), vec3(1e-8)); return bm * (n / l); }
`;

export class SkinnedBackend {
  constructor(scene) {
    this.kind = 'skinned';
    this.bd = new Float32Array(ROW * MAX_SIMS * 4);
    this.boneTex = new THREE.DataTexture(this.bd, ROW, MAX_SIMS, THREE.RGBAFormat, THREE.FloatType);
    this.cdat = new Float32Array(32 * MAX_SIMS * 4).fill(1);
    this.colTex = new THREE.DataTexture(this.cdat, 32, MAX_SIMS, THREE.RGBAFormat, THREE.FloatType);
    for (const t of [this.boneTex, this.colTex]) { t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; }
    this.mask = new Uint32Array(MAX_SIMS); this.lodOf = new Uint8Array(MAX_SIMS);
    const U = { uBones: { value: this.boneTex }, uCols: { value: this.colTex }, uPB: { value: PARTS.map((k, i) => new THREE.Vector3(PBONE[i], ...(RM[k] || [0.8, 0]))) } };
    const vtx = (sh, body) => { Object.assign(sh.uniforms, U); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + HEAD + body.head).replace('#include <beginnormal_vertex>', body.normal || '#include <beginnormal_vertex>').replace('#include <begin_vertex>', body.pos); };
    // görünür malzeme: renk dokusundan parça rengi, parça başına pürüzlülük/metaliklik
    const std = this.mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, flatShading: true });
    std.onBeforeCompile = (sh) => {
      vtx(sh, { head: 'uniform highp sampler2D uCols;\nvarying vec3 vSimCol;\nvarying vec2 vRM;\n', normal: 'simBone();\nvec3 objectNormal = simNrm(normal);\nvSimCol = texelFetch(uCols, ivec2(sPart, sSlot), 0).rgb;\nvRM = uPB[sPart].yz;', pos: 'vec3 transformed = simPos(position);' });
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSimCol;\nvarying vec2 vRM;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vSimCol;')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vRM.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vRM.y;');
    };
    // gölge malzemeleri (yönlü ışık: derinlik; noktasal ışık: uzaklık)
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), dist = new THREE.MeshDistanceMaterial();
    depth.onBeforeCompile = (sh) => vtx(sh, { head: '', pos: 'simBone();\nvec3 transformed = simPos(position);' });
    dist.onBeforeCompile = (sh) => vtx(sh, { head: '', pos: 'simBone();\nvec3 transformed = simPos(position);' });
    // gölge vekili: ana geçişte hiçbir şey çizmez (köşeler kırpma hacminin dışına), gölgede LOD1 geometrisiyle LOD0 Sim'lerini çizer
    const proxyMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    proxyMat.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', 'vec4 mvPosition = vec4(0.0, 0.0, 0.0, 1.0);\ngl_Position = vec4(2.0, 2.0, 2.0, 1.0);'); };
    const geos = [0, 1, 2].map(q => mergeSkinned(buildGeoms(q)));
    this.trisPer = geos.map(triCount);
    const mk = (base, material, cast) => {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', base.attributes.position); g.setAttribute('normal', base.attributes.normal); g.setAttribute('aPart', base.attributes.aPart);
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
    if (m === ZERO_M) { this.mask[slot] &= ~(1 << pi); return; }
    this.mask[slot] |= 1 << pi;
    const e = m.elements, d = this.bd, o = (slot * ROW + PBONE[pi] * 3) * 4;
    d[o] = e[0]; d[o + 1] = e[4]; d[o + 2] = e[8]; d[o + 3] = e[12];
    d[o + 4] = e[1]; d[o + 5] = e[5]; d[o + 6] = e[9]; d[o + 7] = e[13];
    d[o + 8] = e[2]; d[o + 9] = e[6]; d[o + 10] = e[10]; d[o + 11] = e[14];
  }
  color(slot, k, c) { const o = (slot * 32 + PIDX[k]) * 4; this.cdat[o] = c.r; this.cdat[o + 1] = c.g; this.cdat[o + 2] = c.b; this.colDirty = true; }
  hide(slot) { this.mask[slot] = 0; }
  lod(slot, l) { this.lodOf[slot] = l; }
  flush(maxSlot) {
    const L = this.lists; L[0].length = L[1].length = L[2].length = 0;
    for (let s = 0; s <= maxSlot; s++) {
      const m = this.mask[s], o = (s * ROW + MASK_T) * 4;
      this.bd[o] = m & 255; this.bd[o + 1] = (m >>> 8) & 255; this.bd[o + 2] = (m >>> 16) & 255; this.bd[o + 3] = (m >>> 24) & 255;
      if (m) L[this.lodOf[s]].push(s);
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
