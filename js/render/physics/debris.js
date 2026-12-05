// =====================================================================
// PARÇALAR — instanced küçük katı gövdeler (yonga, taş, toprak, yaprak,
// tahta, saman, kan, su damlası, kıvılcım). Yer çekimi, sekme, sürtünme,
// yuvarlanma, uyku; yere/suya çarpınca olay üretir (ses + su halkası).
// Nokta (Points) yerine mesh kullandığı için WebGPU'da da çalışır.
// =====================================================================
import * as THREE from 'three';
import { _m4, _q, _e, _v, _s, ZERO_M } from '../materials.js';
import { toCell, idx } from '../../core/constants.js';

// boyut [x,y,z], sekme, sürtünme, hava direnci, ömür (uykudan sonra), parlak mı, ses malzemesi
export const DEBRIS = {
  wood:  { col: [0x9a6a3a, 0xb8875a, 0x7a5230], size: [0.13, 0.04, 0.07], bounce: 0.32, fric: 0.55, drag: 0.4, life: 5, snd: 'wood' },
  bark:  { col: [0x4a3220, 0x5a3d24], size: [0.1, 0.03, 0.08], bounce: 0.25, fric: 0.5, drag: 0.6, life: 5, snd: 'wood' },
  stone: { col: [0x8f8a82, 0x7d7a74, 0xa09a92], size: [0.09, 0.07, 0.08], bounce: 0.4, fric: 0.6, drag: 0.1, life: 6, snd: 'stone' },
  ore:   { col: [0x8a5040, 0x7a4436], size: [0.09, 0.07, 0.08], bounce: 0.4, fric: 0.6, drag: 0.1, life: 6, snd: 'stone' },
  dirt:  { col: [0x5e4630, 0x4e3a28, 0x6e5438], size: [0.08, 0.06, 0.08], bounce: 0.05, fric: 0.2, drag: 0.3, life: 3, snd: 'dirt' },
  leaf:  { col: [0x4f8a34, 0x3f7a2c, 0x5c9a3a], size: [0.12, 0.01, 0.09], bounce: 0.05, fric: 0.3, drag: 4.5, life: 6, snd: null, flutter: 1 },
  plank: { col: [0x7a5a3a, 0x6a4a2a, 0x8a6a44], size: [0.7, 0.06, 0.18], bounce: 0.25, fric: 0.5, drag: 0.15, life: 9, snd: 'wood', shadow: 1 },
  straw: { col: [0xc8b060, 0xb09a50], size: [0.25, 0.02, 0.04], bounce: 0.1, fric: 0.4, drag: 2.5, life: 6, snd: null, flutter: 1 },
  blood: { col: [0x8a1010, 0x6a0a0a], size: [0.05, 0.02, 0.05], bounce: 0, fric: 0, drag: 0.5, life: 2.5, snd: null },
  water: { col: [0xa8c8e0, 0xc0dcf0], size: [0.04, 0.04, 0.04], bounce: 0, fric: 0, drag: 0.3, life: 0.05, snd: null },
  snow:  { col: [0xf0f4f8, 0xe0e8ee], size: [0.06, 0.05, 0.06], bounce: 0, fric: 0.2, drag: 0.6, life: 1.5, snd: null },
  spark: { col: [0xffa040, 0xffc060], size: [0.035, 0.035, 0.09], bounce: 0.3, fric: 0.5, drag: 0.2, life: 0.05, snd: null, glow: 1, burn: 0.45 },
};
const TYPES = Object.keys(DEBRIS);

