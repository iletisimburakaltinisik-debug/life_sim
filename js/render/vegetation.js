// =====================================================================
// BİTKİ ÖRTÜSÜ & KAYNAK DÜĞÜMLERİ (instanced, rüzgârda sallanan)
// =====================================================================
import * as THREE from 'three';
import { N, RNG, idx, cellX } from '../core/constants.js';
import { GEO, C_SRGB, _m4, _q, _e, _v, _s, mergeParts, trs, swayMaterial } from './materials.js';

const _q2 = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0);
export class VegetationView {
  constructor(scene, world, grassN = 5200) {
    this.w = world;
    const nodes = world.nodes;
    this.trees = nodes.filter(n => n.type === 'tree'); this.rocks = nodes.filter(n => n.type === 'rock' || n.type === 'iron'); this.bushes = nodes.filter(n => n.type === 'berry');
    // geometries
    const pine = mergeParts([[new THREE.ConeGeometry(1.25, 2.0, 7), trs(0, 1.8, 0)], [new THREE.ConeGeometry(1.0, 1.7, 7), trs(0, 2.9, 0)], [new THREE.ConeGeometry(0.7, 1.4, 7), trs(0, 3.85, 0)]]);
    const oak = mergeParts([[new THREE.IcosahedronGeometry(1.25, 0), trs(0, 2.6, 0)], [new THREE.IcosahedronGeometry(0.95, 0), trs(0.75, 2.2, 0.3)], [new THREE.IcosahedronGeometry(0.9, 0), trs(-0.6, 2.35, -0.4)], [new THREE.IcosahedronGeometry(0.8, 0), trs(0.1, 3.3, -0.2)]]);
    const trunk = new THREE.CylinderGeometry(0.16, 0.24, 1, 6); trunk.translate(0, 0.5, 0);
    this.geo = { pine, oak, trunk }; this.scene = scene; this.shakes = new Map(); this.falling = []; this.fallImpacts = []; this.prevAmt = new Map(); this.lastChop = new Map(); this.events = [];
    const bush = mergeParts([[new THREE.IcosahedronGeometry(0.55, 0), trs(0, 0.4, 0)], [new THREE.IcosahedronGeometry(0.42, 0), trs(0.35, 0.3, 0.2)], [new THREE.IcosahedronGeometry(0.4, 0), trs(-0.3, 0.32, -0.15)]]);
    const berryParts = []; const br = new RNG(3); for (let k = 0; k < 9; k++) { const a = br.next() * 6.28, h = 0.25 + br.next() * 0.45; berryParts.push([new THREE.IcosahedronGeometry(0.08, 0), trs(Math.cos(a) * 0.55, h, Math.sin(a) * 0.55)]); }
    const berries = mergeParts(berryParts);
    const fol = swayMaterial(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, flatShading: true }), 0.035);
    const mk = (geo, mat, n, shadow = true) => { const m = new THREE.InstancedMesh(geo, mat, Math.max(1, n)); m.count = n; m.castShadow = shadow; m.receiveShadow = true; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); return m; };
    this.pines = this.trees.filter(t => t.variant === 1); this.oaks = this.trees.filter(t => t.variant === 0);
    this.pineMesh = mk(pine, fol, this.pines.length); this.oakMesh = mk(oak, fol, this.oaks.length);
    this.trunkMesh = mk(trunk, new THREE.MeshStandardMaterial({ color: 0x5a3d24, roughness: 0.9, flatShading: true }), this.trees.length);
    this.rockMesh = mk(GEO.rock, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true }), this.rocks.length);
    this.bushMesh = mk(bush, swayMaterial(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true }), 0.05), this.bushes.length, false);
    this.berryMesh = mk(berries, new THREE.MeshStandardMaterial({ color: 0xc0203a, roughness: 0.5, flatShading: true }), this.bushes.length, false);
    this.slot = new Map();
    this.pines.forEach((n, k) => this.slot.set(n.id, ['pine', k])); this.oaks.forEach((n, k) => this.slot.set(n.id, ['oak', k]));
    this.trees.forEach((n, k) => n._trunk = k); this.rocks.forEach((n, k) => this.slot.set(n.id, ['rock', k])); this.bushes.forEach((n, k) => this.slot.set(n.id, ['bush', k]));
    this.season = 0;
    for (const n of nodes) this.updateNode(n);
    // decorative grass & flowers
    const grassGeo = mergeParts([[new THREE.ConeGeometry(0.06, 0.5, 3), trs(0, 0.25, 0)], [new THREE.ConeGeometry(0.05, 0.42, 3), trs(0.1, 0.2, 0.05, 0, 0, 0.3)], [new THREE.ConeGeometry(0.05, 0.4, 3), trs(-0.09, 0.2, -0.04, 0, 0, -0.3)]]);
    const gm = swayMaterial(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true }), 0.18);
    const grs = []; const r = new RNG(77);
    for (let k = 0; k < grassN * 3 && grs.length < grassN; k++) {
      const i = r.int(1, N - 2), j = r.int(1, N - 2), c = idx(i, j);
      if (world.water[c] || world.steep[c] || world.ch[c] > 8 || world.bridge[c]) continue;
      if (Math.hypot(cellX(i) - world.tc.x, cellX(j) - world.tc.z) < 8) continue;
      grs.push({ x: cellX(i) + (r.next() - 0.5) * 2, z: cellX(j) + (r.next() - 0.5) * 2, s: 0.7 + r.next() * 0.9, c: r.next(), i, j });
    }
    this.grass = grs; this.grassMesh = mk(grassGeo, gm, grs.length, false);
    const flw = mergeParts([[new THREE.IcosahedronGeometry(0.09, 0), trs(0, 0.32, 0)], [new THREE.CylinderGeometry(0.015, 0.015, 0.32, 3), trs(0, 0.16, 0)]]);
    this.flowerMesh = mk(flw, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }), 900, false);
    const fc = [0xf2e46b, 0xe86a8a, 0xf5f5f5, 0x9a7ae8, 0xf29a4a];
    for (let k = 0; k < 900; k++) { const g = grs[(k * 7) % grs.length]; this.flowerMesh.setMatrixAt(k, trs(g.x + 0.4, world.heightAt(g.x + 0.4, g.z), g.z, 0, 0, 0, 1, 1, 1)); this.flowerMesh.setColorAt(k, C_SRGB(fc[k % 5])); }
    this.flowerMesh.instanceMatrix.needsUpdate = true;
    this.placeGrass(); this.recolor(0);
  }
  placeGrass() {
    const W = this.w;
    this.grass.forEach((g, k) => {
      const c = idx(g.i, g.j); const hide = W.occ[c] >= 0 || W.wear[c] > 30;
      _m4.compose(_v.set(g.x, W.heightAt(g.x, g.z) - 0.02, g.z), _q.setFromEuler(_e.set(0, g.c * 6.28, 0)), _s.setScalar(hide ? 0 : g.s));
      this.grassMesh.setMatrixAt(k, _m4);
    });
    this.grassMesh.instanceMatrix.needsUpdate = true;
  }
  recolor(season) {
    this.season = season;
    const oakC = [[0x4f8a34, 0x5c9a3a, 0x3f7a2c], [0x3f7a2a, 0x4a8530, 0x356b24], [0xc8742a, 0xd99a32, 0xa84a22], [0x8a7a6a, 0x9a8a7a, 0x7a6a5a]][season];
    const pineC = season === 3 ? [0xc8d4d8, 0xb8c8cc] : [0x2f5a32, 0x386a3a];
    this.oaks.forEach((n, k) => this.oakMesh.setColorAt(k, C_SRGB(oakC[n.id % 3])));
    this.pines.forEach((n, k) => this.pineMesh.setColorAt(k, C_SRGB(pineC[n.id % 2])));
    this.rocks.forEach((n, k) => { n._dep = -1; this.rockMesh.setColorAt(k, this.rockColor(n)); });
    const bc = [0x3f7a2e, 0x386e28, 0x6b6a2a, 0x5a5a4a][season];
    this.bushes.forEach((n, k) => { this.bushMesh.setColorAt(k, C_SRGB(bc)); this.berryMesh.setColorAt(k, C_SRGB(0xc0203a)); });
    const gc = [[0x5e9a3a, 0x7ab04a], [0x6a9a36, 0x88a844], [0xa89a44, 0xc0a050], [0xb8c0b8, 0xd0d8d4]][season];
    this.grass.forEach((g, k) => this.grassMesh.setColorAt(k, C_SRGB(g.c > 0.5 ? gc[0] : gc[1])));
    this.flowerMesh.visible = season < 2;
    for (const m of [this.oakMesh, this.pineMesh, this.rockMesh, this.bushMesh, this.berryMesh, this.grassMesh]) if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }
  updateNode(n, tilt = 0) {
    const sl = this.slot.get(n.id); if (!sl) return;
    const W = this.w, y = W.heightAt(n.x, n.z) - 0.05;
    if (n.type === 'tree') {
      const pa = this.prevAmt.get(n.id); if (pa > 0 && (n.amount <= 0 || !n.alive) && this.ready) this.fell(n, sl[0]); this.prevAmt.set(n.id, n.amount);
      const f = n.alive && n.amount > 0 ? 0.35 + 0.65 * n.amount / n.max : 0;
      const s = n.scale * (this.season === 3 && n.variant === 0 ? 0.75 : 1);
      const mesh = sl[0] === 'pine' ? this.pineMesh : this.oakMesh;
      _m4.compose(_v.set(n.x, y, n.z), _q.setFromEuler(_e.set(tilt, n.rot, tilt * 0.6, 'YXZ')), _s.set(s * f, s * f, s * f)); mesh.setMatrixAt(sl[1], _m4); mesh.instanceMatrix.needsUpdate = true;
      const th = n.alive ? (n.amount > 0 ? (sl[0] === 'pine' ? 1.3 : 1.7) * n.scale * Math.max(0.5, f) : 0.35) : 0;
      _m4.compose(_v.set(n.x, y, n.z), _q.setFromEuler(_e.set(0, n.rot, 0)), _s.set(n.scale * (n.amount > 0 ? Math.max(0.6, f) : 1.1), th, n.scale * (n.amount > 0 ? Math.max(0.6, f) : 1.1)));
      this.trunkMesh.setMatrixAt(n._trunk, _m4); this.trunkMesh.instanceMatrix.needsUpdate = true;
    } else if (sl[0] === 'rock') {
      const f = n.alive ? 0.45 + 0.55 * n.amount / n.max : 0, s = n.scale * (n.type === 'iron' ? 1.1 : 1.4) * f;
      _m4.compose(_v.set(n.x, y + 0.1, n.z), _q.setFromEuler(_e.set(tilt * 0.6, n.rot + tilt * 0.4, tilt * 0.4)), _s.set(s, s, s)); this.rockMesh.setMatrixAt(sl[1], _m4); this.rockMesh.instanceMatrix.needsUpdate = true;
      // kazıldıkça çatlar ve kararır
      const dep = n.alive ? 1 - n.amount / n.max : 0; if (Math.abs((n._dep ?? -1) - dep) > 0.04) { n._dep = dep; this.rockMesh.setColorAt(sl[1], this.rockColor(n).lerp(C_SRGB(0x3e3a36), dep * 0.5)); if (this.rockMesh.instanceColor) this.rockMesh.instanceColor.needsUpdate = true; }
    } else if (sl[0] === 'bush') {
      const s = n.alive ? n.scale : 0;
      _m4.compose(_v.set(n.x, y, n.z), _q.setFromEuler(_e.set(0, n.rot, 0)), _s.set(s, s, s)); this.bushMesh.setMatrixAt(sl[1], _m4); this.bushMesh.instanceMatrix.needsUpdate = true;
      const b = n.alive ? s * (n.amount / n.max) : 0;
      _m4.compose(_v.set(n.x, y, n.z), _q.setFromEuler(_e.set(0, n.rot, 0)), _s.set(b > 0 ? s : 0, b > 0 ? s : 0, b > 0 ? s : 0)); this.berryMesh.setMatrixAt(sl[1], _m4); this.berryMesh.instanceMatrix.needsUpdate = true;
    }
  }
  rockColor(n) { return C_SRGB(n.type === 'iron' ? (n.id % 2 ? 0x8a5040 : 0x7a4436) : (n.id % 3 ? 0x8f8c86 : 0x7d7a74)); }
  shake(id, from) { this.shakes.set(id, 0); if (from) this.lastChop.set(id, from); }
  // devrilen ağaç: yerinde bir kopya oluşturulup yer çekimiyle yatırılır, sonra toprağa gömülür
  fell(n, kind) {
    const g = new THREE.Group(), y = this.w.heightAt(n.x, n.z) - 0.05;
    const col = new THREE.Color(kind === 'pine' ? (this.season === 3 ? 0xc8d4d8 : 0x2f5a32) : [0x4f8a34, 0x3f7a2a, 0xc8742a, 0x8a7a6a][this.season]);
    const fm = new THREE.MeshStandardMaterial({ color: col, roughness: 0.85, flatShading: true, transparent: true }), tm = new THREE.MeshStandardMaterial({ color: 0x5a3d24, roughness: 0.9, flatShading: true, transparent: true });
    const fo = new THREE.Mesh(kind === 'pine' ? this.geo.pine : this.geo.oak, fm), tr = new THREE.Mesh(this.geo.trunk, tm); tr.scale.set(1, kind === 'pine' ? 1.3 : 1.7, 1);
    fo.castShadow = tr.castShadow = true; g.add(fo, tr); g.scale.setScalar(n.scale); g.position.set(n.x, y + 0.35 * n.scale, n.z); g.rotation.y = n.rot;
    // devrilme yönü: kesenin tersi (yoksa rastgele) + küçük sapma
    const c = this.lastChop.get(n.id), dir = c ? Math.atan2(n.x - c.x, n.z - c.z) + (Math.random() - 0.5) * 0.5 : Math.random() * Math.PI * 2; this.lastChop.delete(n.id);
    this.scene.add(g);
    const Lh = (kind === 'pine' ? 4.2 : 3.6) * n.scale;
    this.falling.push({ g, t: 0, dir, mats: [fm, tm], x: n.x, z: n.z, hit: 0, th: 0.025, w: 0, L: Lh, rot: n.rot, kind, settled: false, cracked: false });
    this.events.push({ type: 'creak', x: n.x, z: n.z, y: y + 2 });
  }
  update(engine, t, now, dt = 0.016) {
    const W = this.w; this.ready = true;
    for (const [id, tt] of this.shakes) { const nt = tt + dt; const n = W.nodes[id]; if (nt > 0.9 || !n) { this.shakes.delete(id); if (n) this.updateNode(n); continue; } this.shakes.set(id, nt); this.updateNode(n, Math.sin(nt * 32) * 0.06 * Math.exp(-nt * 4.5)); }
    this.fallImpacts.length = 0;
    this.events.length = 0;
    for (const F of this.falling) { // pivot dinamiği: θ'' = (3g / 2L)·sin θ; yere çarpınca seker
      F.t += dt; const g = F.g, lim = Math.PI / 2 - 0.06;
      if (!F.settled) {
        const n = Math.max(1, Math.ceil(dt / (1 / 120))), h = dt / n;
        for (let i = 0; i < n; i++) { F.w += (1.5 * 9.8 / F.L) * Math.sin(F.th) * h; F.th += F.w * h; if (F.th >= lim && F.w > 0) { F.th = lim; const v = F.w * F.L; if (F.hit < 2 && v > 1) { const r = F.L * 0.65; this.fallImpacts.push({ x: F.x + Math.sin(F.dir) * r, z: F.z + Math.cos(F.dir) * r, dir: F.dir, kind: F.kind, v, first: F.hit === 0, L: F.L }); } F.hit++; F.w = -F.w * 0.22; if (Math.abs(F.w) < 0.25) { F.settled = true; F.w = 0; } } }
        if (!F.cracked && F.th > 0.12) { F.cracked = true; this.events.push({ type: 'crack', x: F.x, z: F.z, y: g.position.y + 1.5 }); }
      }
      _v.set(Math.cos(F.dir), 0, -Math.sin(F.dir)); _q.setFromAxisAngle(_v, F.th); g.quaternion.copy(_q).multiply(_q2.setFromAxisAngle(_up, F.rot));
      if (F.t > 7) { g.position.y -= dt * 0.4; for (const m of F.mats) m.opacity = Math.max(0, 1 - (F.t - 7) / 2); }
    }
    this.falling = this.falling.filter(F => { if (F.t > 9) { this.scene.remove(F.g); for (const m of F.mats) m.dispose(); return false; } return true; });
    if (engine.season !== this.season) { this.recolor(engine.season); for (const n of this.trees) this.updateNode(n); }
    if (W.changedNodes.size) { for (const id of W.changedNodes) this.updateNode(W.nodes[id]); W.changedNodes.clear(); }
    if (W.navVersion !== this.nv && now - (this.lastGrass || 0) > 2) { this.nv = W.navVersion; this.lastGrass = now; this.placeGrass(); }
  }
}
