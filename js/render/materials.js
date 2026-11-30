// =====================================================================
// RENDER: ortak malzemeler ve geometri yardımcıları
// (render durumu simülasyondan ayrıdır — görünümler motoru yalnızca OKUR)
// =====================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RNG, KIND_DEF } from '../core/constants.js';

export const C_SRGB = (hex) => new THREE.Color(hex);
export const MAT = {};
export const GLOBAL_U = { uTime: { value: 0 }, uWind: { value: 0.4 } };
export function initMaterials() {
  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.88, metalness: 0.02, flatShading: true, ...o });
  Object.assign(MAT, {
    wood: std(0x8b5a2b), darkWood: std(0x4e3320), plank: std(0xb5865a), stone: std(0x877e70), darkStone: std(0x5f5a52),
    plaster: std(0xd9c9a3), plaster2: std(0xc4a97c), roofRed: std(0x6a4431), thatch: std(0xab8a4c), slate: std(0x4a4b4f), thatch2: std(0x8c7044), whitewash: std(0xe6dcc6),
    window: std(0x2a2a33, { emissive: 0xffb357, emissiveIntensity: 0 }),
    glow: std(0x552200, { emissive: 0xff6a1a, emissiveIntensity: 0.4 }),
    metal: std(0x55595f, { metalness: 0.6, roughness: 0.4 }), dirt: std(0x7a5a3a), field: std(0x5e4127), furrow: std(0x4a3220),
    awnRed: std(0x8e3a2c), awnBlue: std(0x3e5872), awnYellow: std(0xb8953c), awnGreen: std(0x4d6a36),
    hay: std(0xd9bb5c), scaffold: std(0xa98552), ore: std(0x8c4a36), black: std(0x151515), cloth: std(0xd8ccb0), ruin: std(0x4a4440),
    wheat: std(0xd8b850), bread: std(0xc98a3d), white: std(0xf0ece2),
    fire: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffa040).multiplyScalar(5) }),
    lamp: std(0x3a2a18, { emissive: 0xffb050, emissiveIntensity: 0 }),
    pillory: std(0x6b4a2a),
    hideWall: std(0x5e4630), hideRoof: std(0x3b2c20), bone: std(0xe6dcc4), orcBanner: std(0x8a1c1c), orcStone: std(0x4e4a44), orcWood: std(0x3e2a1a),
  });
  // prosedürel yüzey dokusu (UV gerektirmez; dünya konumundan gürültü)
  const G = (m, mode, sc, amt) => addGrain(MAT[m], mode, sc, amt);
  G('stone', 'stone', 1.6, 0.42); G('darkStone', 'stone', 1.6, 0.42); G('orcStone', 'stone', 1.6, 0.42);
  for (const k of ['wood', 'darkWood', 'plank', 'scaffold', 'orcWood', 'pillory']) G(k, 'wood', 3.2, 0.32);
  for (const k of ['thatch', 'thatch2', 'hay', 'hideRoof']) G(k, 'thatch', 5, 0.45);
  for (const k of ['plaster', 'plaster2', 'whitewash', 'hideWall']) G(k, 'plaster', 1.2, 0.22);
  G('roofRed', 'shingle', 3.5, 0.4); G('slate', 'shingle', 3.5, 0.35); G('field', 'stone', 2.5, 0.3); G('dirt', 'stone', 2.5, 0.3);
}
const NOISE_GLSL = `
float gHash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float gNoise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(gHash(i), gHash(i+vec3(1,0,0)), f.x), mix(gHash(i+vec3(0,1,0)), gHash(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(gHash(i+vec3(0,0,1)), gHash(i+vec3(1,0,1)), f.x), mix(gHash(i+vec3(0,1,1)), gHash(i+vec3(1,1,1)), f.x), f.y), f.z); }`;
const GRAIN = {
  stone: 'float g = gNoise(p) * 0.6 + gNoise(p * 3.1) * 0.3 + gNoise(p * 9.0) * 0.1; g += smoothstep(0.04, 0.0, abs(gNoise(p * 1.3) - 0.5)) * -0.35;',
  wood: 'float g = 0.5 + 0.5 * sin((p.x + p.z) * 0.6 + p.y * 9.0 + gNoise(p * vec3(1.0, 6.0, 1.0)) * 5.0) * 0.6 + (gNoise(p * 2.0) - 0.5) * 0.6;',
  thatch: 'float g = gNoise(p * vec3(6.0, 0.5, 6.0)) * 0.7 + gNoise(p * vec3(14.0, 1.5, 14.0)) * 0.3;',
  plaster: 'float g = gNoise(p * 0.7) * 0.6 + gNoise(p * 4.0) * 0.25 + gNoise(p * 12.0) * 0.15;',
  shingle: 'float row = fract(p.y * 2.4); float g = gNoise(floor(vec3(p.x * 2.0 + floor(p.y * 2.4) * 0.5, p.y * 2.4, p.z * 2.0))) * 0.8 + smoothstep(0.15, 0.0, row) * -0.5 + 0.2;',
  ground: 'float g = gNoise(p * 0.35) * 0.5 + gNoise(p * 1.7) * 0.3 + gNoise(p * 6.0) * 0.2;',
};
export function addGrain(mat, mode, sc, amt) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    sh.vertexShader = 'varying vec3 vGW;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vec4 gw = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        gw = instanceMatrix * gw;
      #endif
      vGW = (modelMatrix * gw).xyz;`);
    sh.fragmentShader = 'varying vec3 vGW;\n' + NOISE_GLSL + '\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 p = vGW * ${sc.toFixed(2)}; ${GRAIN[mode]} diffuseColor.rgb *= 1.0 + (g - 0.5) * ${amt.toFixed(2)}; }`);
  };
  mat.customProgramCacheKey = () => 'grain-' + mode + sc + amt + (prev ? 'p' : '');
  return mat;
}
export const GEO = {};
export function initGeometries() {
  GEO.box = new THREE.BoxGeometry(1, 1, 1);
  GEO.cyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
  GEO.cyl6 = new THREE.CylinderGeometry(0.5, 0.5, 1, 6);
  GEO.cone = new THREE.ConeGeometry(0.5, 1, 8);
  GEO.sphere = new THREE.IcosahedronGeometry(0.5, 1);
  GEO.dome = new THREE.SphereGeometry(0.5, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  GEO.prism = makePrism();
  GEO.rock = makeRock(1);
  GEO.disc = new THREE.CylinderGeometry(0.5, 0.5, 0.06, 16);
}
// triangular prism: ridge along X, slopes toward ±Z, base at y=-0.5, apex at y=+0.5 (unit size)
export function makePrism() {
  const p = [], h = 0.5;
  const A = [-0.5, -h, -0.5], B = [-0.5, -h, 0.5], Cc = [-0.5, h, 0], D = [0.5, -h, -0.5], E = [0.5, -h, 0.5], F = [0.5, h, 0];
  const tri = (a, b, c) => p.push(...a, ...b, ...c);
  tri(A, B, Cc); tri(D, F, E);            // gable ends
  tri(B, E, F); tri(B, F, Cc);            // front slope
  tri(A, Cc, F); tri(A, F, D);            // back slope
  tri(A, D, E); tri(A, E, B);             // bottom
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(p.length / 3 * 2).fill(0), 2));
  g.computeVertexNormals(); return g;
}
export function makeRock(seed) {
  const g = new THREE.IcosahedronGeometry(0.6, 1), pos = g.attributes.position, r = new RNG(seed * 9973 + 7);
  const map = new Map();
  for (let k = 0; k < pos.count; k++) {
    const key = pos.getX(k).toFixed(3) + pos.getY(k).toFixed(3) + pos.getZ(k).toFixed(3);
    if (!map.has(key)) map.set(key, 0.75 + r.next() * 0.45);
    const f = map.get(key); pos.setXYZ(k, pos.getX(k) * f, pos.getY(k) * f * 0.75, pos.getZ(k) * f);
  }
  g.computeVertexNormals(); return g;
}
export function nonIndexed(g) { return g.index ? g.toNonIndexed() : g; }
export function mergeParts(list) { // list of [geometry, matrix]
  const gs = list.map(([g, m]) => { const c = nonIndexed(g.clone()); c.applyMatrix4(m); return c; });
  for (const g of gs) { if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(g.attributes.position.count * 2).fill(0), 2)); }
  return mergeGeometries(gs, false);
}
export const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _col = new THREE.Color();
export function trs(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) { return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)); }
export function srgb(r, g, b) { return _col.setRGB(r, g, b, THREE.SRGBColorSpace); }
export const ZERO_M = new THREE.Matrix4().makeScale(0, 0, 0);