export class Debris {
  constructor(scene, max = 700, waterY = 0.02) {
    this.max = max; this.waterY = waterY; this.count = 0;
    this.P = new Float32Array(max * 3); this.V = new Float32Array(max * 3); this.R = new Float32Array(max * 3); this.W = new Float32Array(max * 3);
    this.age = new Float32Array(max); this.sleep = new Float32Array(max); this.type = new Uint8Array(max); this.alive = new Uint8Array(max); this.bounces = new Uint8Array(max); this.scl = new Float32Array(max);
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const solid = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, flatShading: true }), max);
    const glow = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffa040).multiplyScalar(3), toneMapped: false }), 160);
    for (const m of [solid, glow]) { m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.count = 0; scene.add(m); }
    solid.castShadow = true; this.solid = solid; this.glow = glow;
    this.col = new THREE.Color(); this.next = 0; this.events = []; this.active = 0;
    for (let i = 0; i < max; i++) solid.setColorAt(i, this.col.set(0xffffff));
  }
  spawn(kind, x, y, z, vx, vy, vz, scale = 1) {
    const D = DEBRIS[kind]; if (!D) return;
    let i = -1; for (let k = 0; k < this.max; k++) { const j = (this.next + k) % this.max; if (!this.alive[j]) { i = j; break; } }
    if (i < 0) { i = this.next; } this.next = (i + 1) % this.max; // dolu: en eskisinin üzerine yaz
    const k3 = i * 3; this.P[k3] = x; this.P[k3 + 1] = y; this.P[k3 + 2] = z; this.V[k3] = vx; this.V[k3 + 1] = vy; this.V[k3 + 2] = vz;
    this.R[k3] = Math.random() * 6.28; this.R[k3 + 1] = Math.random() * 6.28; this.R[k3 + 2] = Math.random() * 6.28;
    const sp = Math.hypot(vx, vy, vz) * 2.5; this.W[k3] = (Math.random() - 0.5) * sp; this.W[k3 + 1] = (Math.random() - 0.5) * sp; this.W[k3 + 2] = (Math.random() - 0.5) * sp;
    this.age[i] = 0; this.sleep[i] = 0; this.type[i] = TYPES.indexOf(kind); this.alive[i] = 1; this.bounces[i] = 0; this.scl[i] = scale * (0.7 + Math.random() * 0.6);
    if (!D.glow) this.solid.setColorAt(i, this.col.set(D.col[(Math.random() * D.col.length) | 0]));
    this.colDirty = true;
  }
  burst(kind, x, y, z, n, spread, up, dir = null, scale = 1) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * 6.283, s = spread * (0.3 + Math.random() * 0.7);
      let vx = Math.cos(a) * s, vz = Math.sin(a) * s; if (dir) { vx += dir.x * spread * 0.8; vz += dir.z * spread * 0.8; }
      this.spawn(kind, x + (Math.random() - 0.5) * 0.25, y + (Math.random() - 0.5) * 0.2, z + (Math.random() - 0.5) * 0.25, vx, up * (0.5 + Math.random() * 0.8), vz, scale);
    }
  }
  update(dt, world, wind) {
    const P = this.P, V = this.V, R = this.R, W = this.W; let ns = 0, ng = 0; this.events.length = 0; this.active = 0;
    const h = Math.min(dt, 1 / 30);
    for (let i = 0; i < this.max; i++) {
      if (!this.alive[i]) continue;
      const D = DEBRIS[TYPES[this.type[i]]], k = i * 3; this.age[i] += h; this.active++;
      if (this.sleep[i] <= 0) {
        const dr = Math.exp(-D.drag * h);
        V[k] = V[k] * dr + (wind ? wind.x * D.drag * 1.5 * h : 0); V[k + 2] = V[k + 2] * dr + (wind ? wind.z * D.drag * 1.5 * h : 0);
        V[k + 1] = V[k + 1] * (D.flutter ? dr : 1) - 9.8 * h * (D.flutter ? 0.35 : 1);
        if (D.flutter) { V[k] += Math.sin(this.age[i] * 7 + i) * 0.8 * h; V[k + 2] += Math.cos(this.age[i] * 6 + i) * 0.8 * h; }
        P[k] += V[k] * h; P[k + 1] += V[k + 1] * h; P[k + 2] += V[k + 2] * h;
        R[k] += W[k] * h; R[k + 1] += W[k + 1] * h; R[k + 2] += W[k + 2] * h;
        const half = D.size[1] * this.scl[i] * 0.5, g = world.groundAt(P[k], P[k + 2]), c = idx(toCell(P[k]), toCell(P[k + 2]));
        const wet = g < this.waterY - 0.05 && world.water[c] && !world.bridge[c];
        const floor = wet ? this.waterY : g + half;
        if (P[k + 1] < floor) {
          const sp = -V[k + 1];
          if (wet) { if (D.snd || D.drag < 1) this.events.push({ type: 'splash', x: P[k], y: this.waterY, z: P[k + 2], v: sp, kind: TYPES[this.type[i]] }); this.alive[i] = 0; continue; }
          if (sp > 1.4 && this.bounces[i] < 2 && D.snd) this.events.push({ type: 'land', mat: D.snd, x: P[k], y: g, z: P[k + 2], v: sp, big: D.shadow ? 1 : 0 });
          this.bounces[i]++; P[k + 1] = floor; V[k + 1] = sp * D.bounce; V[k] *= D.fric; V[k + 2] *= D.fric; W[k] *= 0.5; W[k + 1] *= 0.5; W[k + 2] *= 0.5;
          if (D.size[1] < 0.05) { R[k] = R[k] * 0.3; R[k + 2] = R[k + 2] * 0.3; } // yassı parçalar yere yatar
          if (Math.abs(V[k + 1]) < 0.4 && Math.hypot(V[k], V[k + 2]) < 0.25) { this.sleep[i] = 0.001; V[k] = V[k + 1] = V[k + 2] = 0; }
        }
        if (D.burn && this.age[i] > D.burn) this.alive[i] = 0;
      } else { this.sleep[i] += h; if (this.sleep[i] > D.life + 1) { this.alive[i] = 0; continue; } }
      if (!this.alive[i]) continue;
      const fade = this.sleep[i] > D.life ? Math.max(0, 1 - (this.sleep[i] - D.life)) : 1, sc = this.scl[i] * fade;
      _m4.compose(_v.set(P[k], P[k + 1], P[k + 2]), _q.setFromEuler(_e.set(R[k], R[k + 1], R[k + 2])), _s.set(D.size[0] * sc, D.size[1] * sc, D.size[2] * sc));
      if (D.glow) { if (ng < 160) this.glow.setMatrixAt(ng++, _m4); } else { this.solid.setMatrixAt(i, _m4); ns = i + 1; }
    }
    // ölü yuvaları gizle (solid indeksli, sayım en yüksek canlıya kadar)
    for (let i = 0; i < ns; i++) if (!this.alive[i] || DEBRIS[TYPES[this.type[i]]].glow) this.solid.setMatrixAt(i, ZERO_M);
    this.solid.count = ns; this.glow.count = ng;
    this.solid.instanceMatrix.needsUpdate = true; this.glow.instanceMatrix.needsUpdate = true;
    if (this.colDirty && this.solid.instanceColor) { this.solid.instanceColor.needsUpdate = true; this.colDirty = false; }
  }
}
