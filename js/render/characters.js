// =====================================================================
// KARAKTERLER — eklemli instanced iskelet (omuz/dirsek, kalça/diz/bilek),
// yüz (göz, kaş, burun, kulak), saç/sakal/şapka/başlık çeşitleri,
// vuruş anına bağlı animasyon döngüleri (odun kesme, kazma, savaş…),
// vuruş olayları (yonga, kıvılcım, ses için) ve ölüm düşüşü.
// =====================================================================
import * as THREE from 'three';
import { MAX_SIMS, GOODS, alignOf } from '../core/constants.js';
import { BRAINS } from '../ai/brains.js';
import { C_SRGB, _m4, _q, _e, _v, _s, mergeParts, trs, ZERO_M } from './materials.js';
import { springK, springStep, damp } from './physics/springs.js';
import { Ragdoll } from './physics/verlet.js';
import { SkinnedBackend, PartsBackend, buildGeoms, BONES, PBONE, PIDX, HAND_REST } from './sim/rig.js';

export const SKIN = [0xf1c9a5, 0xe0ac84, 0xc68c62, 0x9a6440, 0x6e4528];
export const SHIRT = [0x7a2e2e, 0x2e4a7a, 0x4a6a2e, 0x8a6a2a, 0x5a3a6a, 0x6a6a6a, 0xa05a2a, 0x2e6a6a, 0x8a2e5a, 0x3e3a2a, 0xb08a4a, 0x4a2e1e];
const PANTS = [0x3a2e22, 0x2e2e36, 0x4a3a28, 0x22303a, 0x504030, 0x303022];
const HAIR = [0x2a1a10, 0x5a3a1a, 0x8a6a3a, 0xc0a060, 0x7a7a7a];
export const ORC_SKIN = [0x5f7d3a, 0x4f6b30, 0x6e8a45, 0x3f5a2a, 0x7a8f4a];
const ORC_SHIRT = [0x3a2a1e, 0x4a3020, 0x2e2a26, 0x5a2a1e, 0x3e3a2a, 0x4a4030, 0x2a2420, 0x50301a, 0x3a3020, 0x2e261e, 0x5a4026, 0x402818];
const TOOL_OF = { mine: 'pick', chop: 'axe', farm: 'hoe', hammer: 'hammer', build: 'hammer', dig: 'shovel' };
// [başlık ölçeği x,y,z, sap uzunluğu]
const TOOL = { pick: [0.7, 0.08, 0.08, 1.0], axe: [0.05, 0.26, 0.24, 1.05], hoe: [0.05, 0.06, 0.3, 1.1], hammer: [0.22, 0.13, 0.13, 0.6], shovel: [0.26, 0.34, 0.04, 1.1],
  cane: [0.07, 0.07, 0.07, 1.0], sword: [0.05, 1.0, 0.12, 0.25], cleaver: [0.07, 0.48, 0.5, 0.7] };
const TOOL_COL = { sword: 0xc8ccd4, cleaver: 0x3a3632, shovel: 0x6a6460, cane: 0x5a3e26, axe: 0x5c626a, pick: 0x5a5f66, hoe: 0x5a5f66, hammer: 0x4a4e54 };
const H = 0.86; // kalça yüksekliği
const clamp01 = x => x < 0 ? 0 : x > 1 ? 1 : x;
const ease = x => x * x * (3 - 2 * x);
// vuruşlu döngüler: hız (döngü/sn) ve vuruş anı (döngü içi faz)
export const CYCLES = { chop: { r: 0.62, imp: 0.42 }, mine: { r: 0.66, imp: 0.44 }, attack: { r: 1.05, imp: 0.4 }, hammer: { r: 1.0, imp: 0.42 }, build: { r: 0.9, imp: 0.42 }, dig: { r: 0.55, imp: 0.42 }, farm: { r: 0.5, imp: 0.42 } };
// kurulma (yavaş) → vuruş (hızlı) → takip; 1 = tam kurulma, 0 = vuruş anı
function windup(c, imp) { if (c < imp * 0.78) return ease(c / (imp * 0.78)); if (c < imp) return 1 - ease((c - imp * 0.78) / (imp * 0.22)); return Math.max(0, (c - imp) / (1 - imp) - 0.55) * 0.5; }
const mix = (a, b, u) => a + (b - a) * u;

