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
  pose(anim, ph, t, seed = 0, variant = 0) {
    const S = Math.sin, breath = S(t * 1.6 + seed) * 0.02;
    const p = { aL: 0.05 * S(t * 1.3 + seed), aR: -0.05 * S(t * 1.3 + seed), aLz: 0.1, aRz: -0.1, eL: 0.18, eR: 0.18, lL: 0, lR: 0, kL: 0.04, kR: 0.04, tor: breath, head: 0, headYaw: S(t * 0.37 + seed * 3) * 0.35 * Math.max(0, S(t * 0.13 + seed)), bob: 0, lie: 0, sit: 0, yaw: 0, lean: 0 };
    const C = CYCLES[anim]; const c = C ? ((t * C.r + seed * 0.37) % 1 + 1) % 1 : 0, u = C ? windup(c, C.imp) : 0;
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
      case 'die': p.lie = 1; p.kL = 0.9; p.kR = 0.4; p.aL = -0.4; p.aR = 0.6; p.aLz = 0.6; p.aRz = -0.9; p.eL = 0.3; p.headYaw = 0; break;
    }
    return { p, c, cycle: C };
  },
};

export class CharacterView {
  constructor(scene) {
    const cyl = (rt, rb, h, seg = 8) => new THREE.CylinderGeometry(rt, rb, h, seg);
    const G = {
      hips: mergeParts([[cyl(0.2, 0.215, 0.24), trs(0, 0.0, 0)]]),
      torso: mergeParts([[cyl(0.235, 0.2, 0.5), trs(0, 0.33, 0)], [cyl(0.265, 0.235, 0.14), trs(0, 0.63, 0)], [new THREE.SphereGeometry(0.12, 8, 5), trs(0, 0.66, 0.0, 0, 0, 0, 2.2, 0.6, 1.0)]]),
      belt: mergeParts([[cyl(0.218, 0.218, 0.06, 10), trs(0, 0.1, 0)], [new THREE.BoxGeometry(0.07, 0.06, 0.02), trs(0, 0.1, 0.22)]]),
      neck: mergeParts([[cyl(0.068, 0.075, 0.12, 6), trs(0, 0.74, 0)]]),
      head: mergeParts([[new THREE.SphereGeometry(0.155, 12, 9), trs(0, 0.15, 0, 0, 0, 0, 0.92, 1.06, 0.98)], [new THREE.ConeGeometry(0.028, 0.07, 5), trs(0, 0.13, 0.155, Math.PI / 2, 0, 0)],
        [new THREE.SphereGeometry(0.035, 6, 4), trs(0.145, 0.14, 0, 0, 0, 0, 0.5, 1, 0.8)], [new THREE.SphereGeometry(0.035, 6, 4), trs(-0.145, 0.14, 0, 0, 0, 0, 0.5, 1, 0.8)],
        [new THREE.SphereGeometry(0.08, 8, 5), trs(0, 0.05, 0.06, 0, 0, 0, 1.1, 0.8, 1.0)]]),
      eyes: mergeParts([[new THREE.SphereGeometry(0.022, 6, 4), trs(0.055, 0.175, 0.135)], [new THREE.SphereGeometry(0.022, 6, 4), trs(-0.055, 0.175, 0.135)],
        [new THREE.BoxGeometry(0.06, 0.014, 0.02), trs(0.056, 0.212, 0.138, 0, 0, -0.12)], [new THREE.BoxGeometry(0.06, 0.014, 0.02), trs(-0.056, 0.212, 0.138, 0, 0, 0.12)], [new THREE.BoxGeometry(0.05, 0.01, 0.01), trs(0, 0.08, 0.148)]]),
      hairCap: (() => { const g = new THREE.SphereGeometry(0.168, 12, 7, 0, Math.PI * 2, 0, Math.PI * 0.58); g.translate(0, 0.17, -0.012); return g; })(),
      hairLong: mergeParts([[new THREE.BoxGeometry(0.28, 0.34, 0.08), trs(0, 0.04, -0.13, 0.12, 0, 0)], [new THREE.SphereGeometry(0.16, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.62), trs(0, 0.17, -0.02, 0, 0, 0, 1.06, 1, 1.08)]]),
      beard: mergeParts([[new THREE.SphereGeometry(0.11, 8, 6, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55), trs(0, 0.13, 0.03, 0, 0, 0, 1.05, 1.15, 1.1)], [new THREE.BoxGeometry(0.11, 0.025, 0.03), trs(0, 0.105, 0.15)]]),
      hat: mergeParts([[cyl(0.3, 0.3, 0.025, 12), trs(0, 0.255, 0)], [new THREE.ConeGeometry(0.17, 0.24, 9), trs(0, 0.37, 0)]]),
      hood: mergeParts([[new THREE.SphereGeometry(0.19, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.68), trs(0, 0.16, -0.025, -0.2, 0, 0, 1, 1.05, 1.08)], [cyl(0.2, 0.25, 0.12, 10), trs(0, -0.02, -0.02)]]),
      upper: mergeParts([[cyl(0.075, 0.064, 0.32, 7), trs(0, -0.16, 0)], [new THREE.SphereGeometry(0.08, 7, 5), trs(0, 0, 0)]]),
      fore: mergeParts([[cyl(0.062, 0.05, 0.3, 7), trs(0, -0.15, 0)]]),
      hand: mergeParts([[new THREE.SphereGeometry(0.058, 7, 5), trs(0, -0.33, 0.01, 0, 0, 0, 0.9, 1.1, 0.8)]]),
      thigh: mergeParts([[cyl(0.098, 0.08, 0.42, 7), trs(0, -0.21, 0)]]),
      shin: mergeParts([[cyl(0.078, 0.062, 0.42, 7), trs(0, -0.21, 0)], [cyl(0.085, 0.08, 0.16, 7), trs(0, -0.34, 0)]]),
      foot: mergeParts([[new THREE.BoxGeometry(0.13, 0.085, 0.25), trs(0, -0.02, 0.055)]]),
      skirt: (() => { const g = cyl(0.22, 0.4, 0.6, 10); g.translate(0, -0.27, 0); return g; })(),
      belly: (() => { const g = new THREE.IcosahedronGeometry(0.2, 1); g.translate(0, 0.25, 0.17); return g; })(),
      handle: (() => { const g = cyl(0.024, 0.024, 1, 5); g.translate(0, 0.5, 0); return g; })(),
      toolHead: new THREE.BoxGeometry(1, 1, 1),
      crate: new THREE.BoxGeometry(0.46, 0.38, 0.38),
      body: mergeParts([[new THREE.BoxGeometry(0.42, 0.32, 1.25), trs(0, 0, 0)], [new THREE.IcosahedronGeometry(0.17, 0), trs(0, 0.05, 0.7)]]),
      tusk: mergeParts([[new THREE.ConeGeometry(0.024, 0.1, 4), trs(0.065, 0.07, 0.12, -0.5, 0, 0.25)], [new THREE.ConeGeometry(0.024, 0.1, 4), trs(-0.065, 0.07, 0.12, -0.5, 0, -0.25)]]),
      shield: (() => { const g = mergeParts([[cyl(0.3, 0.3, 0.05, 12), trs(0, 0, 0, 0, 0, Math.PI / 2)], [new THREE.SphereGeometry(0.07, 6, 4), trs(0.04, 0, 0)]]); g.translate(-0.09, -0.18, 0.04); return g; })(),
    };
    const mat = () => new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, flatShading: true });
    const mk = (g) => { const m = new THREE.InstancedMesh(g, mat(), MAX_SIMS); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.castShadow = true; m.receiveShadow = false; m.frustumCulled = false; scene.add(m); return m; };
    this.M = {};
    for (const k of ['hips', 'torso', 'belt', 'neck', 'head', 'eyes', 'hairCap', 'hairLong', 'beard', 'hat', 'hood', 'skirt', 'belly', 'handle', 'toolHead', 'crate', 'body', 'tusk', 'shield']) this.M[k] = mk(G[k]);
    for (const k of ['upper', 'fore', 'hand', 'thigh', 'shin', 'foot']) { this.M[k + 'L'] = mk(G[k]); this.M[k + 'R'] = mk(G[k]); }
    this.M.toolHead.material.metalness = 0.55; this.M.toolHead.material.roughness = 0.4; this.M.eyes.material.roughness = 0.3;
    for (const k in this.M) { const m = this.M[k]; m.count = MAX_SIMS; for (let i = 0; i < MAX_SIMS; i++) { m.setMatrixAt(i, ZERO_M); m.setColorAt(i, C_SRGB(0xffffff)); } }
    // ahlak / beyin halkası
    const ringG = new THREE.RingGeometry(0.42, 0.62, 28); ringG.rotateX(-Math.PI / 2);
    this.aura = new THREE.InstancedMesh(ringG, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false }), MAX_SIMS);
    this.aura.frustumCulled = false; this.aura.renderOrder = 2; this.aura.visible = false; this.aura.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < MAX_SIMS; i++) { this.aura.setMatrixAt(i, ZERO_M); this.aura.setColorAt(i, C_SRGB(0xffffff)); }
    scene.add(this.aura); this.showAura = false; this.auraMode = 'moral';
    this.slots = new Map(); this.slotSim = new Array(MAX_SIMS).fill(null); this.free = []; for (let i = MAX_SIMS - 1; i >= 0; i--) this.free.push(i);
    this.rs = new Map(); this.dying = new Map(); this.impacts = [];
    this.T = { root: new THREE.Matrix4(), hips: new THREE.Matrix4(), tor: new THREE.Matrix4(), head: new THREE.Matrix4(), a: new THREE.Matrix4(), b: new THREE.Matrix4(), c: new THREE.Matrix4(), d: new THREE.Matrix4() };
  }
  color(slot, part, hex) { this.M[part].setColorAt(slot, typeof hex === 'number' ? C_SRGB(hex) : hex); }
  assign(s) {
    const slot = this.free.pop(); this.slots.set(s.id, slot); this.slotSim[slot] = s.id;
    const L = s.look, M = this.M, orc = L.orc;
    const skin = C_SRGB(orc ? ORC_SKIN[L.skin] : SKIN[L.skin]), shirt = C_SRGB(orc ? ORC_SHIRT[L.shirt] : SHIRT[L.shirt]), pants = C_SRGB(PANTS[L.pants]), hairC = C_SRGB(orc ? 0x1a1410 : HAIR[L.hair]);
    for (const k of ['torso', 'upperL', 'upperR']) M[k].setColorAt(slot, shirt);
    for (const k of ['foreL', 'foreR']) M[k].setColorAt(slot, s.sex === 'f' || (s.id % 3) ? shirt : skin); // kısa kollu tunikler
    for (const k of ['head', 'neck', 'handL', 'handR']) M[k].setColorAt(slot, skin);
    for (const k of ['hips', 'thighL', 'thighR', 'shinL', 'shinR']) M[k].setColorAt(slot, pants);
    this.color(slot, 'footL', 0x3a2616); this.color(slot, 'footR', 0x3a2616); this.color(slot, 'belt', 0x2e1e12);
    this.color(slot, 'eyes', orc ? 0x6a1a0a : 0x1a1410);
    for (const k of ['hairCap', 'hairLong', 'beard']) M[k].setColorAt(slot, hairC);
    this.color(slot, 'hat', L.hat === 3 ? 0xc8a860 : [0x6a4a2a, 0x3a4a5a, 0x7a2e2e][L.shirt % 3]);
    this.color(slot, 'hood', orc ? 0x2a2018 : [0x5a4a3a, 0x3a4a3a, 0x4a3a4a][L.pants % 3]);
    this.color(slot, 'handle', 0x6b4a2a); this.color(slot, 'toolHead', 0x5a5f66); this.color(slot, 'crate', 0xa07040); this.color(slot, 'body', 0xcfc6b0); this.color(slot, 'tusk', 0xf0e8d0);
    this.color(slot, 'shield', orc ? 0x4a2e1e : [0x2e4a7a, 0x7a2e2e, 0xb08a4a][s.id % 3]);
    M.skirt.setColorAt(slot, s.sex === 'f' ? C_SRGB(orc ? ORC_SHIRT[(L.shirt + 2) % 12] : SHIRT[(L.shirt + 5) % 12]) : shirt); M.belly.setColorAt(slot, shirt);
    for (const k in M) if (M[k].instanceColor) M[k].instanceColor.needsUpdate = true;
    // görünüş çeşidi: saç (kısa/uzun/kel), sakal, başlık
    const r = (s.id * 2654435761 >>> 0) % 1000 / 1000;
    const look = { long: s.sex === 'f' ? r < 0.8 : r < 0.12, bald: s.sex === 'm' && r > 0.88, beard: s.sex === 'm' && !orc ? r > 0.45 : orc && s.sex === 'm' && r > 0.6, hood: L.hat === 4 || (orc && r < 0.3), hat: !orc && (L.hat === 1 || L.hat === 3), variant: s.id % 2 };
    this.rs.set(s.id, { x: s.x, z: s.z, heading: s.heading, pose: AnimationManager.pose('idle', 0, 0).p, ph: 0, t: s.id * 1.7, crateCol: -1, look, prevC: 0, prevPh: 0 });
    return slot;
  }
  hideSlot(slot) { for (const k in this.M) this.M[k].setMatrixAt(slot, ZERO_M); this.aura.setMatrixAt(slot, ZERO_M); }
  release(id) { const slot = this.slots.get(id); this.hideSlot(slot); this.slots.delete(id); this.slotSim[slot] = null; this.free.push(slot); this.rs.delete(id); }
  // tek bir karakterin iskeletini poza göre yerleştirir
  draw(slot, s, st, x, y, z, p, anim, opts) {
    const M = this.M, T = this.T, L = s.look, lk = st.look;
    const kid = s.age < 16 ? 0.48 + 0.52 * Math.min(1, s.age / 16) : 1, hgt = L.height * kid, gir = L.girth * (s.age < 16 ? 0.75 + 0.25 * kid : 1);
    const set = (k, m) => M[k].setMatrixAt(slot, m);
    // kök: konum, yön, yatma, ölçek; oturma/diz bükümüne göre kalça alçalır
    const kneeDrop = (Math.max(p.kL, p.kR) * 0.12 + Math.abs(p.lL + p.lR) * 0.01) * hgt;
    _e.set(-p.lie * Math.PI / 2, st.heading, 0, 'YXZ'); _q.setFromEuler(_e);
    T.root.compose(_v.set(x, y + p.bob + p.lie * 0.18 - p.sit * 0.55 * hgt - kneeDrop * (1 - p.lie), z), _q, _s.set(gir, hgt, gir));
    T.hips.copy(T.root).multiply(T.a.compose(_v.set(0, H, 0), _q.setFromEuler(_e.set(p.lean, p.yaw * 0.3, 0, 'XYZ')), _s.set(1, 1, 1)));
    set('hips', T.hips);
    T.tor.copy(T.hips).multiply(T.a.compose(_v.set(0, 0.04, 0), _q.setFromEuler(_e.set(p.tor - opts.hurt * 0.35 + (opts.elder ? 0.22 : 0), p.yaw * 0.7 + opts.hurt * 0.2, 0, 'XYZ')), _s.set(1, 1, 1)));
    set('torso', T.tor); set('belt', T.tor); set('neck', T.tor);
    set('skirt', T.c.copy(T.hips).multiply(T.a.compose(_v.set(0, 0.12, 0), _q.setFromEuler(_e.set(-p.tor * 0.3, 0, 0)), _s.set(1, s.sex === 'f' ? 1.05 : 0.5, 1))));
    set('belly', s.pregnant ? T.tor : ZERO_M);
    // baş
    T.head.copy(T.tor).multiply(T.a.compose(_v.set(0, 0.76, 0.01), _q.setFromEuler(_e.set(p.head - (opts.elder ? 0.1 : 0), p.headYaw, 0, 'YXZ')), _s.set(1 / gir * 0.95 + 0.05, 1 / hgt * 0.9 + 0.1, 1 / gir * 0.95 + 0.05)));
    set('head', T.head); set('eyes', T.head);
    set('hairCap', lk.bald || lk.hood || lk.hat && !lk.long ? ZERO_M : T.head);
    set('hairLong', lk.long && !lk.hood ? T.head : ZERO_M);
    set('beard', lk.beard ? T.head : ZERO_M);
    set('hat', lk.hat ? T.c.copy(T.head).multiply(T.a.compose(_v.set(0, 0, 0), _q.identity(), _s.set(L.hat === 3 ? 1.2 : 0.85, 1, L.hat === 3 ? 1.2 : 0.85))) : ZERO_M);
    set('hood', lk.hood ? T.head : ZERO_M);
    set('tusk', L.orc ? T.head : ZERO_M);
    // kollar: omuz → dirsek → el (+ alet / kalkan)
    for (const side of [-1, 1]) {
      const R = side > 0, sh = R ? p.aR : p.aL, rz = R ? p.aRz : p.aLz, el = R ? p.eR : p.eL, S_ = R ? 'R' : 'L';
      T.a.compose(_v.set(side * 0.29, 0.6, 0), _q.setFromEuler(_e.set(sh, 0, rz, 'XYZ')), _s.set(1, 1, 1));
      T.b.copy(T.tor).multiply(T.a); set('upper' + S_, T.b);
      T.c.copy(T.b).multiply(T.a.compose(_v.set(0, -0.32, 0), _q.setFromEuler(_e.set(-el, 0, 0)), _s.set(1, 1, 1)));
      set('fore' + S_, T.c); set('hand' + S_, T.c);
      if (!R) set('shield', opts.shield ? T.c : ZERO_M);
      if (R) {
        const tool = opts.tool;
        if (tool) {
          const spec = TOOL[tool];
          // alet elde: dikey sap, iki elle aletlerde ileri doğru; baston yere
          const pitch = tool === 'cane' ? Math.PI + 0.2 : Math.PI / 2 + (tool === 'sword' || tool === 'cleaver' ? -0.15 : 0);
          T.d.copy(T.c).multiply(T.a.compose(_v.set(0, -0.33, 0.02), _q.setFromEuler(_e.set(pitch, 0, 0)), _s.set(1, spec[3], 1)));
          set('handle', T.d);
          const tc = TOOL_COL[tool] || 0x5a5f66; if (st.toolCol !== tc) { st.toolCol = tc; this.color(slot, 'toolHead', tc); M.toolHead.instanceColor.needsUpdate = true; }
          const hy = tool === 'sword' ? spec[3] + spec[1] / 2 : tool === 'cleaver' ? spec[3] * 0.85 : spec[3] * 0.95;
          T.b.copy(T.c).multiply(T.a.compose(_v.set(0, -0.33, 0.02), _q.setFromEuler(_e.set(pitch, 0, 0)), _s.set(1, 1, 1)));
          set('toolHead', T.b.multiply(T.a.compose(_v.set(tool === 'axe' || tool === 'cleaver' ? 0 : 0, hy, tool === 'axe' || tool === 'cleaver' ? 0.1 : 0), _q.identity(), _s.set(spec[0], spec[1], spec[2]))));
        } else { set('handle', ZERO_M); set('toolHead', ZERO_M); }
      }
    }
    // bacaklar: kalça → diz → bilek (ayak yere paralel kalır)
    for (const side of [-1, 1]) {
      const S_ = side < 0 ? 'L' : 'R', th = side < 0 ? p.lL : p.lR, kn = side < 0 ? p.kL : p.kR;
      T.b.copy(T.hips).multiply(T.a.compose(_v.set(side * 0.11, -0.02, 0), _q.setFromEuler(_e.set(th, 0, side * 0.03)), _s.set(1, 1, 1)));
      set('thigh' + S_, T.b);
      T.c.copy(T.b).multiply(T.a.compose(_v.set(0, -0.42, 0), _q.setFromEuler(_e.set(kn, 0, 0)), _s.set(1, 1, 1)));
      set('shin' + S_, T.c);
      set('foot' + S_, T.d.copy(T.c).multiply(T.a.compose(_v.set(0, -0.42, 0), _q.setFromEuler(_e.set(-(th + kn) * (1 - p.lie) * (1 - p.sit * 0.6), 0, 0)), _s.set(1, 1, 1))));
    }
    // taşınan sandık / ceset
    if (opts.crate) {
      set('crate', T.b.copy(T.tor).multiply(T.a.compose(_v.set(0, 0.32, 0.38), _q.identity(), _s.set(1, 1, 1))));
      if (st.crateCol !== opts.crate) { st.crateCol = opts.crate; this.color(slot, 'crate', opts.crate); M.crate.instanceColor.needsUpdate = true; }
    } else set('crate', ZERO_M);
    set('body', opts.body ? T.b.copy(T.tor).multiply(T.a.compose(_v.set(0, 0.25, 0.45), _q.setFromEuler(_e.set(0, Math.PI / 2, 0)), _s.set(1, 1, 1))) : ZERO_M);
  }
  update(engine, alpha, dt, running) {
    const M = this.M, W = engine.world, alive = new Set();
    this.impacts.length = 0;
    for (const s of engine.sims) {
      alive.add(s.id);
      let slot = this.slots.get(s.id); if (slot === undefined) slot = this.assign(s);
      const st = this.rs.get(s.id); st.sim = s;
      if (s.hidden) { this.hideSlot(slot); st.x = s.x; st.z = s.z; continue; }
      const x = s.prevX + (s.x - s.prevX) * alpha, z = s.prevZ + (s.z - s.prevZ) * alpha;
      const d = Math.hypot(x - st.x, z - st.z); st.x = x; st.z = z;
      if (running) { st.t += dt; st.ph += d * 2.4; }
      const want = s.face ? Math.atan2(s.face.x - x, s.face.z - z) : s.heading;
      const dh = ((want - st.heading + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
      st.heading += dh * Math.min(1, dt * 10);
      let anim = s.anim; const body = s.carryCorpse != null, carrying = !body && s.carrying();
      if ((anim === 'walk' || anim === 'run') && (carrying || body)) anim = 'carry';
      if (anim === 'walk' && (s.hp < 45 || s.sick > 50)) anim = 'limp';
      if (anim === 'idle' && s.sick > 55) anim = 'sick';
      const combat = s.action === 'raid' || s.action === 'defend';
      if (!running && (anim === 'walk' || anim === 'run' || anim === 'carry' || anim === 'sneak' || anim === 'limp')) anim = 'idle';
      const res = AnimationManager.pose(anim, st.ph, st.t, s.id * 0.77, st.look.variant), tp = res.p, p = st.pose;
      const k = 1 - Math.exp(-dt * (res.cycle ? 22 : 9)); // vuruşlu hareketlerde keskin geçiş
      for (const key of AnimationManager.keys) p[key] += (tp[key] - p[key]) * k;
      // vuruş olayı: döngü vuruş anını geçince yonga/kıvılcım/ses
      if (res.cycle && running) {
        const imp = res.cycle.imp; if ((st.prevC < imp && res.c >= imp) || (st.prevC > res.c && res.c >= imp)) {
          const hx = x + Math.sin(st.heading) * 0.85, hz = z + Math.cos(st.heading) * 0.85;
          this.impacts.push({ type: anim, x: hx, z: hz, y: W.groundAt(hx, hz) + (anim === 'chop' ? 0.9 : anim === 'attack' ? 1.2 : 0.2), sim: s, face: s.face });
        }
        st.prevC = res.c;
      }
      if (anim === 'run' && running && Math.floor(st.ph / Math.PI) !== Math.floor(st.prevPh / Math.PI)) this.impacts.push({ type: 'step', x, z, y: W.groundAt(x, z) + 0.05 });
      st.prevPh = st.ph;
      // hastalık rengi
      const sb = s.sick > 40 ? 1 : 0; if (st.sickB !== sb) { st.sickB = sb; const c = C_SRGB(s.look.orc ? ORC_SKIN[s.look.skin] : SKIN[s.look.skin]); if (sb) c.lerp(C_SRGB(0xa8b890), 0.55); for (const kk of ['head', 'handL', 'handR', 'neck']) { M[kk].setColorAt(slot, c); M[kk].instanceColor.needsUpdate = true; } }
      const y = W.groundAt(x, z);
      if (this.showAura) {
        const al = this.auraMode === 'brain' ? { key: 'b:' + s.brain, color: (BRAINS[s.brain] || BRAINS.rules).color } : alignOf(s.morality);
        if (st.alignKey !== al.key) { st.alignKey = al.key; this.aura.setColorAt(slot, C_SRGB(al.color)); this.aura.instanceColor.needsUpdate = true; }
        const pulse = 1 + Math.sin(st.t * 3) * 0.06 * (Math.abs(s.morality) / 100);
        this.aura.setMatrixAt(slot, _m4.compose(_v.set(x, y + 0.05, z), _q.identity(), _s.setScalar(pulse * (0.8 + Math.abs(s.morality) / 250))));
      }
      const elder = s.age >= 62 && !combat, cane = elder && (anim === 'walk' || anim === 'limp' || anim === 'idle');
      let crate = 0;
      if (carrying && (anim === 'carry' || s.moving)) { const g = Object.keys(s.carry.items)[0] || (s.inv.wood >= 2 ? 'wood' : s.inv.stone >= 2 ? 'stone' : 'ironOre'); crate = GOODS[g] ? GOODS[g].color : 0xa07040; }
      this.draw(slot, s, st, x, y, z, p, anim, {
        hurt: engine.time - (s.hurtT ?? -99) <= 1 ? 1 : 0, elder, shield: combat && !s.look.orc,
        tool: combat || anim === 'attack' ? (s.look.orc ? 'cleaver' : 'sword') : cane ? 'cane' : TOOL_OF[anim], crate, body,
      });
    }
    // ölüm düşüşü: ölen Sim'in yuvası bir süre "düşme" pozuyla kalır, sonra ceset modeline devreder
    for (const id of [...this.slots.keys()]) if (!alive.has(id)) {
      const st = this.rs.get(id), corpse = st && st.sim && engine.health.corpses.find(c => c.simId === id);
      if (corpse && !this.dying.has(id)) { this.dying.set(id, { st, slot: this.slots.get(id), t: 0 }); this.slots.delete(id); this.slotSim[this.dying.get(id).slot] = null; this.rs.delete(id); }
      else if (!corpse) this.release(id);
    }
    for (const [id, D] of this.dying) {
      D.t += dt; const st = D.st, s = st.sim, p = st.pose, tp = AnimationManager.pose('die', 0, 0).p;
      const f = ease(clamp01(D.t / 0.9));
      for (const key of AnimationManager.keys) p[key] += (tp[key] - p[key]) * Math.min(1, dt * 6);
      p.lie = f; p.kL = 0.9 * (1 - f) + 0.5 * f;
      this.draw(D.slot, s, st, st.x, W.groundAt(st.x, st.z) - f * 0.05, st.z, p, 'die', { hurt: 0, elder: false, shield: false, tool: null, crate: 0, body: false });
      if (D.t > 1.4) { this.hideSlot(D.slot); this.free.push(D.slot); this.dying.delete(id); }
    }
    for (const k in M) M[k].instanceMatrix.needsUpdate = true;
    this.aura.visible = this.showAura; if (this.showAura) this.aura.instanceMatrix.needsUpdate = true;
  }
  renderPos(id) { return this.rs.get(id); }
}
