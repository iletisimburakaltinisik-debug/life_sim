// =====================================================================
// ÖLÜLER: sokaktaki cesetler (çürüdükçe kararır, sinek bulutu) ve
// Cenaze Evi mezarlıklarındaki mezar taşları / ork höyükleri
// =====================================================================
import * as THREE from 'three';
import { GRAVE_SLOTS } from '../sim/health.js';
import { C_SRGB, _m4, _q, _e, _v, _s, mergeParts, trs, ZERO_M } from './materials.js';

const MAXC = 160, MAXG = 400;
export class DeadView {
  constructor(scene) {
    const body = mergeParts([[new THREE.BoxGeometry(0.5, 0.26, 1.3), trs(0, 0.13, 0)], [new THREE.IcosahedronGeometry(0.19, 0), trs(0, 0.17, 0.78)]]);
    this.corpse = new THREE.InstancedMesh(body, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true }), MAXC);
    this.corpse.castShadow = true; this.corpse.frustumCulled = false; this.corpse.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(this.corpse);
    const stone = mergeParts([[new THREE.BoxGeometry(0.55, 0.75, 0.14), trs(0, 0.37, -0.55)], [new THREE.CylinderGeometry(0.275, 0.275, 0.14, 10, 1, false, 0, Math.PI), trs(0, 0.75, -0.55, Math.PI / 2, 0, Math.PI / 2)], [new THREE.BoxGeometry(0.65, 0.16, 1.25), trs(0, 0.08, 0.1)]]);
    const cairn = mergeParts([[new THREE.DodecahedronGeometry(0.32, 0), trs(0, 0.2, 0)], [new THREE.DodecahedronGeometry(0.24, 0), trs(0.12, 0.45, 0.05)], [new THREE.DodecahedronGeometry(0.17, 0), trs(-0.05, 0.65, -0.02)], [new THREE.CylinderGeometry(0.03, 0.03, 1.3, 4), trs(0, 0.65, -0.35)]]);
    const mk = (g, col) => { const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: col, roughness: 0.9, flatShading: true }), MAXG); m.castShadow = true; m.receiveShadow = true; m.count = 0; scene.add(m); return m; };
    this.stones = mk(stone, 0x8d8a84); this.cairns = mk(cairn, 0x6e665c);
    this.graveKey = '';
    this.col = new THREE.Color();
  }
  update(engine, views, dying) {
    const H = engine.health, W = engine.world; let n = 0;
    for (const c of H.corpses) {
      if (c.carriedBy != null || n >= MAXC || (dying && dying.has(c.simId))) continue; // düşüş animasyonu sürerken gizli
      const r = H.rot(c);
      this.col.setHex(c.faction === 'orc' ? 0x6a7a4a : 0xcfc6b0).lerp(C_SRGB(0x3a3a26), r * 0.8);
      this.corpse.setColorAt(n, this.col);
      _m4.compose(_v.set(c.x, W.groundAt(c.x, c.z) + 0.02, c.z), _q.setFromEuler(_e.set(0, c.heading, 0)), _s.setScalar(c.look?.orc ? 1.15 : 1));
      this.corpse.setMatrixAt(n++, _m4);
    }
    this.corpse.count = n; this.corpse.instanceMatrix.needsUpdate = true; if (this.corpse.instanceColor) this.corpse.instanceColor.needsUpdate = true;
    // mezarlar yalnızca sayı değişince yeniden kurulur
    let key = ''; for (const v of views.values()) if (v.b.kind === 'undertaker') key += v.b.id + ':' + v.b.graves.length + ':' + v.b.state + ',';
    if (key === this.graveKey) return; this.graveKey = key;
    let ns = 0, nc = 0;
    for (const v of views.values()) {
      const b = v.b; if (b.kind !== 'undertaker' || b.state === 'construction') continue;
      const seen = new Set();
      for (let i = b.graves.length - 1; i >= 0; i--) { // her mezar yerinde en son gömülen görünür
        const g = b.graves[i]; if (seen.has(g.slot)) continue; seen.add(g.slot);
        const sl = GRAVE_SLOTS[g.slot], p = b.toWorld(sl[0], sl[1]), y = W.heightAt(p.x, p.z);
        _m4.compose(_v.set(p.x, y, p.z), _q.setFromEuler(_e.set(0, b.rot * Math.PI / 2 + Math.PI, (g.slot % 3 - 1) * 0.04)), _s.setScalar(1));
        if (g.faction === 'orc') { if (nc < MAXG) this.cairns.setMatrixAt(nc++, _m4); } else if (ns < MAXG) this.stones.setMatrixAt(ns++, _m4);
      }
    }
    this.stones.count = ns; this.cairns.count = nc; this.stones.instanceMatrix.needsUpdate = true; this.cairns.instanceMatrix.needsUpdate = true;
  }
}
export { ZERO_M };
