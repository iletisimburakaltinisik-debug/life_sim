// =====================================================================
// DÜNYA ETKİLERİ — rüzgârda dalgalanan bayraklar (verlet kumaş),
// su halkaları (düşen parça, yağmur), karda ayak izleri.
// =====================================================================
import * as THREE from 'three';
import { ClothGrid } from './verlet.js';
import { _m4, _q, _e, _v, _s, ZERO_M } from '../materials.js';

export class ClothSet {
  constructor(scene) { this.scene = scene; this.flags = []; this.poleMat = new THREE.MeshStandardMaterial({ color: 0x4a3420, roughness: 0.9, flatShading: true }); }
  // direk + bayrak; cols×rows kumaş, sol kenar direğe bağlı
  add(x, y, z, color, { w = 1.6, h = 1.0, pole = 4.2, dir = 0, trim = null } = {}) {
    const C = 11, R = 7, top = y + pole - 0.1;
    const cloth = new ClothGrid(x, top, z, w, h, C, R, dir);
    const geo = new THREE.PlaneGeometry(w, h, C - 1, R - 1); geo.setAttribute('position', new THREE.BufferAttribute(cloth.p.slice(), 3).setUsage(THREE.DynamicDrawUsage));
    const cols = new Float32Array(C * R * 3), c1 = new THREE.Color(color), c2 = new THREE.Color(trim ?? color).multiplyScalar(trim ? 1 : 0.75);
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) { const cc = (r === 0 || r === R - 1 || c === C - 1) ? c2 : c1; cols.set([cc.r, cc.g, cc.b], (r * C + c) * 3); }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 })); mesh.castShadow = true; mesh.frustumCulled = false;
    const pm = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, pole, 6), this.poleMat); pm.position.set(x, y + pole / 2, z); pm.castShadow = true;
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 4), new THREE.MeshStandardMaterial({ color: 0xc8a050, metalness: 0.6, roughness: 0.4 })); knob.position.set(x, y + pole + 0.05, z);
    this.scene.add(mesh, pm, knob);
    const f = { cloth, mesh, pm, knob, x, z, n: 0 }; this.flags.push(f); return f;
  }
  remove(f) { if (!f) return; this.scene.remove(f.mesh, f.pm, f.knob); f.mesh.geometry.dispose(); f.mesh.material.dispose(); f.pm.geometry.dispose(); this.flags = this.flags.filter(x => x !== f); }
  update(dt, wind, cam) {
    for (const f of this.flags) {
      const d = Math.hypot(f.x - cam.x, f.z - cam.z); if (d > 170) continue; // uzaktakiler donar
      const ws = wind.at(f.x, f.z) / Math.max(0.05, wind.strength);
      f.cloth.step(dt, wind.x * ws + 0.02, wind.z * ws + 0.02, 0.4 + wind.gust);
      const a = f.mesh.geometry.attributes.position; a.array.set(f.cloth.p); a.needsUpdate = true;
      if ((f.n++ & 1) === 0) f.mesh.geometry.computeVertexNormals();
    }
  }
}

export class RippleView {
  constructor(scene, waterY = 0.02, max = 48) {
    this.waterY = waterY; this.list = [];
    const g = new THREE.RingGeometry(0.42, 0.5, 24); g.rotateX(-Math.PI / 2);
    for (let i = 0; i < max; i++) { const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xe8f4ff, transparent: true, opacity: 0, depthWrite: false })); m.visible = false; m.renderOrder = 1; scene.add(m); this.list.push({ m, t: 9, life: 1, size: 1 }); }
    this.k = 0;
  }
  spawn(x, z, size = 1, life = 1.4) {
    const r = this.list[this.k]; this.k = (this.k + 1) % this.list.length;
    r.t = 0; r.life = life; r.size = size; r.m.position.set(x, this.waterY + 0.03, z); r.m.visible = true;
  }
  update(dt) {
    for (const r of this.list) {
      if (!r.m.visible) continue; r.t += dt; const f = r.t / r.life;
      if (f >= 1) { r.m.visible = false; continue; }
      r.m.scale.setScalar(r.size * (0.3 + f * 2.2)); r.m.material.opacity = (1 - f) * 0.6;
    }
  }
}

export class FootprintView {
  constructor(scene, max = 500) {
    const g = new THREE.CircleGeometry(0.09, 7); g.rotateX(-Math.PI / 2); g.scale(1, 1, 1.7);
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0x9aa8b8, roughness: 1, transparent: true, opacity: 0.55, depthWrite: false }), max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; scene.add(this.mesh);
    this.max = max; this.k = 0; this.items = new Array(max).fill(null);
    for (let i = 0; i < max; i++) this.mesh.setMatrixAt(i, ZERO_M);
  }
  add(x, y, z, heading, side) {
    const ox = Math.cos(heading) * side * 0.1, oz = -Math.sin(heading) * side * 0.1;
    this.items[this.k] = { x: x + ox, y: y + 0.03, z: z + oz, h: heading, t: 0 }; this.k = (this.k + 1) % this.max;
  }
  clear() { this.items.fill(null); for (let i = 0; i < this.max; i++) this.mesh.setMatrixAt(i, ZERO_M); this.mesh.instanceMatrix.needsUpdate = true; }
  update(dt, life = 50) {
    let any = false;
    for (let i = 0; i < this.max; i++) {
      const it = this.items[i]; if (!it) continue; any = true; it.t += dt;
      if (it.t > life) { this.items[i] = null; this.mesh.setMatrixAt(i, ZERO_M); continue; }
      const s = 1 - Math.max(0, (it.t - life * 0.6) / (life * 0.4));
      this.mesh.setMatrixAt(i, _m4.compose(_v.set(it.x, it.y, it.z), _q.setFromEuler(_e.set(0, it.h, 0)), _s.set(s, 1, s)));
    }
    if (any) this.mesh.instanceMatrix.needsUpdate = true;
  }
}