// Rüzgârda sallanan bitki örtüsü (instanced): rüzgâr şiddeti hava durumuna bağlı
export function swayMaterial(mat, amp) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = GLOBAL_U.uTime; sh.uniforms.uWind = GLOBAL_U.uWind;
    sh.vertexShader = 'uniform float uTime; uniform float uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>',
      `#include <begin_vertex>
       #ifdef USE_INSTANCING
         vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
       #else
         vec3 ip = vec3(0.0);
       #endif
       float ph = uTime*(1.1 + uWind*1.4) + ip.x*0.37 + ip.z*0.23;
       float gust = 0.6 + 0.4*sin(uTime*0.35 + ip.x*0.02);
       float sw = (sin(ph) + 0.35*sin(ph*2.3+1.7)) * ${amp.toFixed(3)} * (0.5 + uWind*1.3) * gust * max(position.y, 0.0);
       transformed.x += sw; transformed.z += sw*0.6;`);
  };
  mat.customProgramCacheKey = () => 'sway' + amp;
  return mat;
}
const KIND_MAT = {};
export function kindMat(kind) { if (!KIND_MAT[kind]) KIND_MAT[kind] = new THREE.MeshStandardMaterial({ color: KIND_DEF(kind).color, roughness: 0.7, flatShading: true }); return KIND_MAT[kind]; }