export const AnimationManager = {
  keys: ['aL', 'aR', 'aLz', 'aRz', 'eL', 'eR', 'lL', 'lR', 'kL', 'kR', 'tor', 'head', 'headYaw', 'bob', 'lie', 'sit', 'yaw', 'lean'],
  pose(anim, ph, t, seed = 0, variant = 0, cyc = null) {
    const S = Math.sin, breath = S(t * 1.6 + seed) * 0.02;
    const p = { aL: 0.05 * S(t * 1.3 + seed), aR: -0.05 * S(t * 1.3 + seed), aLz: 0.1, aRz: -0.1, eL: 0.18, eR: 0.18, lL: 0, lR: 0, kL: 0.04, kR: 0.04, tor: breath, head: 0, headYaw: S(t * 0.37 + seed * 3) * 0.35 * Math.max(0, S(t * 0.13 + seed)), bob: 0, lie: 0, sit: 0, yaw: 0, lean: 0 };
    const C = CYCLES[anim]; const c = C ? (cyc != null ? cyc : ((t * C.r + seed * 0.37) % 1 + 1) % 1) : 0, u = C ? windup(c, C.imp) : 0;
    const walkLegs = (amp, knee) => { p.lL = S(ph) * amp; p.lR = -p.lL; p.kL = 0.08 + Math.max(0, S(ph - 1.3)) * knee; p.kR = 0.08 + Math.max(0, S(ph + Math.PI - 1.3)) * knee; };
    switch (anim) {
      case 'walk': walkLegs(0.55, 0.85); p.aL = -p.lL * 0.7; p.aR = -p.lR * 0.7; p.eL = 0.25 + Math.max(0, -S(ph)) * 0.3; p.eR = 0.25 + Math.max(0, S(ph)) * 0.3; p.bob = Math.abs(S(ph)) * 0.045; p.tor = 0.05; p.yaw = S(ph) * 0.07; p.headYaw *= 0.4; break;
      case 'run': walkLegs(0.95, 1.5); p.aL = -p.lL * 1.05; p.aR = -p.lR * 1.05; p.eL = p.eR = 1.25; p.bob = Math.abs(S(ph)) * 0.11; p.tor = 0.28; p.lean = 0.1; p.aLz = 0.15; p.aRz = -0.15; p.yaw = S(ph) * 0.12; p.headYaw = 0; p.head = -0.15; break;
      case 'limp': { walkLegs(0.42, 0.5); p.lR *= 0.5; p.kR = 0.1; p.aL = -p.lL * 0.4; p.aR = 0.1; p.bob = Math.max(0, S(ph)) * 0.09 - 0.03; p.tor = 0.18; p.yaw = S(ph) * 0.14; p.headYaw = 0; break; }
      case 'sneak': walkLegs(0.38, 1.1); p.kL += 0.5; p.kR += 0.5; p.aL = -0.6 - p.lL * 0.3; p.aR = -0.7 + p.lL * 0.3; p.eL = p.eR = 1.1; p.bob = -0.16; p.tor = 0.45; p.head = -0.3; p.headYaw = S(t * 1.7) * 0.5; break;
      case 'carry': walkLegs(0.45, 0.7); p.aL = p.aR = -1.05; p.eL = p.eR = 0.9; p.aLz = 0.25; p.aRz = -0.25; p.bob = Math.abs(S(ph)) * 0.04; p.tor = -0.06; p.headYaw = 0; break;
      case 'chop': { // iki elle balta: geriye kurulma, gövde burgusu, hızlı iniş
        p.aR = mix(-1.2, -2.3, u); p.aL = mix(-1.1, -2.1, u); p.aRz = mix(-0.2, 0.55, u); p.aLz = mix(0.25, 0.95, u); p.eR = mix(0.15, 1.15, u); p.eL = mix(0.2, 1.3, u);
        p.yaw = mix(-0.4, 0.75, u); p.tor = mix(0.32, -0.05, u); p.lL = -0.32; p.lR = 0.35; p.kL = 0.3; p.kR = 0.2; p.bob = -0.04; p.headYaw = 0; p.head = mix(-0.15, 0.05, u); break;
      }
      case 'mine': p.aL = p.aR = mix(-0.85, -2.95, u); p.eL = p.eR = mix(0.1, 0.95, u); p.aLz = 0.12; p.aRz = -0.12; p.tor = mix(0.5, -0.18, u); p.lL = -0.3; p.lR = 0.3; p.kL = p.kR = mix(0.4, 0.15, u); p.bob = mix(-0.08, 0, u); p.headYaw = 0; p.head = -0.15; break;
      case 'attack': // kalkanlı/kalkansız iki farklı hamle: tepeden ve yandan
        if (variant) { p.aR = mix(-1.3, -1.5, u); p.aRz = mix(-1.1, 1.0, u); p.eR = mix(0.15, 1.3, u); p.yaw = mix(-0.6, 0.6, u); }
        else { p.aR = mix(-0.55, -2.85, u); p.eR = mix(0.1, 1.6, u); p.aRz = -0.15; p.yaw = mix(-0.45, 0.4, u); }
        p.aL = -1.25; p.eL = 1.45; p.aLz = 0.55; p.tor = mix(0.38, 0.0, u); p.lL = mix(-0.6, -0.3, u); p.kL = mix(0.55, 0.3, u); p.lR = 0.4; p.kR = 0.35; p.bob = mix(-0.12, -0.05, u); p.headYaw = 0; p.lean = mix(0.12, -0.02, u); break;
      case 'hammer': p.aR = mix(-1.0, -2.45, u); p.eR = mix(0.45, 1.6, u); p.aL = -0.95; p.eL = 0.95; p.aLz = 0.3; p.tor = 0.22; p.head = -0.2; p.headYaw = 0; p.kL = p.kR = 0.15; break;
      case 'build': p.aR = mix(-1.3, -2.3, u); p.eR = mix(0.4, 1.5, u); p.aL = -1.1; p.eL = 0.7; p.tor = 0.3; p.lL = -0.35; p.lR = 0.3; p.kL = 0.45; p.kR = 0.3; p.bob = -0.06; p.headYaw = 0; break;
      case 'dig': case 'farm': p.aR = mix(-1.2, -0.55, u); p.aL = mix(-1.55, -0.95, u); p.eR = mix(0.2, 0.9, u); p.eL = mix(0.3, 1.0, u); p.aLz = 0.2; p.tor = mix(0.6, 0.2, u); p.lL = -0.35; p.lR = 0.3; p.kL = mix(0.55, 0.25, u); p.kR = 0.3; p.bob = mix(-0.08, -0.02, u); p.head = -0.2; p.headYaw = 0; break;
      case 'buy': p.aR = -1.2 + S(t * 2.4) * 0.15; p.eR = 0.9; p.head = S(t * 3) * 0.12; break;
      case 'sell': p.aR = -1.0 + S(t * 2.2) * 0.25; p.aL = -0.8 + Math.cos(t * 2.0) * 0.25; p.eL = p.eR = 0.8; p.aLz = 0.2; p.aRz = -0.2; p.head = S(t * 1.5) * 0.1; break;
      case 'eat': p.aR = -1.1 + S(t * 4) * 0.12; p.eR = 1.9 + S(t * 4) * 0.25; p.aL = -0.5; p.eL = 0.8; p.head = 0.1 + S(t * 4) * 0.06; p.headYaw = 0; break;
      case 'talk': p.aR = -0.5 + S(t * 2.3) * 0.4; p.eR = 0.9 + S(t * 1.9) * 0.4; p.aL = -0.25 + S(t * 1.7 + 1) * 0.25; p.eL = 0.5; p.aLz = 0.15 + S(t * 1.1) * 0.1; p.aRz = -0.2 - S(t * 1.3) * 0.15; p.head = S(t * 1.3) * 0.15; p.headYaw = S(t * 0.9) * 0.2; break;
      case 'give': p.aL = p.aR = -1.2 + S(t * 2) * 0.08; p.eL = p.eR = 0.5; p.tor = 0.2; p.head = -0.15 + S(t * 2.5) * 0.08; p.headYaw = 0; break;
      case 'steal': { const s2 = S(t * 7) * 0.5 + 0.5; p.aR = -1.3 + s2 * 0.35; p.eR = 0.5 + s2 * 0.6; p.aL = -0.4; p.eL = 1.2; p.aLz = 0.3; p.tor = 0.38; p.bob = -0.14; p.lL = -0.3; p.lR = 0.25; p.kL = p.kR = 0.6; p.head = -0.1; p.headYaw = S(t * 2.1) * 0.55; break; }
      case 'fight': { const a = S(t * 9), b = S(t * 9 + Math.PI); p.aL = -1.5 - Math.max(0, a) * 0.4; p.aR = -1.5 - Math.max(0, b) * 0.4; p.eL = 1.6 - Math.max(0, a) * 1.4; p.eR = 1.6 - Math.max(0, b) * 1.4; p.aLz = 0.3; p.aRz = -0.3; p.tor = 0.22; p.yaw = a * 0.25; p.lL = -0.35; p.lR = 0.35; p.kL = p.kR = 0.35; p.bob = -0.06 + Math.abs(a) * 0.04; p.headYaw = 0; break; }
      case 'hurt': p.aL = p.aR = -1.9; p.eL = p.eR = 1.7; p.aLz = 0.6; p.aRz = -0.6; p.tor = -0.25 + S(t * 11) * 0.05; p.head = -0.25; p.lL = 0.2; p.lR = -0.2; p.kL = p.kR = 0.3; p.headYaw = 0; break;
      case 'jailed': p.aL = p.aR = -1.45; p.eL = p.eR = 0.2; p.aLz = 0.55; p.aRz = -0.55; p.tor = 0.8 + S(t * 0.8) * 0.04; p.head = -0.35 + S(t * 0.6) * 0.1; p.lL = -0.25; p.lR = 0.2; p.kL = p.kR = 0.3; p.bob = -0.2; p.headYaw = 0; break;
      case 'cheer': { const a = Math.abs(S(t * 5)); p.aL = p.aR = -2.9 + a * 0.3; p.eL = p.eR = 0.3; p.aLz = 0.35; p.aRz = -0.35; p.bob = a * 0.12; p.kL = p.kR = (1 - a) * 0.4; p.head = 0.25; p.headYaw = 0; break; }
      case 'sick': p.tor = 0.4 + S(t * 0.9) * 0.05; p.head = -0.35; p.aL = -0.6; p.eL = 1.2; p.aR = -0.7 + Math.max(0, S(t * 1.7)) * 0.6; p.eR = 1.6; p.aLz = 0.2; p.aRz = -0.3; p.kL = p.kR = 0.25; p.bob = -0.1 + Math.max(0, S(t * 3.4)) * 0.03; p.headYaw = 0; break;
      case 'play': { const cc = t * 3.1 + seed; p.bob = Math.abs(S(cc * 2)) * 0.18; p.aL = -2.6 + S(cc) * 0.6; p.aR = -2.6 - S(cc) * 0.6; p.eL = p.eR = 0.3; p.aLz = 0.5; p.aRz = -0.5; walkLegs(0.5, 1.0); p.yaw = S(cc * 0.5) * 0.6; p.head = 0.15; p.headYaw = 0; break; }
      case 'sleep': p.lie = 1; p.aL = 0.1; p.aR = 0.1; p.eL = p.eR = 0.4; p.aLz = 0.15; p.aRz = -0.15; p.kL = 0.5; p.kR = 0.2; p.lL = -0.4; p.tor = breath * 2; p.headYaw = 0; break;
      case 'rest': p.sit = 1; p.lL = p.lR = -1.5; p.kL = p.kR = 1.45; p.aL = p.aR = -0.55; p.eL = p.eR = 0.6; p.tor = -0.06 + breath; break;
      case 'wipe': p.aR = -2.35 + S(t * 3.2) * 0.12; p.eR = 2.25; p.aRz = -0.55 + S(t * 3.2) * 0.25; p.aL = -0.2; p.eL = 0.5; p.aLz = 0.45; p.tor = -0.08; p.head = 0.18; p.headYaw = S(t * 1.1) * 0.25; p.lL = -0.12; p.lR = 0.1; break; // alın silme / bele dayanma
      case 'scratch': p.aR = -2.55; p.eR = 2.35 + S(t * 9) * 0.12; p.aRz = -0.35; p.aL = -0.15; p.eL = 0.35; p.head = 0.1 + S(t * 2.1) * 0.06; p.headYaw = S(t * 2.6) * 0.65; p.tor = 0.02; p.yaw = S(t * 1.3) * 0.12; break; // kararsızlık: baş kaşıma, etrafa bakınma
      case 'die': p.lie = 1; p.kL = 0.9; p.kR = 0.4; p.aL = -0.4; p.aR = 0.6; p.aLz = 0.6; p.aRz = -0.9; p.eL = 0.3; p.headYaw = 0; break;
    }
    return { p, c, cycle: C };
  },
};

