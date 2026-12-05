// Sim model galerisi: simülasyon olmadan, sahte Sim'lerle tüm beden çeşitlerini ve uç pozları dizer.
// Hem tasarım hem görsel regresyon için (tools/gallery.html).
import * as THREE from 'three';
import { CharacterView, AnimationManager, morphOf } from '../js/render/characters.js';

const Q = new URLSearchParams(location.search), view = Q.get('view') || 'front', focus = Q.has('focus') ? +Q.get('focus') : null, lodQ = +(Q.get('lod') || 0);
const R = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); R.setPixelRatio(Math.min(2, devicePixelRatio)); R.setSize(innerWidth, innerHeight);
R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap; R.toneMapping = THREE.ACESFilmicToneMapping; R.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(R.domElement);
const S = new THREE.Scene(); S.background = new THREE.Color(0x4a5866);
S.add(new THREE.HemisphereLight(0xcfe0ff, 0x5a4a38, 1.1));
const sun = new THREE.DirectionalLight(0xfff0dc, 2.4); sun.position.set(6, 12, 9); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 10, bottom: -10, near: 1, far: 40 }); sun.shadow.bias = -0.0005; S.add(sun); S.add(sun.target);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 40), new THREE.MeshStandardMaterial({ color: 0x55603e, roughness: 1 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; S.add(ground);
const cv = new CharacterView(S, { model: Q.get('chars') === 'parts' ? 'parts' : 'skinned', webgl2: true });
const cam = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.1, 200);

let nid = 1;
const sim = (o = {}) => ({ id: nid++, sex: 'm', age: 32, x: 0, z: 0, heading: 0, hunger: 80, skills: {}, pregnantUntil: 0, pregnant: false, ...o, look: { orc: false, height: 1, girth: 1, hat: 0, skin: 1, shirt: 1, pants: 1, hair: 1, ...(o.look || {}) } });
// 0. satır: beden çeşitleri; 1. satır: pozlar
const ROWS = [[
  ['Erkek', sim({ look: { shirt: 1 } })],
  ['Kadın', sim({ sex: 'f', look: { shirt: 4, hair: 2 } })],
  ['Demirci (kas)', sim({ skills: { smithing: 2.6 }, look: { girth: 1.1, shirt: 9, skin: 2 } })],
  ['Kilolu', sim({ look: { girth: 1.18, shirt: 10, hair: 0 } })],
  ['Aç / zayıf', sim({ hunger: 5, starveMin: 900, look: { girth: 0.9, shirt: 5 } })],
  ['Yaşlı erkek', sim({ age: 74, look: { hair: 4, shirt: 3 } })],
  ['Yaşlı kadın', sim({ sex: 'f', age: 71, look: { hair: 4, shirt: 8 } })],
  ['Gebe', sim({ sex: 'f', pregnant: true, look: { shirt: 2, hair: 3 } })],
  ['Kız çocuk 6', sim({ sex: 'f', age: 6, look: { shirt: 6 } }), { bare: true }],
  ['Oğlan 10', sim({ age: 10, look: { shirt: 7 } })],
  ['Genç kız 14', sim({ sex: 'f', age: 14, look: { shirt: 11 } })],
  ['Ork erkek', sim({ look: { orc: true, height: 1.18, girth: 1.3, skin: 0, shirt: 3 } })],
  ['Ork kadın', sim({ sex: 'f', look: { orc: true, height: 1.12, girth: 1.2, skin: 2, shirt: 5 } })],
  ['Kucakta bebek', sim({ sex: 'f', look: { shirt: 0 } }), { baby: { back: false } }],
  ['Sırtta bebek', sim({ sex: 'f', look: { shirt: 2 } }), { baby: { back: true }, anim: 'farm', cyc: 0.3, tool: 'hoe' }],
], [
  ['Yürüme', sim(), { anim: 'walk', ph: 1.2 }],
  ['Koşma', sim({ sex: 'f' }), { anim: 'run', ph: 0.9 }],
  ['Balta', sim(), { anim: 'chop', cyc: 0.36, tool: 'axe' }],
  ['Kazma', sim({ skills: { mining: 2 } }), { anim: 'mine', cyc: 0.42, tool: 'pick' }],
  ['Kılıç + kalkan', sim(), { anim: 'attack', cyc: 0.3, tool: 'sword', shield: true }],
  ['Ork satır', sim({ look: { orc: true, height: 1.2, girth: 1.35, skin: 3 } }), { anim: 'attack', cyc: 0.38, tool: 'cleaver' }],
  ['Oturma', sim({ sex: 'f' }), { anim: 'sit' }],
  ['Uyku', sim(), { anim: 'sleep' }],
  ['Kollar yukarı', sim(), { anim: 'idle', p: { aL: -3, aR: -3, eL: 0.2, eR: 0.2 } }],
  ['Derin çömelme', sim(), { anim: 'idle', p: { kL: 2.3, kR: 2.3, lL: -1.4, lR: -1.4, sit: 0.25, tor: 0.5 } }],
  ['Burgu', sim(), { anim: 'idle', p: { headYaw: 1.1, yaw: 0.9, tor: 0.9, aL: 1.2, aR: -2.2, eL: 2.4, eR: 2.6, aLz: 1.2, aRz: -1.4 } }],
  ['İşaret', sim(), { anim: 'talk', hand: 'point' }],
  ['Yumruk', sim(), { anim: 'idle', hand: 'fist', p: { aR: -1.4, eR: 1.8 } }],
  ['Sandık', sim(), { anim: 'carry', ph: 0.5, crate: 0xa07040 }],
  ['Bastonlu yaşlı', sim({ age: 78, look: { hair: 4 } }), { anim: 'walk', ph: 0.6, tool: 'cane', elder: true }],
]];
const HANDS = { point: [0.9, 0.08, 1.6], fist: [1.1, 1.9, 1.95], grip: [0.95, 1.55, 1.65] };
const items = [];
ROWS.forEach((row, r) => row.forEach(([label, s, o = {}], i) => {
  const x = (i - (row.length - 1) / 2) * 1.35, z = r === 0 ? 0 : -3.2; s.x = x; s.z = z;
  const slot = cv.assign(s), st = cv.rs.get(s.id);
  st.look.bare = !!o.bare; st.mv = morphOf(s, null);
  const anim = o.anim || 'idle', res = AnimationManager.pose(anim, o.ph || 0, 1.3, s.id * 0.77, 0, o.cyc ?? null), p = { ...res.p, ...(o.p || {}) };
  if (o.baby && !o.baby.back) { p.aL = p.aR = -0.42; p.eL = p.eR = 1.5; p.aLz = 0.32; p.aRz = -0.32; }
  const hr = o.hand ? HANDS[o.hand] : o.tool ? HANDS.grip : o.crate ? [0.8, 1.15, 1.25] : [0.3, 0.38, 0.52], hl = o.shield ? HANDS.grip : o.crate || (o.baby && !o.baby.back) ? [0.8, 1.15, 1.25] : o.hand === 'fist' ? HANDS.fist : [0.3, 0.38, 0.52];
  st.hc = [...hl, ...hr]; st.heading = 0;
  cv.B.lod(slot, lodQ);
  cv.draw(slot, s, st, x, 0, z, p, anim, { hurt: 0, elder: !!o.elder, shield: !!o.shield, tool: o.tool || null, crate: o.crate || 0, body: false, baby: o.baby || null, blink: false });
  items.push({ label, x, z, slot });
}));
cv.B.flush(Math.max(...items.map(i => i.slot)));
// kamera
const rowSel = Q.has('row') ? +Q.get('row') : null;
let tgt = new THREE.Vector3(0, 0.95, rowSel === 1 ? -3.2 : rowSel === 0 ? 0 : -1.6), dist = rowSel == null ? 25 : 21;
if (focus != null && items[focus]) { tgt.set(items[focus].x, 0.9, items[focus].z); dist = 4.8; }
const dir = { front: [0, 0.18, 1], side: [1, 0.15, 0.02], back: [0, 0.2, -1], top: [0.2, 1.4, 0.6], three: [0.75, 0.3, 0.75] }[view] || [0, 0.18, 1];
const d = new THREE.Vector3(...dir).normalize().multiplyScalar(dist); cam.position.copy(tgt).add(d); cam.lookAt(tgt);
sun.target.position.copy(tgt); sun.position.copy(tgt).add(new THREE.Vector3(6, 12, 9));
R.render(S, cam);
// etiketler
for (const it of items) { const v = new THREE.Vector3(it.x, it.z === 0 ? 2.35 : 2.35, it.z).project(cam); if (v.z > 1) continue; const el = document.createElement('div'); el.textContent = it.label; el.style.cssText = `position:fixed;left:${(v.x + 1) / 2 * innerWidth}px;top:${(1 - v.y) / 2 * innerHeight}px;transform:translate(-50%,-100%);font-size:11px;color:#fff;text-shadow:0 1px 2px #000;white-space:nowrap`; document.body.appendChild(el); }
if (focus != null) document.getElementById('hud').style.display = 'none';
window.GALLERY = { cv, items, ready: true, info: cv.B.info ? cv.B.info() : null };
