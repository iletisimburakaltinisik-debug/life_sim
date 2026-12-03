// =====================================================================
// KARAKTERLER & ANİMASYON YÖNETİCİSİ (instanced uzuvlar, harmanlanmış pozlar)
// =====================================================================
import * as THREE from 'three';
import { MAX_SIMS, GOODS, lerp, alignOf } from '../core/constants.js';
import { BRAINS } from '../ai/brains.js';
import { C_SRGB, _m4, _q, _e, _v, _s, mergeParts, trs, ZERO_M } from './materials.js';

export const SKIN = [0xf1c9a5, 0xe0ac84, 0xc68c62, 0x9a6440, 0x6e4528];
export const SHIRT = [0x7a2e2e, 0x2e4a7a, 0x4a6a2e, 0x8a6a2a, 0x5a3a6a, 0x6a6a6a, 0xa05a2a, 0x2e6a6a, 0x8a2e5a, 0x3e3a2a, 0xb08a4a, 0x4a2e1e];
const PANTS = [0x3a2e22, 0x2e2e36, 0x4a3a28, 0x22303a, 0x504030, 0x303022];
const HAIR = [0x2a1a10, 0x5a3a1a, 0x8a6a3a, 0xc0a060, 0x7a7a7a];
const TOOL_OF = { mine: 'pick', chop: 'axe', farm: 'hoe', hammer: 'hammer', build: 'hammer', dig: 'shovel' };
const TOOL_HEAD = { pick: [0.62, 0.07, 0.07], axe: [0.05, 0.24, 0.2], hoe: [0.05, 0.05, 0.28], hammer: [0.2, 0.12, 0.12], shovel: [0.26, 0.32, 0.04], cane: [0.06, 0.06, 0.06], sword: [0.05, 1.0, 0.13], cleaver: [0.07, 0.42, 0.46] };
const TOOL_COL = { sword: 0xc8ccd4, cleaver: 0x3a3632, shovel: 0x6a6460, cane: 0x5a3e26 };
export const ORC_SKIN = [0x5f7d3a, 0x4f6b30, 0x6e8a45, 0x3f5a2a, 0x7a8f4a];
const ORC_SHIRT = [0x3a2a1e, 0x4a3020, 0x2e2a26, 0x5a2a1e, 0x3e3a2a, 0x4a4030, 0x2a2420, 0x50301a, 0x3a3020, 0x2e261e, 0x5a4026, 0x402818];
export const AnimationManager = {
  keys: ['aL', 'aR', 'aLz', 'aRz', 'lL', 'lR', 'tor', 'head', 'headYaw', 'bob', 'lie', 'sit', 'yaw'],
  pose(anim, ph, t, seed = 0) {
    const S = Math.sin;
    const breath = S(t * 1.6 + seed) * 0.02;
    const p = { aL: 0.05 * S(t * 1.3 + seed), aR: -0.05 * S(t * 1.3 + seed), aLz: 0.08, aRz: -0.08, lL: 0, lR: 0, tor: breath, head: 0, headYaw: S(t * 0.37 + seed * 3) * 0.35 * Math.max(0, S(t * 0.13 + seed)), bob: 0, lie: 0, sit: 0, yaw: 0 };
    switch (anim) {
      case 'walk': p.lL = S(ph) * 0.62; p.lR = -p.lL; p.aL = -p.lL * 0.75; p.aR = -p.lR * 0.75; p.bob = Math.abs(S(ph)) * 0.05; p.tor = 0.06; p.yaw = S(ph) * 0.06; p.headYaw *= 0.4; break;
      case 'run': p.lL = S(ph) * 0.95; p.lR = -p.lL; p.aL = -p.lL * 1.1; p.aR = -p.lR * 1.1; p.bob = Math.abs(S(ph)) * 0.1; p.tor = 0.22; p.aLz = 0.2; p.aRz = -0.2; p.yaw = S(ph) * 0.1; p.headYaw = 0; break;
      case 'sneak': p.lL = S(ph) * 0.4; p.lR = -p.lL; p.aL = -0.7 - p.lL * 0.3; p.aR = -0.7 + p.lL * 0.3; p.bob = -0.14 + Math.abs(S(ph)) * 0.03; p.tor = 0.42; p.head = -0.25; p.headYaw = S(t * 1.7) * 0.5; break;
      case 'carry': p.lL = S(ph) * 0.5; p.lR = -p.lL; p.aL = -1.15; p.aR = -1.15; p.aLz = 0.18; p.aRz = -0.18; p.bob = Math.abs(S(ph)) * 0.04; p.tor = -0.05; p.headYaw = 0; break;
      case 'mine': { const s = S(t * 4.2) * 0.5 + 0.5; p.aL = p.aR = -2.7 + s * 2.1; p.aLz = 0.1; p.aRz = -0.1; p.tor = 0.08 + s * 0.3; p.lL = -0.15; p.lR = 0.2; p.headYaw = 0; break; }
      case 'chop': { const s = S(t * 4.0) * 0.5 + 0.5; p.aR = -1.9 + s * 1.2; p.aL = -1.7 + s * 1.1; p.aLz = 0.35 - s * 0.3; p.aRz = 0.25 - s * 0.5; p.tor = 0.12 + s * 0.15; p.yaw = 0.4 - s * 0.8; p.lL = -0.2; p.lR = 0.15; p.headYaw = 0; break; }
      case 'farm': { const s = S(t * 3.0) * 0.5 + 0.5; p.aL = p.aR = -1.5 + s * 0.9; p.tor = 0.32 + s * 0.12; p.head = -0.2; p.lL = -0.25; p.lR = 0.25; p.headYaw = 0; break; }
      case 'hammer': { const s = Math.pow(S(t * 6.5) * 0.5 + 0.5, 2); p.aR = -2.2 + s * 1.5; p.aL = -0.7; p.aLz = 0.25; p.tor = 0.18; p.head = -0.15; p.headYaw = 0; break; }
      case 'build': { const s = S(t * 6) * 0.5 + 0.5; p.aR = -2.0 + s * 1.3; p.aL = -1.3 + Math.cos(t * 3) * 0.3; p.tor = 0.22; p.lL = -0.35; p.lR = 0.3; p.bob = -0.05; p.headYaw = 0; break; }
      case 'buy': p.aR = -1.25 + S(t * 2.4) * 0.15; p.head = S(t * 3) * 0.12; p.aLz = 0.12; break;
      case 'sell': p.aR = -1.1 + S(t * 2.2) * 0.25; p.aL = -0.9 + Math.cos(t * 2.0) * 0.25; p.aLz = 0.2; p.aRz = -0.2; p.head = S(t * 1.5) * 0.1; break;
      case 'eat': p.aR = -2.35 + S(t * 4) * 0.25; p.aRz = 0.25; p.head = 0.12 + S(t * 4) * 0.05; p.aL = -0.4; p.headYaw = 0; break;
      case 'talk': p.aR = -0.6 + S(t * 2.3) * 0.45; p.aL = -0.3 + S(t * 1.7 + 1) * 0.3; p.aLz = 0.15 + S(t * 1.1) * 0.1; p.aRz = -0.2 - S(t * 1.3) * 0.15; p.head = S(t * 1.3) * 0.15; p.headYaw = S(t * 0.9) * 0.2; break;
      case 'give': p.aL = p.aR = -1.25 + S(t * 2) * 0.08; p.aLz = 0.05; p.aRz = -0.05; p.tor = 0.18 + S(t * 1.5) * 0.04; p.head = -0.15 + S(t * 2.5) * 0.08; p.headYaw = 0; break;
      case 'steal': { const s = S(t * 7) * 0.5 + 0.5; p.aR = -1.35 + s * 0.35; p.aL = -0.4; p.aLz = 0.3; p.tor = 0.35; p.bob = -0.12; p.lL = -0.3; p.lR = 0.25; p.head = -0.1; p.headYaw = S(t * 2.1) * 0.55; break; }
      case 'fight': { const a = S(t * 9), b = S(t * 9 + Math.PI); p.aL = -1.5 - Math.max(0, a) * 0.6; p.aR = -1.5 - Math.max(0, b) * 0.6; p.aLz = 0.35; p.aRz = -0.35; p.tor = 0.2; p.yaw = a * 0.25; p.lL = -0.35; p.lR = 0.35; p.bob = Math.abs(a) * 0.04; p.headYaw = 0; break; }
      case 'hurt': p.aL = p.aR = -2.1; p.aLz = 0.6; p.aRz = -0.6; p.tor = -0.22 + S(t * 11) * 0.05; p.head = -0.25; p.lL = 0.2; p.lR = -0.2; p.headYaw = 0; break;
      case 'jailed': p.aL = p.aR = -1.45; p.aLz = 0.55; p.aRz = -0.55; p.tor = 0.75 + S(t * 0.8) * 0.04; p.head = -0.35 + S(t * 0.6) * 0.1; p.lL = -0.25; p.lR = 0.2; p.bob = -0.18; p.headYaw = 0; break;
      case 'sleep': p.lie = 1; p.aL = 0; p.aR = 0; p.aLz = 0.15; p.aRz = -0.15; p.tor = breath * 2; p.headYaw = 0; break;
      case 'attack': { const c = (t * 2.2) % 1, sw = c < 0.35 ? c / 0.35 : 1 - (c - 0.35) / 0.65, hit = Math.pow(sw, 3); p.aR = -2.8 + hit * 2.6; p.aRz = -0.25 + hit * 0.2; p.aL = -1.2; p.aLz = 0.5; p.tor = 0.05 + hit * 0.35; p.yaw = 0.35 - hit * 0.6; p.lL = -0.45; p.lR = 0.4; p.bob = -0.06; p.headYaw = 0; p.head = -0.08; break; }
      case 'dig': { const c = S(t * 3.2) * 0.5 + 0.5; p.aR = -0.9 - c * 0.9; p.aL = -1.1 - c * 0.7; p.aLz = 0.2; p.tor = 0.25 + c * 0.35; p.lL = -0.3; p.lR = 0.35; p.bob = -0.04 - c * 0.05; p.head = -0.2; p.headYaw = 0; break; }
      case 'cheer': { const c = Math.abs(S(t * 5)); p.aL = -2.9 + c * 0.3; p.aR = -2.9 + c * 0.3; p.aLz = 0.35; p.aRz = -0.35; p.bob = c * 0.12; p.head = 0.25; p.headYaw = 0; break; }
      case 'sick': p.tor = 0.35 + S(t * 0.9) * 0.05; p.head = -0.35; p.aL = -0.55; p.aR = -0.6 + Math.max(0, S(t * 1.7)) * 0.9; p.aLz = 0.2; p.aRz = -0.3; p.bob = -0.08 + Math.max(0, S(t * 3.4)) * 0.03; p.headYaw = 0; break;
      case 'limp': { const a = S(ph); p.lL = a * 0.5; p.lR = -a * 0.25; p.aL = -p.lL * 0.4; p.aR = 0.1; p.bob = Math.max(0, a) * 0.09 - 0.03; p.tor = 0.18; p.yaw = a * 0.12; p.headYaw = 0; break; }
      case 'play': { const c = t * 3.1 + seed; p.bob = Math.abs(S(c * 2)) * 0.18; p.aL = -2.6 + S(c) * 0.6; p.aR = -2.6 - S(c) * 0.6; p.aLz = 0.5; p.aRz = -0.5; p.lL = S(c * 2) * 0.5; p.lR = -p.lL; p.yaw = S(c * 0.5) * 0.6; p.head = 0.15; p.headYaw = 0; break; }
      case 'rest': p.sit = 1; p.lL = -1.45; p.lR = -1.45; p.aL = -0.5; p.aR = -0.5; p.tor = -0.08 + breath; break;
    }
    return p;
  },
};
export class CharacterView {
  constructor(scene) {
    const H = 0.8;
    const torso = mergeParts([[new THREE.CylinderGeometry(0.25, 0.22, 0.62, 7), trs(0, 0.31, 0)], [new THREE.CylinderGeometry(0.27, 0.32, 0.26, 7), trs(0, 0.02, 0)], [new THREE.CylinderGeometry(0.12, 0.12, 0.08, 6), trs(0, 0.64, 0)]]);
    const head = new THREE.IcosahedronGeometry(0.17, 1);
    const arm = new THREE.BoxGeometry(0.12, 0.56, 0.13); arm.translate(0, -0.28, 0);
    const hand = new THREE.IcosahedronGeometry(0.068, 0); hand.translate(0, -0.6, 0);
    const leg = new THREE.BoxGeometry(0.15, 0.72, 0.16); leg.translate(0, -0.36, 0);
    const foot = new THREE.BoxGeometry(0.16, 0.09, 0.27); foot.translate(0, -0.76, 0.05);
    const hat = mergeParts([[new THREE.CylinderGeometry(0.3, 0.3, 0.03, 10), trs(0, 0.1, 0)], [new THREE.ConeGeometry(0.17, 0.26, 8), trs(0, 0.23, 0)]]);
    const hair = new THREE.SphereGeometry(0.185, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.62); hair.translate(0, 0.015, -0.01);
    const handle = new THREE.CylinderGeometry(0.025, 0.025, 0.85, 5); handle.translate(0, 0.38, 0);
    const toolHead = new THREE.BoxGeometry(1, 1, 1);
    const crate = new THREE.BoxGeometry(0.46, 0.38, 0.38);
    const body = mergeParts([[new THREE.BoxGeometry(0.42, 0.32, 1.25), trs(0, 0, 0)], [new THREE.IcosahedronGeometry(0.17, 0), trs(0, 0.05, 0.7)]]);
    const tusk = mergeParts([[new THREE.ConeGeometry(0.025, 0.11, 4), trs(0.07, -0.06, 0.14, -0.4, 0, 0.2)], [new THREE.ConeGeometry(0.025, 0.11, 4), trs(-0.07, -0.06, 0.14, -0.4, 0, -0.2)]]);
    const skirt = new THREE.CylinderGeometry(0.26, 0.42, 0.62, 9, 1, true); skirt.translate(0, -0.25, 0);
    const belly = new THREE.IcosahedronGeometry(0.2, 1); belly.translate(0, 0.25, 0.17);
    const shield = new THREE.CylinderGeometry(0.3, 0.3, 0.05, 10); shield.rotateZ(Math.PI / 2); shield.translate(-0.08, -0.38, 0.05);
    const mat = () => new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, flatShading: true });
    const mk = (g, count = MAX_SIMS) => { const m = new THREE.InstancedMesh(g, mat(), count); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.castShadow = true; m.receiveShadow = false; m.frustumCulled = false; scene.add(m); return m; };
    this.M = { torso: mk(torso), head: mk(head), armL: mk(arm), armR: mk(arm), handL: mk(hand), handR: mk(hand), legL: mk(leg), legR: mk(leg), footL: mk(foot), footR: mk(foot), hat: mk(hat), hair: mk(hair), handle: mk(handle), toolHead: mk(toolHead), crate: mk(crate), body: mk(body), tusk: mk(tusk), shield: mk(shield), skirt: mk(skirt), belly: mk(belly) };
    this.M.handle.material.color.set(0x6b4a2a); this.M.toolHead.material.color.set(0x5a5f66); this.M.toolHead.material.metalness = 0.5;
    for (const k in this.M) { const m = this.M[k]; m.count = MAX_SIMS; for (let i = 0; i < MAX_SIMS; i++) m.setMatrixAt(i, ZERO_M); }
    // ahlak halkası: her Sim'in altında hizalamasına göre renklenen halka (M tuşu)
    const ringG = new THREE.RingGeometry(0.42, 0.62, 28); ringG.rotateX(-Math.PI / 2);
    this.aura = new THREE.InstancedMesh(ringG, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false }), MAX_SIMS);
    this.aura.frustumCulled = false; this.aura.renderOrder = 2; this.aura.visible = false; this.aura.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < MAX_SIMS; i++) { this.aura.setMatrixAt(i, ZERO_M); this.aura.setColorAt(i, C_SRGB(0xffffff)); }
    scene.add(this.aura); this.showAura = false; this.auraMode = 'moral';
    this.H = H; this.slots = new Map(); this.slotSim = new Array(MAX_SIMS).fill(null); this.free = []; for (let i = MAX_SIMS - 1; i >= 0; i--) this.free.push(i);
    this.rs = new Map(); this.tmp = { root: new THREE.Matrix4(), tor: new THREE.Matrix4(), a: new THREE.Matrix4(), b: new THREE.Matrix4(), c: new THREE.Matrix4() };
  }
  assign(s) {
    const slot = this.free.pop(); this.slots.set(s.id, slot); this.slotSim[slot] = s.id;
    const L = s.look, M = this.M;
    const skin = C_SRGB(L.orc ? ORC_SKIN[L.skin] : SKIN[L.skin]), shirt = C_SRGB(L.orc ? ORC_SHIRT[L.shirt] : SHIRT[L.shirt]), pants = C_SRGB(PANTS[L.pants]), hairC = C_SRGB(HAIR[L.hair]);
    M.torso.setColorAt(slot, shirt); M.armL.setColorAt(slot, shirt); M.armR.setColorAt(slot, shirt);
    M.head.setColorAt(slot, skin); M.handL.setColorAt(slot, skin); M.handR.setColorAt(slot, skin);
    M.legL.setColorAt(slot, pants); M.legR.setColorAt(slot, pants); M.footL.setColorAt(slot, C_SRGB(0x3a2616)); M.footR.setColorAt(slot, C_SRGB(0x3a2616));
    M.hat.setColorAt(slot, C_SRGB(L.hat === 3 ? 0xd6b46a : [0x6a4a2a, 0x3a4a5a, 0x7a2e2e][L.shirt % 3]));
    M.hair.setColorAt(slot, L.hat === 2 ? C_SRGB(SHIRT[(L.shirt + 3) % 12]) : hairC);
    M.handle.setColorAt(slot, C_SRGB(0x6b4a2a)); M.toolHead.setColorAt(slot, C_SRGB(0x5a5f66)); M.crate.setColorAt(slot, C_SRGB(0xa07040)); M.body.setColorAt(slot, C_SRGB(0xcfc6b0)); M.skirt.setColorAt(slot, s.sex === 'f' ? C_SRGB(L.orc ? ORC_SHIRT[(L.shirt + 2) % 12] : SHIRT[(L.shirt + 5) % 12]) : shirt); M.belly.setColorAt(slot, shirt); M.tusk.setColorAt(slot, C_SRGB(0xf0e8d0)); M.shield.setColorAt(slot, C_SRGB(L.orc ? 0x4a2e1e : [0x2e4a7a, 0x7a2e2e, 0xb08a4a][s.id % 3]));
    for (const k in M) if (M[k].instanceColor) M[k].instanceColor.needsUpdate = true;
    const p = AnimationManager.pose('idle', 0, 0);
    this.rs.set(s.id, { x: s.x, z: s.z, heading: s.heading, pose: p, ph: 0, t: s.id * 1.7, crateCol: -1 });
    return slot;
  }
  release(id) { const slot = this.slots.get(id); for (const k in this.M) this.M[k].setMatrixAt(slot, ZERO_M); this.aura.setMatrixAt(slot, ZERO_M); this.slots.delete(id); this.slotSim[slot] = null; this.free.push(slot); this.rs.delete(id); }
  update(engine, alpha, dt, running) {
    const M = this.M, T = this.tmp, W = engine.world;
    const alive = new Set();
    for (const s of engine.sims) {
      alive.add(s.id);
      let slot = this.slots.get(s.id); if (slot === undefined) slot = this.assign(s);
      const st = this.rs.get(s.id);
      if (s.hidden) { for (const k in M) M[k].setMatrixAt(slot, ZERO_M); this.aura.setMatrixAt(slot, ZERO_M); st.x = s.x; st.z = s.z; continue; }
      const x = lerp(s.prevX, s.x, alpha), z = lerp(s.prevZ, s.z, alpha);
      const d = Math.hypot(x - st.x, z - st.z); st.x = x; st.z = z;
      if (running) { st.t += dt; st.ph += d * 2.4; }
      let want = s.face ? Math.atan2(s.face.x - x, s.face.z - z) : s.heading;
      let dh = ((want - st.heading + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
      st.heading += dh * Math.min(1, dt * 10);
      let anim = s.anim; const body = s.carryCorpse != null, carrying = !body && s.carrying();
      if ((anim === 'walk' || anim === 'run') && (carrying || body)) anim = 'carry';
      if (anim === 'walk' && (s.hp < 45 || s.sick > 50)) anim = 'limp';
      if (anim === 'idle' && s.sick > 55) anim = 'sick';
      const combat = s.action === 'raid' || s.action === 'defend';
      if (!running && (anim === 'walk' || anim === 'run' || anim === 'carry' || anim === 'sneak' || anim === 'limp')) anim = 'idle';
      const tp = AnimationManager.pose(anim, st.ph, st.t, s.id * 0.77), p = st.pose, k = 1 - Math.exp(-dt * 9);
      for (const key of AnimationManager.keys) p[key] += (tp[key] - p[key]) * k;
      const hurt = engine.time - (s.hurtT ?? -99) <= 1 ? 1 : 0; // darbe alınca geriye sarsılma
      // hastalık rengi
      const sb = s.sick > 40 ? 1 : 0; if (st.sickB !== sb) { st.sickB = sb; const c = C_SRGB(s.look.orc ? ORC_SKIN[s.look.skin] : SKIN[s.look.skin]); if (sb) c.lerp(C_SRGB(0xa8b890), 0.55); M.head.setColorAt(slot, c); M.handL.setColorAt(slot, c); M.handR.setColorAt(slot, c); M.head.instanceColor.needsUpdate = M.handL.instanceColor.needsUpdate = M.handR.instanceColor.needsUpdate = true; }
      const L = s.look, kid = s.age < 16 ? 0.48 + 0.52 * Math.min(1, s.age / 16) : 1, hgt = L.height * kid, gir = L.girth * (s.age < 16 ? 0.75 + 0.25 * kid : 1), y = W.groundAt(x, z);
      if (s.age >= 62 && !combat) { p.tor += 0.22; p.head -= 0.1; } // yaşlı kamburluğu
      if (this.showAura) {
        const al = this.auraMode === 'brain' ? { key: 'b:' + s.brain, color: (BRAINS[s.brain] || BRAINS.rules).color } : alignOf(s.morality);
        if (st.alignKey !== al.key) { st.alignKey = al.key; this.aura.setColorAt(slot, C_SRGB(al.color)); this.aura.instanceColor.needsUpdate = true; }
        const pulse = 1 + Math.sin(st.t * 3) * 0.06 * (Math.abs(s.morality) / 100);
        this.aura.setMatrixAt(slot, _m4.compose(_v.set(x, y + 0.05, z), _q.identity(), _s.setScalar(pulse * (0.8 + Math.abs(s.morality) / 250))));
      }
      // root: position, heading, lying, scale
      _e.set(-p.lie * Math.PI / 2, st.heading, 0, 'YXZ'); _q.setFromEuler(_e);
      T.root.compose(_v.set(x, y + p.bob + p.lie * 0.18 - p.sit * 0.5 * hgt, z), _q, _s.set(gir, hgt, gir));
      // torso at hip
      T.tor.copy(T.root).multiply(T.a.compose(_v.set(0, this.H, 0), _q.setFromEuler(_e.set(p.tor - hurt * 0.35, p.yaw + hurt * 0.2, 0, 'XYZ')), _s.set(1, 1, 1)));
      M.torso.setMatrixAt(slot, T.tor);
      // kadınlarda uzun etek, erkeklerde kısa tunik eteği; hamilelerde karın
      M.skirt.setMatrixAt(slot, T.c.copy(T.tor).multiply(T.a.compose(_v.set(0, 0.06, 0), _q.setFromEuler(_e.set(-p.tor * 0.6, 0, 0)), _s.set(1, s.sex === 'f' ? 1.05 : 0.55, 1))));
      M.belly.setMatrixAt(slot, s.pregnant ? T.tor : ZERO_M);
      T.b.copy(T.tor).multiply(T.a.compose(_v.set(0, 0.84, 0), _q.setFromEuler(_e.set(p.head, p.headYaw, 0, 'YXZ')), _s.set(1 / gir * 0.95 + 0.05, 1 / hgt * 0.9 + 0.1, 1 / gir * 0.95 + 0.05)));
      M.head.setMatrixAt(slot, T.b);
      M.tusk.setMatrixAt(slot, L.orc ? T.b : ZERO_M);
      const hatOn = !L.orc && (L.hat === 1 || L.hat === 3);
      M.hat.setMatrixAt(slot, hatOn ? T.c.copy(T.b).multiply(T.a.compose(_v.set(0, 0.06, 0), _q.identity(), _s.set(L.hat === 3 ? 1.25 : 0.85, 1, L.hat === 3 ? 1.25 : 0.85))) : ZERO_M);
      M.hair.setMatrixAt(slot, T.c.copy(T.b).multiply(T.a.compose(_v.set(0, L.orc ? 0.05 : 0, L.orc ? -0.03 : 0), _q.identity(), L.orc ? _s.set(0.55, 0.7, 0.75) : _s.setScalar(L.hat === 2 ? 1.12 : 1.0))));
      // arms
      for (const side of [-1, 1]) {
        const ax = side < 0 ? p.aL : p.aR, az = side < 0 ? p.aLz : p.aRz;
        T.a.compose(_v.set(side * 0.31, 0.6, 0), _q.setFromEuler(_e.set(ax, 0, az, 'XYZ')), _s.set(1, 1, 1));
        T.b.copy(T.tor).multiply(T.a);
        (side < 0 ? M.armL : M.armR).setMatrixAt(slot, T.b); (side < 0 ? M.handL : M.handR).setMatrixAt(slot, T.b);
        if (side < 0) M.shield.setMatrixAt(slot, combat && !L.orc ? T.b : ZERO_M);
        if (side > 0) {
          const cane = s.age >= 62 && (anim === 'walk' || anim === 'limp' || anim === 'idle');
          const tool = combat || anim === 'attack' ? (L.orc ? 'cleaver' : 'sword') : cane ? 'cane' : TOOL_OF[anim];
          const tc = TOOL_COL[tool] || 0x5a5f66; if (tool && st.toolCol !== tc) { st.toolCol = tc; M.toolHead.setColorAt(slot, C_SRGB(tc)); M.toolHead.instanceColor.needsUpdate = true; }
          if (tool) {
            T.c.copy(T.b).multiply(T.a.compose(_v.set(0, -0.6, 0), _q.setFromEuler(_e.set(tool === 'cane' ? Math.PI + 0.25 : Math.PI / 2, 0, 0)), _s.set(1, tool === 'cane' ? 1.05 : 1, 1)));
            M.handle.setMatrixAt(slot, T.c);
            const hs = TOOL_HEAD[tool];
            M.toolHead.setMatrixAt(slot, T.b.copy(T.c).multiply(T.a.compose(_v.set(0, 0.8, 0), _q.identity(), _s.set(hs[0], hs[1], hs[2]))));
          } else { M.handle.setMatrixAt(slot, ZERO_M); M.toolHead.setMatrixAt(slot, ZERO_M); }
        }
      }
      // legs
      for (const side of [-1, 1]) {
        T.b.copy(T.root).multiply(T.a.compose(_v.set(side * 0.1, this.H, 0), _q.setFromEuler(_e.set(side < 0 ? p.lL : p.lR, 0, 0)), _s.set(1, 1, 1)));
        (side < 0 ? M.legL : M.legR).setMatrixAt(slot, T.b); (side < 0 ? M.footL : M.footR).setMatrixAt(slot, T.b);
      }
      // carried crate
      const showCrate = carrying && (anim === 'carry' || anim === 'run' || s.moving);
      if (showCrate) {
        M.crate.setMatrixAt(slot, T.b.copy(T.tor).multiply(T.a.compose(_v.set(0, 0.32, 0.36), _q.identity(), _s.set(1, 1, 1))));
        const g = Object.keys(s.carry.items)[0] || (s.inv.wood >= 2 ? 'wood' : s.inv.stone >= 2 ? 'stone' : 'ironOre');
        const ci = GOODS[g] ? GOODS[g].color : 0xa07040;
        if (st.crateCol !== ci) { st.crateCol = ci; M.crate.setColorAt(slot, C_SRGB(ci)); M.crate.instanceColor.needsUpdate = true; }
      } else M.crate.setMatrixAt(slot, ZERO_M);
      M.body.setMatrixAt(slot, body ? T.b.copy(T.tor).multiply(T.a.compose(_v.set(0, 0.25, 0.42), _q.setFromEuler(_e.set(0, Math.PI / 2, 0)), _s.set(1, 1, 1))) : ZERO_M);
    }
    for (const id of [...this.slots.keys()]) if (!alive.has(id)) this.release(id);
    for (const k in M) M[k].instanceMatrix.needsUpdate = true;
    this.aura.visible = this.showAura; if (this.showAura) this.aura.instanceMatrix.needsUpdate = true;
  }
  renderPos(id) { return this.rs.get(id); }
}