const STRIDE = { walk: 0.55, run: 0.95, limp: 0.42, sneak: 0.38, carry: 0.45, play: 0.5 }; // bacak salınım genliği → adım boyu
const MOVING = new Set(['walk', 'run', 'carry', 'sneak', 'limp', 'play']);
const TALKY = new Set(['talk', 'give', 'buy', 'sell']);
const wrapA = a => ((a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
const clampV = (v, a, b) => v < a ? a : v > b ? b : v;
// biçim ağırlıkları [kas, kilo, kadın, yaş, gebelik]: meslek becerisi, kilo/açlık, cinsiyet, yaş evresi, gebelik ilerlemesi
export function morphOf(s, e) {
  const L = s.look, age = s.age ?? 30, kid = age < 16, sk = s.skills || {};
  const work = Math.max(sk.mining || 0, sk.woodcutting || 0, sk.smithing || 0, sk.construction || 0) / 2.6;
  const muscle = kid ? 0 : clampV(L.orc ? 0.85 + work * 0.3 : work * 0.75 + (s.sex === 'm' ? 0.18 : 0) - (age > 60 ? 0.25 : 0), 0, 1.15);
  const starve = s.hunger != null && s.hunger < 25 ? (25 - s.hunger) / 25 * 0.5 + Math.min(0.4, (s.starveMin || 0) / 2000) : 0;
  const fat = clampV((L.girth - (L.orc ? 1.25 : 1)) * 4 + (kid ? 0.25 : 0) - starve, -0.6, 1);
  const female = s.sex === 'f' ? (kid ? clampV((age - 9) / 7, 0, 1) : L.orc ? 0.75 : 1) : 0;
  const ageW = age >= 50 ? Math.min(1, (age - 50) / 25) : age < 12 ? -(1 - age / 12) * 0.8 : 0;
  let preg = 0; if (e && s.pregnantUntil > e.time) { const dur = Math.max(240, e.cfg.life.daysPerYear * 1440 * 0.4); preg = clampV(1 - (s.pregnantUntil - e.time) / dur, 0.1, 1); }
  else if (!e && s.pregnant) preg = 0.7;
  return [muscle, fat, female, ageW, preg];
}
// el pozları (parmak kıvrılması, radyan): [başparmak, işaret, diğer parmaklar]
const GRIP = [0.95, 1.55, 1.65], FIST = [1.1, 1.9, 1.95], RELAX = [0.3, 0.38, 0.52], POINT = [0.9, 0.08, 1.6], CARRY = [0.8, 1.15, 1.25], LIMP = [0.5, 0.75, 0.95];
export function sizeOf(s) { const L = s.look, kid = s.age < 16 ? 0.48 + 0.52 * Math.min(1, s.age / 16) : 1; return { kid, hgt: L.height * kid, gir: L.girth * (s.age < 16 ? 0.75 + 0.25 * kid : 1) }; }
const _X = new THREE.Vector3(), _Y = new THREE.Vector3(), _Z = new THREE.Vector3(), _t1 = new THREE.Vector3(), _t2 = new THREE.Vector3(), _ra = [0, 0, 0];

export class CharacterView {
  constructor(scene, opts = {}) {
    // çizim yolu: iskeletli tek ağ (WebGL2) ya da eski parçalı model (WebGPU / yedek)
    const skinned = opts.model !== 'parts' && opts.webgl2 !== false;
    this.T = { root: new THREE.Matrix4(), hips: new THREE.Matrix4(), tor: new THREE.Matrix4(), head: new THREE.Matrix4(), a: new THREE.Matrix4(), b: new THREE.Matrix4(), c: new THREE.Matrix4(), d: new THREE.Matrix4() };
    this.B = skinned ? new SkinnedBackend(scene, this.bindPose()) : new PartsBackend(scene, buildGeoms(0));
    this.M = this.B.M || null; // yalnızca parçalı yolda
    this.lodR = opts.lod || [65, 150]; // LOD0 / LOD1 sınırları (kameraya uzaklık, m)
    // ahlak / beyin halkası
    const ringG = new THREE.RingGeometry(0.42, 0.62, 28); ringG.rotateX(-Math.PI / 2);
    this.aura = new THREE.InstancedMesh(ringG, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false }), MAX_SIMS);
    this.aura.frustumCulled = false; this.aura.renderOrder = 2; this.aura.visible = false; this.aura.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < MAX_SIMS; i++) { this.aura.setMatrixAt(i, ZERO_M); this.aura.setColorAt(i, C_SRGB(0xffffff)); }
    scene.add(this.aura); this.showAura = false; this.auraMode = 'moral';
    this.slots = new Map(); this.slotSim = new Array(MAX_SIMS).fill(null); this.free = []; for (let i = MAX_SIMS - 1; i >= 0; i--) this.free.push(i);
    this.rs = new Map(); this.dying = new Map(); this.impacts = [];
  }
  color(slot, part, hex) { this.B.color(slot, part, typeof hex === 'number' ? C_SRGB(hex) : hex); }
  // dinlenme pozu (bağlama): nötr bir Sim draw() ile çizilir, her kemiğin matrisi yakalanır.
  // Beden geometrisi bu pozda yazıldığından deri matrisi = güncel × bağlama⁻¹ (animasyon kodu değişmez).
  bindPose() {
    const mats = [], prev = this.B;
    this.B = { set: (slot, k, m) => { if (m !== ZERO_M) mats[PBONE[PIDX[k]]] = m.clone(); }, color() { }, hide() { }, lod() { } };
    const s = { id: 0, sex: 'f', age: 30, look: { orc: false, height: 1, girth: 1, hat: 1 }, pregnant: false };
    const st = { look: { long: true, hat: true, hood: false, beard: true, bald: false, variant: 0, vigor: 1 }, heading: 0, crateCol: -1 }, p = {};
    for (const k of AnimationManager.keys) p[k] = 0;
    this.draw(0, s, st, 0, 0, 0, p, 'idle', { hurt: 0, elder: false, shield: true, tool: null, crate: 0, body: false, bind: true });
    this.B = prev;
    for (const k of ['handle', 'toolHead', 'crate', 'body', 'baby']) mats[BONES.indexOf(k)] = null; // sahne nesneleri yerel uzayda yazılır
    return mats;
  }
  assign(s) {
    const slot = this.free.pop(); this.slots.set(s.id, slot); this.slotSim[slot] = s.id;
    const L = s.look, orc = L.orc, col = (k, c) => this.B.color(slot, k, c);
    const skin = C_SRGB(orc ? ORC_SKIN[L.skin] : SKIN[L.skin]), shirt = C_SRGB(orc ? ORC_SHIRT[L.shirt] : SHIRT[L.shirt]), pants = C_SRGB(PANTS[L.pants]), hairC = C_SRGB(orc ? 0x1a1410 : HAIR[L.hair]);
    for (const k of ['torso', 'upperL', 'upperR']) col(k, shirt);
    for (const k of ['foreL', 'foreR']) col(k, s.sex === 'f' || (s.id % 3) ? shirt : skin); // kısa kollu tunikler
    for (const k of ['head', 'neck', 'handL', 'handR']) col(k, skin);
    for (const k of ['hips', 'thighL', 'thighR', 'shinL', 'shinR']) col(k, pants);
    this.color(slot, 'footL', 0x3a2616); this.color(slot, 'footR', 0x3a2616); this.color(slot, 'belt', 0x2e1e12);
    for (const k of ['headOrc', 'bareL', 'bareR']) col(k, skin); this.color(slot, 'baby', 0xd9cfb4); col('babyHead', skin);
    this.color(slot, 'eyes', orc ? 0x6a1a0a : 0x1a1410);
    for (const k of ['hairCap', 'hairLong', 'beard']) col(k, hairC);
    this.color(slot, 'hat', L.hat === 3 ? 0xc8a860 : [0x6a4a2a, 0x3a4a5a, 0x7a2e2e][L.shirt % 3]);
    this.color(slot, 'hood', orc ? 0x2a2018 : [0x5a4a3a, 0x3a4a3a, 0x4a3a4a][L.pants % 3]);
    this.color(slot, 'handle', 0x6b4a2a); this.color(slot, 'toolHead', 0x5a5f66); this.color(slot, 'crate', 0xa07040); this.color(slot, 'body', 0xcfc6b0); this.color(slot, 'tusk', 0xf0e8d0); this.color(slot, 'tuskBig', 0xe8dcc0); this.color(slot, 'tuskBroken', 0xe0d4b4);
    this.color(slot, 'shield', orc ? 0x4a2e1e : [0x2e4a7a, 0x7a2e2e, 0xb08a4a][s.id % 3]);
    col('skirt', s.sex === 'f' ? C_SRGB(orc ? ORC_SHIRT[(L.shirt + 2) % 12] : SHIRT[(L.shirt + 5) % 12]) : shirt); col('belly', shirt);
    // görünüş çeşidi: saç (kısa/uzun/kel), sakal, başlık
    const r = (s.id * 2654435761 >>> 0) % 1000 / 1000;
    const look = { long: s.sex === 'f' ? r < 0.8 : r < 0.12, bald: s.sex === 'm' && r > 0.88, beard: s.sex === 'm' && !orc ? r > 0.45 : orc && s.sex === 'm' && r > 0.6, hood: L.hat === 4 || (orc && r < 0.3), hat: !orc && (L.hat === 1 || L.hat === 3), variant: s.id % 2, tusk: ['tusk', 'tusk', 'tusk', 'tuskBig', 'tuskBig', 'tuskBroken'][s.id % 6], bareSeed: ((s.id * 7919) >>> 0) % 100 / 100 };
    look.vigor = (orc ? 0.95 : 0.86) + ((s.id * 40503 >>> 0) % 1000) / 1000 * 0.3; // kişiye özgü çalışma temposu
    const p0 = AnimationManager.pose('idle', 0, 0).p, z0 = {}; for (const k of AnimationManager.keys) z0[k] = 0;
    this.rs.set(s.id, { x: s.x, z: s.z, heading: s.heading, pose: p0, pv: z0, tpPrev: { ...p0 }, ph: 0, t: s.id * 1.7, crateCol: -1, look, prevC: 0, prevPh: 0,
      cyc: 0, hold: 0, pause: 0, hes: 0, blockT: 0, kT: 0, lookT: Math.random(), blinkT: Math.random() * 4, blink: 0, offX: 0, offZ: 0, svx: 0, svz: 0,
      hairP: { y: 0, v: 0 }, hairR: { y: 0, v: 0 }, skP: { y: 0, v: 0 }, skR: { y: 0, v: 0 } });
    return slot;
  }
  hideSlot(slot) { this.B.hide(slot); this.aura.setMatrixAt(slot, ZERO_M); }
  release(id) { const slot = this.slots.get(id); this.hideSlot(slot); this.slots.delete(id); this.slotSim[slot] = null; this.free.push(slot); this.rs.delete(id); }
  // tek bir karakterin iskeletini poza göre yerleştirir
  // opts.ik: ayak IK (kalça alçalması, diz/uyluk ek bükümü, ayak eğimi); opts.sec: saç/etek yay açıları; opts.capture: eklem konumlarını yaz (ragdoll için)
  draw(slot, s, st, x, y, z, p, anim, opts) {
    const B = this.B, T = this.T, L = s.look, lk = st.look, ik = opts.ik, sec = opts.sec, J = opts.capture;
    const { hgt, gir } = sizeOf(s);
    const set = (k, m) => B.set(slot, k, m);
    const cap = (i, m, lx = 0, ly = 0, lz = 0) => { if (J) { _t1.set(lx, ly, lz).applyMatrix4(m); J[i] = [_t1.x, _t1.y, _t1.z]; } };
    // kök: konum, yön, yatma, ölçek; oturma/diz bükümüne göre kalça alçalır
    const kneeDrop = (Math.max(p.kL, p.kR) * 0.12 + Math.abs(p.lL + p.lR) * 0.01) * hgt;
    _e.set(-p.lie * Math.PI / 2, st.heading, 0, 'YXZ'); _q.setFromEuler(_e);
    T.root.compose(_v.set(x, y + p.bob + p.lie * 0.18 - p.sit * 0.55 * hgt - kneeDrop * (1 - p.lie) - (ik ? ik.drop : 0), z), _q, _s.set(gir, hgt, gir));
    T.hips.copy(T.root).multiply(T.a.compose(_v.set(0, H, 0), _q.setFromEuler(_e.set(p.lean, p.yaw * 0.3, 0, 'XYZ')), _s.set(1, 1, 1)));
    set('hips', T.hips); cap(0, T.hips);
    T.tor.copy(T.hips).multiply(T.a.compose(_v.set(0, 0.04, 0), _q.setFromEuler(_e.set(p.tor - opts.hurt * 0.35 + (opts.elder ? 0.22 : 0) + (L.orc ? 0.1 : 0), p.yaw * 0.7 + opts.hurt * 0.2, 0, 'XYZ')), _s.set(1, 1, 1)));
    set('torso', T.tor); set('belt', T.tor); set('neck', T.tor); cap(1, T.tor, 0, 0.74, 0);
    set('skirt', T.c.copy(T.hips).multiply(T.a.compose(_v.set(0, 0.12, 0), _q.setFromEuler(_e.set(-p.tor * 0.3 + (sec ? sec.sp : 0), 0, sec ? sec.sr : 0)), _s.set(1, s.sex === 'f' ? 1.05 : 0.5, 1))));
    set('belly', s.pregnant ? T.tor : ZERO_M);
    // baş
    T.head.copy(T.tor).multiply(T.a.compose(_v.set(0, 0.76, 0.01), _q.setFromEuler(_e.set(p.head - (opts.elder ? 0.1 : 0) - (L.orc ? 0.08 : 0), p.headYaw, 0, 'YXZ')), _s.set(1 / gir * 0.95 + 0.05, 1 / hgt * 0.9 + 0.1, 1 / gir * 0.95 + 0.05)));
    cap(2, T.head, 0, 0.15, 0);
    this.drawHead(slot, s, st, T.head, opts.blink, sec);
    // kollar: omuz → dirsek → el (+ alet / kalkan)
    for (const side of [-1, 1]) {
      const R = side > 0, sh = R ? p.aR : p.aL, rz = R ? p.aRz : p.aLz, el = R ? p.eR : p.eL, S_ = R ? 'R' : 'L', base = R ? 6 : 3;
      T.a.compose(_v.set(side * (0.29 - 0.022 * Math.max(0, Math.min(1, st.mv ? st.mv[2] : 0))), 0.6, 0), _q.setFromEuler(_e.set(sh, 0, rz, 'XYZ')), _s.set(1, 1, 1));
      T.b.copy(T.tor).multiply(T.a); set('upper' + S_, T.b); cap(base, T.b);
      T.c.copy(T.b).multiply(T.a.compose(_v.set(0, -0.32, 0), _q.setFromEuler(_e.set(-el, 0, 0)), _s.set(1, 1, 1)));
      set('fore' + S_, T.c); set('hand' + S_, T.c); cap(base + 1, T.c); cap(base + 2, T.c, 0, -0.33, 0);
      if (!R) set('shield', opts.shield ? T.c : ZERO_M);
      if (R) {
        const tool = opts.tool;
        if (tool) {
          const spec = TOOL[tool];
          // alet elde: dikey sap, iki elle aletlerde ileri doğru; baston yere
          const pitch = tool === 'cane' ? Math.PI + 0.2 : Math.PI / 2 + (tool === 'sword' || tool === 'cleaver' ? -0.15 : 0);
          T.d.copy(T.c).multiply(T.a.compose(_v.set(0, -0.33, 0.02), _q.setFromEuler(_e.set(pitch, 0, 0)), _s.set(1, spec[3], 1)));
          set('handle', T.d);
          const tc = TOOL_COL[tool] || 0x5a5f66; if (st.toolCol !== tc) { st.toolCol = tc; this.color(slot, 'toolHead', tc); }
          const hy = tool === 'sword' ? spec[3] + spec[1] / 2 : tool === 'cleaver' ? spec[3] * 0.85 : spec[3] * 0.95;
          T.b.copy(T.c).multiply(T.a.compose(_v.set(0, -0.33, 0.02), _q.setFromEuler(_e.set(pitch, 0, 0)), _s.set(1, 1, 1)));
          set('toolHead', T.b.multiply(T.a.compose(_v.set(0, hy, tool === 'axe' || tool === 'cleaver' ? 0.1 : 0), _q.identity(), _s.set(spec[0], spec[1], spec[2]))));
        } else { set('handle', ZERO_M); set('toolHead', ZERO_M); }
      }
    }
    // bacaklar: kalça → diz → bilek; IK: eğimde yukarıdaki ayak dizden bükülür, ayak zemine paralel
    for (const side of [-1, 1]) {
      const S_ = side < 0 ? 'L' : 'R', base = side < 0 ? 9 : 12;
      const kx = ik ? (side < 0 ? ik.kL : ik.kR) : 0;
      const th = (side < 0 ? p.lL : p.lR) - kx * 0.5, kn = (side < 0 ? p.kL : p.kR) + kx;
      T.b.copy(T.hips).multiply(T.a.compose(_v.set(side * 0.11, -0.02, 0), _q.setFromEuler(_e.set(th, 0, side * 0.03)), _s.set(1, 1, 1)));
      set('thigh' + S_, T.b); cap(base, T.b);
      T.c.copy(T.b).multiply(T.a.compose(_v.set(0, -0.42, 0), _q.setFromEuler(_e.set(kn, 0, 0)), _s.set(1, 1, 1)));
      set('shin' + S_, T.c); cap(base + 1, T.c);
      T.d.copy(T.c).multiply(T.a.compose(_v.set(0, -0.42, 0), _q.setFromEuler(_e.set(-(th + kn) * (1 - p.lie) * (1 - p.sit * 0.6) + (ik ? ik.fp : 0), 0, 0)), _s.set(1, 1, 1)));
      set((lk.bare ? 'foot' : 'bare') + S_, ZERO_M); set((lk.bare ? 'bare' : 'foot') + S_, T.d);
      cap(base + 2, T.d);
    }
    // taşınan sandık / ceset
    if (opts.crate) {
      set('crate', T.b.copy(T.tor).multiply(T.a.compose(_v.set(0, 0.32, 0.38), _q.identity(), _s.set(1, 1, 1))));
      if (st.crateCol !== opts.crate) { st.crateCol = opts.crate; this.color(slot, 'crate', opts.crate); }
    } else set('crate', ZERO_M);
    set('body', opts.body ? T.b.copy(T.tor).multiply(T.a.compose(_v.set(0, 0.25, 0.45), _q.setFromEuler(_e.set(0, Math.PI / 2, 0)), _s.set(1, 1, 1))) : ZERO_M);
    // kundaklı bebek: kucakta (kolların üstünde, yan yatmış) ya da iş yaparken sırtta
    if (opts.baby) {
      const back = opts.baby.back, m = back ? T.a.compose(_v.set(0, 0.42, -0.25), _q.setFromEuler(_e.set(0.12, 0, 0)), _s.set(1, 1, 1)) : T.a.compose(_v.set(0.02, 0.37, 0.27), _q.setFromEuler(_e.set(0, 0, Math.PI / 2 - 0.15)), _s.set(1, 1, 1));
      T.b.copy(T.tor).multiply(m); set('baby', T.b); set('babyHead', T.b);
    } else { set('baby', ZERO_M); set('babyHead', ZERO_M); }
    if (B.morph) { B.morph(slot, st.mv || (st.mv = morphOf(s, null))); B.hands(slot, st.hc || HAND_REST); }
  }
  // baş ve ekleri (göz kırpma: gözler göz hizasında dikey sıkışır; uzun saç başın tepesinden yaylı sallanır)
  drawHead(slot, s, st, head, blink, sec) {
    const T = this.T, L = s.look, lk = st.look, set = (k, m) => this.B.set(slot, k, m);
    set(L.orc ? 'head' : 'headOrc', ZERO_M); set(L.orc ? 'headOrc' : 'head', head);
    if (blink) { T.d.copy(head).multiply(T.a.makeTranslation(0, 0.175, 0)).multiply(_m4.makeScale(1, 0.12, 1)).multiply(T.a.makeTranslation(0, -0.175, 0)); set('eyes', T.d); } else set('eyes', head);
    set('hairCap', lk.bald || lk.hood || lk.hat && !lk.long ? ZERO_M : head);
    if (lk.long && !lk.hood) {
      if (sec) { T.d.copy(head).multiply(T.a.compose(_v.set(0, 0.22, 0), _q.setFromEuler(_e.set(sec.hp, 0, sec.hr)), _s.set(1, 1, 1))).multiply(T.a.makeTranslation(0, -0.22, 0)); set('hairLong', T.d); }
      else set('hairLong', head);
    } else set('hairLong', ZERO_M);
    set('beard', lk.beard ? head : ZERO_M);
    set('hat', lk.hat ? T.c.copy(head).multiply(T.a.compose(_v.set(0, 0, 0), _q.identity(), _s.set(L.hat === 3 ? 1.2 : 0.85, 1, L.hat === 3 ? 1.2 : 0.85))) : ZERO_M);
    set('hood', lk.hood ? head : ZERO_M);
    for (const k of ['tusk', 'tuskBig', 'tuskBroken']) if (k !== lk.tusk) set(k, ZERO_M);
    set(lk.tusk || 'tusk', L.orc ? head : ZERO_M);
  }
  // ragdoll çizimi: her kemik iki eklem arasındaki yöne hizalanır (kemik −Y boyunca uzanır)
  drawRagdoll(slot, s, st, rag) {
    const T = this.T, set = (k, m) => this.B.set(slot, k, m), { hgt, gir } = sizeOf(s), J = this.J || (this.J = Array.from({ length: 15 }, () => new THREE.Vector3()));
    for (let i = 0; i < 15; i++) { rag.get(i, _ra); J[i].set(_ra[0], _ra[1], _ra[2]); }
    const right = _t2.subVectors(J[6], J[3]); if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
    const basis = (out, pos, from, to, sx, sy, sz) => { // Y = from - to
      _Y.subVectors(from, to); const len = _Y.length() || 1; _Y.divideScalar(len);
      _X.copy(right).addScaledVector(_Y, -right.dot(_Y)); if (_X.lengthSq() < 1e-6) _X.set(1, 0, 0).addScaledVector(_Y, -_Y.x); _X.normalize();
      _Z.crossVectors(_X, _Y); out.makeBasis(_X.multiplyScalar(sx), _Y.multiplyScalar(sy), _Z.multiplyScalar(sz)); out.setPosition(pos); return len;
    };
    const orient = (out, pos, dirTo, sx, sy, sz) => { // Y = dirTo yönü (gövde ve baş yukarı doğru uzanır)
      _Y.copy(dirTo).normalize(); _X.copy(right).addScaledVector(_Y, -right.dot(_Y)); if (_X.lengthSq() < 1e-6) _X.set(1, 0, 0); _X.normalize(); _Z.crossVectors(_X, _Y);
      out.makeBasis(_X.multiplyScalar(sx), _Y.multiplyScalar(sy), _Z.multiplyScalar(sz)).setPosition(pos);
    };
    _t1.subVectors(J[1], J[0]); orient(T.tor, J[0], _t1, gir, _t1.length() / 0.78, gir);
    set('hips', T.tor); set('torso', T.tor); set('belt', T.tor); set('neck', T.tor);
    set('skirt', T.c.copy(T.tor).multiply(T.a.compose(_v.set(0, 0.12, 0), _q.identity(), _s.set(1, s.sex === 'f' ? 1.05 : 0.5, 1))));
    set('belly', s.pregnant ? T.tor : ZERO_M);
    _t1.subVectors(J[2], J[1]); orient(T.head, J[1], _t1, 0.95 + 0.05 * gir, 0.9 + 0.1 * hgt, 0.95 + 0.05 * gir);
    this.drawHead(slot, s, st, T.head, true, null);
    for (const [a, b, c, S_] of [[3, 4, 5, 'L'], [6, 7, 8, 'R']]) {
      basis(T.b, J[a], J[a], J[b], gir, hgt, gir); set('upper' + S_, T.b);
      basis(T.c, J[b], J[b], J[c], gir, hgt, gir); set('fore' + S_, T.c); set('hand' + S_, T.c);
    }
    for (const [a, b, c, S_] of [[9, 10, 11, 'L'], [12, 13, 14, 'R']]) {
      basis(T.b, J[a], J[a], J[b], gir, hgt, gir); set('thigh' + S_, T.b);
      basis(T.c, J[b], J[b], J[c], gir, hgt, gir); set('shin' + S_, T.c);
      T.d.copy(T.c).setPosition(J[c]); set((st.look.bare ? 'foot' : 'bare') + S_, ZERO_M); set((st.look.bare ? 'bare' : 'foot') + S_, T.d);
    }
    for (const k of ['handle', 'toolHead', 'shield', 'crate', 'body', 'baby', 'babyHead']) set(k, ZERO_M);
    if (this.B.morph) { this.B.morph(slot, st.mv || (st.mv = morphOf(s, null))); this.B.hands(slot, [0.5, 0.7, 0.9, 0.5, 0.7, 0.9]); }
  }
  // görsel tepki: darbe (sarsılma + yön), blok (kalkan kalkar)
  react(id, kind, dir) {
    const st = this.rs.get(id); if (!st || !st.pv) return; const v = st.pv;
    if (kind === 'hit') { v.tor -= 5.5; v.head -= 7; v.lean -= 2.5; v.yaw += (Math.random() - 0.5) * 9; v.aL += 3; v.aR += 3; st.hitDir = dir; st.hitT = performance.now() / 1000; }
    else if (kind === 'block') { st.blockT = 0.4; v.aL -= 4; v.tor -= 1.5; }
  }
  kParams(s, st) { // yay ayarları: yaş, yorgunluk, mizaç
    const age = s.age, elder = age >= 62, en = Math.min(1, s.energy / 100), temp = s.temperament ?? 0.8;
    const f = (age < 16 ? 3.0 : age < 30 ? 2.8 : age < 50 ? 2.35 : elder ? 1.5 : 1.9) * (0.7 + 0.3 * en);
    st.Ks = springK(f, clampV(0.52 + (elder ? 0.25 : 0) - (temp - 0.8) * 0.25, 0.3, 0.95), 0.35 + temp * 0.25);
    st.Kf = springK(6.2 * st.look.vigor * (0.8 + 0.2 * en), 0.62, 0);
  }
  update(engine, alpha, dt, running, ctx = {}) {
    const W = engine.world, alive = new Set(), phys = ctx.phys ?? 2, cam = ctx.cam || { x: 0, z: 0 }, wind = ctx.wind, now = performance.now() / 1000;
    const KEYS = AnimationManager.keys;
    this.impacts.length = 0; this.stats = { near: 0, ik: 0, rag: 0, hes: 0, lod: [0, 0, 0] };
    const eye = ctx.eye || { x: cam.x, y: 40, z: cam.z }, LR = this.lodR;
    // yerel kaçınma için önceki karenin konumlarından ızgara
    const grid = new Map(), gk = (x, z) => ((Math.floor(x) + 512) << 10) | (Math.floor(z) + 512);
    if (phys > 0) for (const st of this.rs.values()) if (st.rx != null && st.sim && !st.sim.hidden) { const k = gk(st.rx, st.rz); let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(st); }
    // bebekler: annesi yakındaysa kundakta taşınır (yalnızca iskeletli modelde)
    const babyOf = new Map(), carried = new Set();
    if (this.B.kind === 'skinned') for (const s of engine.sims) {
      if (s.age >= 2.5 || s.hidden || !s.parents) continue; const m = engine.simById(s.parents[0]);
      if (m && !m.hidden && !m.isChild && m.carryCorpse == null && !babyOf.has(m.id) && Math.hypot(m.x - s.x, m.z - s.z) < 6) { babyOf.set(m.id, s); carried.add(s.id); }
    }
    const notable = (ctx.recent || []).filter(ev => ev.type === 'treeFall' || ev.type === 'hit' || ev.type === 'block' || ev.type === 'collapse' || ev.type === 'crime');
    for (const s of engine.sims) {
      alive.add(s.id);
      let slot = this.slots.get(s.id); if (slot === undefined) slot = this.assign(s);
      const st = this.rs.get(s.id); st.sim = s;
      if (s.hidden || carried.has(s.id)) { this.hideSlot(slot); st.x = s.x; st.z = s.z; st.rx = null; continue; }
      if ((st.mvT = (st.mvT ?? 0) - dt) <= 0) { st.mvT = 1.5 + Math.random(); st.mv = morphOf(s, engine); st.look.bare = s.age < 13 && st.look.bareSeed < 0.45; }
      const baby = babyOf.get(s.id) || null;
      const x = s.prevX + (s.x - s.prevX) * alpha, z = s.prevZ + (s.z - s.prevZ) * alpha;
      const d = Math.hypot(x - st.x, z - st.z), vx = dt > 0 ? (x - st.x) / dt : 0, vz = dt > 0 ? (z - st.z) / dt : 0; st.x = x; st.z = z;
      const dist = Math.hypot(x - cam.x, z - cam.z), near = dist < (ctx.nearR || 60) && phys > 0, full = near && phys > 1; if (near) this.stats.near++;
      const { hgt, gir } = sizeOf(s);
      let anim = s.anim; const body = s.carryCorpse != null, carrying = !body && s.carrying();
      if ((anim === 'walk' || anim === 'run') && (carrying || body)) anim = 'carry';
      if (anim === 'walk' && (s.hp < 45 || s.sick > 50)) anim = 'limp';
      if (anim === 'idle' && s.sick > 55) anim = 'sick';
      const combat = s.action === 'raid' || s.action === 'defend';
      if (!running && MOVING.has(anim) && anim !== 'play') anim = 'idle';
      // adım kilidi: faz katedilen mesafeyle ve adım boyuyla ilerler (ayak kayması yok)
      const amp = STRIDE[anim];
      if (running) { st.t += dt; st.ph += d * (amp && phys > 0 ? Math.PI / (2 * 0.84 * Math.sin(amp) * hgt) : 2.4); }
      const want = s.face ? Math.atan2(s.face.x - x, s.face.z - z) : s.heading;
      st.heading += wrapA(want - st.heading) * Math.min(1, dt * (phys > 0 ? 7 : 10));
      // kararsızlık: yapay zekâ seçenekler arasında kaldıysa kısa duraksama
      if (s.brainInfo && s.brainInfo !== st.lastInfo) {
        st.lastInfo = s.brainInfo; const top = s.brainInfo.top;
        if (phys > 0 && s.brain && s.brain !== 'rules' && !s.moving && top && top.length > 1 && running) {
          const a = top[0].v, b = top[1].v, ppo = s.brain === 'ppo' || s.brain === 'ppoWealth';
          const margin = ppo ? a - b : (a - b) / (Math.abs(a) + 1e-6);
          if (margin < (ppo ? 0.12 : 0.06)) { st.hes = 0.7 + Math.random() * 0.9; st.hesN = (st.hesN || 0) + 1; }
        }
      }
      if (running) { st.hes -= dt; st.pause -= dt; st.blockT -= dt; }
      if (st.hes > 0) this.stats.hes++;
      // vuruşlu döngü: kişiye özgü hız (enerji, güç), saplanma, ıska, soluklanma
      const C = CYCLES[anim];
      if (C) {
        if (st.cycAnim !== anim) { st.cycAnim = anim; st.cyc = Math.random() * 0.3; st.prevC = st.cyc % 1; }
        const rate = C.r * (0.7 + 0.5 * Math.min(1, s.energy / 80)) * (phys > 0 ? st.look.vigor : 1);
        if (running && st.pause <= 0 && st.hes <= 0) { if (st.hold > 0) { st.hold -= dt; if (st.hold <= 0) { st.pv.tor -= 2.2; st.pv.aR -= 1.5; } } else st.cyc += dt * rate; }
      } else st.cycAnim = null;
      const c = C ? st.cyc % 1 : 0;
      const animP = st.hes > 0 && !s.moving && !combat ? 'scratch' : st.pause > 0 && C ? 'wipe' : anim;
      const res = AnimationManager.pose(animP, st.ph, st.t, s.id * 0.77, st.look.variant, C && animP === anim ? c : null), tp = res.p, p = st.pose;
      // canlılık: ruh hâli ve ahlak yürüyüşe, yorgunluk nefese yansır
      if (phys > 0) {
        const en = Math.min(1, s.energy / 100), mood = (s.hunger + s.energy + s.social) / 300 - (s.sick > 40 ? 0.25 : 0) - (s.homeId == null ? 0.1 : 0);
        if (MOVING.has(anim) && anim !== 'run') {
          if (mood < 0.4) { tp.head -= 0.25; tp.tor += 0.1; tp.aL *= 0.7; tp.aR *= 0.7; tp.bob *= 0.6; }
          else if (mood > 0.75) { tp.bob *= 1.6; tp.head += 0.06; tp.aL *= 1.15; tp.aR *= 1.15; }
          if (s.morality < -40) { tp.tor += 0.12; tp.head -= 0.08; tp.aLz *= 0.5; tp.aRz *= 0.5; tp.headYaw += Math.sin(st.t * 1.9) * 0.25; }
          else if (s.morality > 40) { tp.tor -= 0.04; tp.head += 0.05; }
        }
        if (!C && !MOVING.has(anim) && anim !== 'sleep' && anim !== 'rest') { // boşta ağırlık aktarma (kişiye özgü gürültü)
          const w = Math.sin(st.t * 0.31 + s.id) * 0.6 + Math.sin(st.t * 0.73 + s.id * 2.1) * 0.4;
          tp.yaw += w * 0.05; tp.lL += w * 0.06; tp.lR -= w * 0.03; tp.kL += Math.max(0, w) * 0.12; tp.kR += Math.max(0, -w) * 0.12; tp.bob -= Math.abs(w) * 0.012;
        }
        const br = 1.3 + (anim === 'run' ? 3.2 : MOVING.has(anim) ? 0.6 : 0) + (1 - en) * 1.1 + (C ? 1 : 0);
        st.br = (st.br || 0) + dt * br; tp.tor += Math.sin(st.br) * (0.012 + (1 - en) * 0.02 + (anim === 'run' ? 0.03 : 0));
        if (en < 0.3 && !C) { tp.tor += 0.1; tp.head -= 0.12; tp.aL *= 0.6; tp.aR *= 0.6; }
        if (st.blockT > 0) { tp.aL = -1.75; tp.eL = 1.35; tp.aLz = 0.35; tp.tor -= 0.1; }
      }
      // bebeği kucakta taşıyan: kollar beşik gibi önde (iş/savaş/yük sırasında bebek sırtta)
      const busy = !!C || combat || carrying || body || anim === 'sleep' || anim === 'rest' || anim === 'sit';
      if (baby && !busy) { tp.aL = tp.aR = -0.42 + Math.sin(st.t * 1.3) * 0.03; tp.eL = tp.eR = 1.5; tp.aLz = 0.32; tp.aRz = -0.32; }
      // bakış: konuşulan kişi, yakın düşman, yeni bir olay, yoldan geçen
      if (full) {
        st.lookT -= dt;
        if (st.lookT <= 0) {
          st.lookT = 0.35 + Math.random() * 0.45; let best = null, bd = combat ? 49 : TALKY.has(anim) ? 7 : 16;
          if (st.lookHold > now && st.lookAt) best = st.lookAt;
          else {
            for (const ev of notable) { const dd = (ev.x - x) ** 2 + (ev.z - z) ** 2; if (dd < 144) { best = { x: ev.x, z: ev.z }; st.lookHold = now + 1.6; break; } }
            if (!best && (combat || TALKY.has(anim) || Math.random() < 0.3)) {
              const cx = Math.floor(x), cz = Math.floor(z), R = combat ? 7 : 4;
              for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) { const a = grid.get(gk(cx + i, cz + j)); if (!a) continue; for (const o of a) { if (o === st || (combat && o.sim.faction === s.faction)) continue; const dd = (o.rx - x) ** 2 + (o.rz - z) ** 2; if (dd < bd) { bd = dd; best = { x: o.rx, z: o.rz }; } } }
            }
          }
          st.lookAt = best;
        }
        if (st.lookAt) { const yaw = clampV(wrapA(Math.atan2(st.lookAt.x - x, st.lookAt.z - z) - st.heading), -1.2, 1.2); tp.headYaw = C ? tp.headYaw * 0.5 + yaw * 0.3 : yaw * 0.75; if (!C) tp.yaw += yaw * 0.2; }
      }
      // yaylı poz geçişi (aşma, gecikmeli takip); fizik kapalıysa eski lerp
      if (phys === 0 || !st.pv) { const k = 1 - Math.exp(-dt * (res.cycle ? 22 : 9)); for (const key of KEYS) p[key] += (tp[key] - p[key]) * k; }
      else {
        if (!st.Ks || (st.kT -= dt) <= 0) { st.kT = 3; this.kParams(s, st); }
        springStep(KEYS, p, st.pv, tp, st.tpPrev, dt, res.cycle && animP === anim ? st.Kf : st.Ks);
        p.lie = clampV(p.lie, 0, 1); p.sit = clampV(p.sit, 0, 1);
      }
      // vuruş olayları: savuruş (kurulma bitince), vuruş anı; ıska ve saplanma
      const fx = Math.sin(st.heading), fz = Math.cos(st.heading);
      if (res.cycle && running && animP === anim) {
        const imp = res.cycle.imp, crossed = (a) => (st.prevC < a && c >= a) || (st.prevC > c && c >= a);
        const hx = x + fx * 0.85, hz = z + fz * 0.85, en = Math.min(1, s.energy / 100);
        if (crossed(imp * 0.78)) this.impacts.push({ type: 'swing', x: hx, z: hz, y: W.groundAt(hx, hz) + 1.2, v: 0.6 + en * 0.5, tool: TOOL_OF[anim] || 'sword', sim: s });
        if (crossed(imp)) {
          const miss = phys > 0 && (anim === 'chop' || anim === 'mine' || anim === 'attack') && Math.random() < 0.05 + (1 - en) * 0.08;
          if (miss) { this.impacts.push({ type: 'swing', x: hx, z: hz, y: W.groundAt(hx, hz) + 0.8, v: 1.3, miss: 1, sim: s }); st.pv.tor += 2.5; st.pv.lean += 1.5; }
          else {
            this.impacts.push({ type: anim, x: hx, z: hz, y: W.groundAt(hx, hz) + (anim === 'chop' ? 0.9 : anim === 'attack' ? 1.2 : 0.2), sim: s, face: s.face, dir: { x: fx, z: fz }, v: (0.7 + en * 0.5) * st.look.vigor, grunt: Math.random() < 0.22 });
            if (phys > 0 && st.pv) {
              if (anim === 'chop') st.hold = 0.08 + Math.random() * 0.2; // balta odunda saplı kalır
              else if (anim === 'mine') { st.pv.aL -= 4; st.pv.aR -= 4; st.pv.tor -= 1.5; } // kazma geri teper
              else if (anim === 'hammer' || anim === 'build') st.pv.aR -= 2.5;
            }
            st.cycN = (st.cycN || 0) + 1;
            if (phys > 0 && anim !== 'attack' && s.energy < 60 && st.cycN > 5 + Math.random() * 10 && Math.random() < 0.45) { st.pause = 1.2 + Math.random() * 1.2; st.cycN = 0; }
          }
        }
        st.prevC = c;
      }
      // adımlar: yakındakiler için (ses, toz, su sıçraması, kar izi)
      if (MOVING.has(anim) && running && (dist < 45 || anim === 'run') && Math.floor(st.ph / Math.PI) !== Math.floor(st.prevPh / Math.PI)) {
        const side = Math.floor(st.ph / Math.PI) % 2 ? 1 : -1;
        this.impacts.push({ type: 'step', x, z, y: W.groundAt(x, z) + 0.05, side, run: anim === 'run' ? 1 : 0, heading: st.heading, sim: s, kid: s.age < 16 });
      }
      st.prevPh = st.ph;
      // hastalık rengi
      const sb = s.sick > 40 ? 1 : 0; if (st.sickB !== sb) { st.sickB = sb; const cc = C_SRGB(s.look.orc ? ORC_SKIN[s.look.skin] : SKIN[s.look.skin]); if (sb) cc.lerp(C_SRGB(0xa8b890), 0.55); for (const kk of ['head', 'handL', 'handR', 'neck']) this.color(slot, kk, cc); }
      // yerel kaçınma + savaşta çevre dönme (yalnızca görüntüde; sim konumu değişmez)
      let ox = 0, oz = 0;
      if (phys > 0 && dist < 150) {
        const a = grid.get(gk(x, z)); const cx = Math.floor(x), cz = Math.floor(z);
        for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const g = grid.get(gk(cx + i, cz + j)); if (!g) continue; for (const o of g) { if (o === st) continue; const dx = x - o.rx, dz = z - o.rz, dd = Math.hypot(dx, dz); if (dd < 0.6 && dd > 1e-4) { ox += dx / dd * (0.6 - dd) * 0.6; oz += dz / dd * (0.6 - dd) * 0.6; } } }
        if (anim === 'attack') { const lat = Math.sin(st.t * 0.8 + s.id) * 0.3; ox += Math.cos(st.heading) * lat; oz -= Math.sin(st.heading) * lat; }
        void a;
      }
      const om = Math.hypot(ox, oz); if (om > 0.45) { ox *= 0.45 / om; oz *= 0.45 / om; }
      st.offX += (ox - st.offX) * Math.min(1, dt * 3); st.offZ += (oz - st.offZ) * Math.min(1, dt * 3);
      const rx = x + st.offX, rz = z + st.offZ; st.rx = rx; st.rz = rz;
      const y = W.groundAt(rx, rz); st.ry = y;
      // ayrıntı düzeyi: kameraya uzaklık (histerezisli; sınırda titremez)
      { const dE = Math.hypot(rx - eye.x, y + 1 - eye.y, rz - eye.z), cur = st.lod ?? 0;
        const l = dE < LR[0] * (cur === 0 ? 1.08 : 0.92) ? 0 : dE < LR[1] * (cur <= 1 ? 1.08 : 0.92) ? 1 : 2; st.lod = l; this.B.lod(slot, l); this.stats.lod[l]++; }
      if (this.showAura) {
        const al = this.auraMode === 'brain' ? { key: 'b:' + s.brain, color: (BRAINS[s.brain] || BRAINS.rules).color } : alignOf(s.morality);
        if (st.alignKey !== al.key) { st.alignKey = al.key; this.aura.setColorAt(slot, C_SRGB(al.color)); this.aura.instanceColor.needsUpdate = true; }
        const pulse = 1 + Math.sin(st.t * 3) * 0.06 * (Math.abs(s.morality) / 100);
        this.aura.setMatrixAt(slot, _m4.compose(_v.set(rx, y + 0.05, rz), _q.identity(), _s.setScalar(pulse * (0.8 + Math.abs(s.morality) / 250))));
      }
      // göz kırpma ve ikincil hareket (saç, etek): ivme + rüzgâr
      let blink = false, sec = null, ik = null;
      if (near) {
        st.blinkT -= dt; if (st.blinkT <= 0) { st.blink = 0.13; st.blinkT = 1.8 + Math.random() * 4.5; } if (st.blink > 0) { st.blink -= dt; blink = true; }
      }
      if (full) {
        const svx = st.svx + (vx - st.svx) * Math.min(1, dt * 8), svz = st.svz + (vz - st.svz) * Math.min(1, dt * 8);
        const ax = dt > 0 ? (svx - st.svx) / dt : 0, az = dt > 0 ? (svz - st.svz) / dt : 0; st.svx = svx; st.svz = svz;
        const aF = ax * fx + az * fz, aR = ax * fz - az * fx, vF = svx * fx + svz * fz;
        const wl = wind ? wind.at(x, z) / Math.max(0.05, wind.strength) : 0, wF = wind ? (wind.x * fx + wind.z * fz) * wl : 0, wR = wind ? (wind.x * fz - wind.z * fx) * wl : 0;
        const hp = damp(st.hairP, clampV(0.15 * vF + 0.03 * aF - 0.55 * wF + 0.06, -0.3, 0.85), dt, 9, 0.28);
        const hr = damp(st.hairR, clampV(-0.03 * aR + 0.45 * wR + p.yaw * -0.4, -0.5, 0.5), dt, 9, 0.28);
        const sp = damp(st.skP, clampV(0.07 * vF + 0.02 * aF - 0.35 * wF, -0.2, 0.45), dt, 11, 0.3);
        const sr = damp(st.skR, clampV(-0.02 * aR + 0.3 * wR + Math.sin(st.ph) * 0.06 * (MOVING.has(anim) ? 1 : 0), -0.35, 0.35), dt, 11, 0.3);
        sec = { hp, hr, sp, sr };
        // ayak IK: eğimde kalça alçalır, yukarıdaki ayak dizden bükülür, ayak eğime paralel
        if (ctx.footIK !== false && dist < (ctx.nearR || 60) * 0.6 && p.lie < 0.2 && p.sit < 0.2 && !body) {
          const Lg = 0.84 * hgt, rX = fz, rZ = -fx;
          const fp = (side, th) => { const off = -Math.sin(th) * Lg; return W.groundAt(rx + rX * side * 0.11 * gir + fx * off, rz + rZ * side * 0.11 * gir + fz * off); };
          const gL = fp(-1, p.lL), gR = fp(1, p.lR), base = Math.min(y, gL, gR), drop = Math.min(0.3 * hgt, y - base);
          const kap = lift => 2 * Math.acos(clampV(1 - Math.min(0.45 * Lg, Math.max(0, lift)) / Lg, 0.3, 1));
          const slope = (W.groundAt(rx + fx * 0.3, rz + fz * 0.3) - W.groundAt(rx - fx * 0.3, rz - fz * 0.3)) / 0.6;
          if (drop > 0.005 || Math.abs(gL - gR) > 0.01 || Math.abs(slope) > 0.05) { ik = { drop, kL: kap(gL - base), kR: kap(gR - base), fp: -Math.atan(slope) * 0.8 }; this.stats.ik++; }
        }
      }
      const elder = s.age >= 62 && !combat, cane = elder && (anim === 'walk' || anim === 'limp' || anim === 'idle');
      let crate = 0;
      if (carrying && (anim === 'carry' || s.moving)) { const g = Object.keys(s.carry.items)[0] || (s.inv.wood >= 2 ? 'wood' : s.inv.stone >= 2 ? 'stone' : 'ironOre'); crate = GOODS[g] ? GOODS[g].color : 0xa07040; }
      const shield = combat && !s.look.orc, tool = combat || anim === 'attack' ? (s.look.orc ? 'cleaver' : 'sword') : cane ? 'cane' : TOOL_OF[anim];
      // el pozu (yalnızca yakın planda): alet/kalkan kavranır, yük taşınır, konuşurken arada işaret edilir, uykuda gevşer
      if (st.lod === 0) {
        const lie = anim === 'sleep' || p.lie > 0.5, talkPt = TALKY.has(anim) && Math.sin(st.t * 0.9 + s.id) > 0.6;
        const tR = lie ? LIMP : tool ? GRIP : (crate || body || (baby && !busy)) ? CARRY : talkPt ? POINT : combat ? FIST : RELAX;
        const tL = lie ? LIMP : shield ? GRIP : (crate || body || (baby && !busy)) ? CARRY : combat ? FIST : RELAX;
        const hc = st.hc || (st.hc = [...HAND_REST]), k = 1 - Math.exp(-dt * 10), v = ((s.id * 13) % 10) / 60;
        for (let i = 0; i < 3; i++) { hc[i] += (tL[i] + v - hc[i]) * k; hc[i + 3] += (tR[i] + v - hc[i + 3]) * k; }
      }
      this.draw(slot, s, st, rx, y, rz, p, anim, {
        hurt: engine.time - (s.hurtT ?? -99) <= 1 ? 1 : 0, elder, shield, tool, crate, body, ik, sec, blink,
        baby: baby ? { back: busy, id: baby.id } : null,
      });
      if (baby && st.babyId !== baby.id) { st.babyId = baby.id; this.color(slot, 'babyHead', C_SRGB(baby.look.orc ? ORC_SKIN[baby.look.skin] : SKIN[baby.look.skin])); this.color(slot, 'baby', [0xd9cfb4, 0xc9b896, 0xb8c4c8, 0xd4b8a8][baby.id % 4]); }
    }
    // ölüm: ragdoll (son pozdan, darbe yönünde yığılır) ya da senaryolu düşüş; ceset taşınınca ya da süre dolunca ceset modeline devreder
    for (const id of [...this.slots.keys()]) if (!alive.has(id)) {
      const st = this.rs.get(id), corpse = st && st.sim && engine.health.corpses.find(c => c.simId === id);
      if (corpse && !this.dying.has(id)) {
        const slot = this.slots.get(id), D = { st, slot, t: 0, rag: null };
        if (phys > 0 && ctx.ragdoll !== false && st.rx != null) {
          const J = [], s = st.sim;
          this.draw(slot, s, st, st.rx, W.groundAt(st.rx, st.rz), st.rz, st.pose, 'idle', { hurt: 0, elder: false, shield: false, tool: null, crate: 0, body: false, capture: J });
          const recent = st.hitDir && now - (st.hitT || 0) < 3;
          const dir = recent ? st.hitDir : { x: Math.sin(st.heading) * 0.6 + (Math.random() - 0.5) * 0.4, z: Math.cos(st.heading) * 0.6 + (Math.random() - 0.5) * 0.4 };
          if (J.length === 15 && J.every(Boolean)) D.rag = new Ragdoll(J, (x, z) => W.groundAt(x, z), dir, recent ? 3.4 : 0.9);
        }
        this.dying.set(id, D); this.slots.delete(id); this.slotSim[slot] = null; this.rs.delete(id);
      } else if (!corpse) this.release(id);
    }
    if (this.dying.size > 40) { const [id, D] = this.dying.entries().next().value; this.hideSlot(D.slot); this.free.push(D.slot); this.dying.delete(id); }
    for (const [id, D] of this.dying) {
      D.t += dt; const st = D.st, s = st.sim;
      if (D.rag) {
        this.stats.rag++;
        const corpse = engine.health.corpses.find(c => c.simId === id);
        if (!corpse || corpse.carriedBy != null || D.t > 40) { this.hideSlot(D.slot); this.free.push(D.slot); this.dying.delete(id); continue; }
        if (!D.rag.asleep || !D.drawnAsleep) { D.rag.step(dt); this.drawRagdoll(D.slot, s, st, D.rag); if (D.rag.asleep) D.drawnAsleep = true; }
        for (const ev of D.rag.events) this.impacts.push({ type: 'bodyfall', x: ev.x, y: ev.y, z: ev.z, v: ev.v, sim: s }); D.rag.events.length = 0;
        continue;
      }
      const p = st.pose, tp = AnimationManager.pose('die', 0, 0).p, f = ease(clamp01(D.t / 0.9));
      for (const key of KEYS) p[key] += (tp[key] - p[key]) * Math.min(1, dt * 6);
      p.lie = f; p.kL = 0.9 * (1 - f) + 0.5 * f;
      this.draw(D.slot, s, st, st.x, W.groundAt(st.x, st.z) - f * 0.05, st.z, p, 'die', { hurt: 0, elder: false, shield: false, tool: null, crate: 0, body: false });
      if (D.t > 1.4) { this.hideSlot(D.slot); this.free.push(D.slot); this.dying.delete(id); }
    }
    let mx = -1; for (const sl of this.slots.values()) if (sl > mx) mx = sl; for (const D of this.dying.values()) if (D.slot > mx) mx = D.slot;
    this.B.flush(mx); this.stats.gpu = this.B.info();
    this.aura.visible = this.showAura; if (this.showAura) this.aura.instanceMatrix.needsUpdate = true;
  }
  renderPos(id) { return this.rs.get(id); }
  // seçim: göğüs, baş ve bacak kürelerine ışın testi (iki çizim yolunda da aynı; GPU'daki iskelete bağlı değil)
  pick(ray) {
    let best = null, bt = Infinity; const sp = this._sp || (this._sp = new THREE.Sphere());
    for (const [id, st] of this.rs) {
      if (st.rx == null || st.ry == null || !st.sim || st.sim.hidden) continue; const { hgt, gir } = sizeOf(st.sim);
      for (const [hy, r] of [[1.22, 0.42 * gir], [1.8, 0.24], [0.5, 0.3 * gir]]) {
        sp.center.set(st.rx, st.ry + hy * hgt, st.rz); sp.radius = r;
        if (ray.intersectSphere(sp, _t1)) { const t = _t1.distanceTo(ray.origin); if (t < bt) { bt = t; best = id; } }
      }
    }
    return best == null ? null : { id: best, t: bt };
  }
}
