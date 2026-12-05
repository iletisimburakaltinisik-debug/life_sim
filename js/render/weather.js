// =====================================================================
// HAVA & ATMOSFER EFEKTLERİ: yağmur, kar, şimşek, ateş böcekleri,
// sonbahar yaprakları ve kuş sürüleri
// =====================================================================
import * as THREE from 'three';
import { RNG, clamp, lerp } from '../core/constants.js';
import { _m4, _q, _e, _v, _s, mergeParts, trs } from './materials.js';
import { Particles } from './particles.js';

const R = 70; // efekt kutusunun yarıçapı (kamera hedefi etrafında)

export class WeatherFX {
  constructor(scene, density = 1) {
    this.scene = scene; const r = new RNG(77);
    // --- yağmur: çizgi parçaları ---
    this.rainN = Math.round(4200 * density);
    const rp = new Float32Array(this.rainN * 6); this.rain = [];
    for (let i = 0; i < this.rainN; i++) this.rain.push({ x: r.range(-R, R), y: r.range(0, 60), z: r.range(-R, R), v: r.range(38, 50) });
    this.rainGeo = new THREE.BufferGeometry(); this.rainGeo.setAttribute('position', new THREE.BufferAttribute(rp, 3).setUsage(THREE.DynamicDrawUsage));
    this.rainMesh = new THREE.LineSegments(this.rainGeo, new THREE.LineBasicMaterial({ color: 0xaec4d8, transparent: true, opacity: 0, depthWrite: false }));
    this.rainMesh.frustumCulled = false; scene.add(this.rainMesh);
    // --- kar ---
    this.snowN = Math.round(3000 * density);
    const sp = new Float32Array(this.snowN * 3); this.snow = [];
    for (let i = 0; i < this.snowN; i++) this.snow.push({ x: r.range(-R, R), y: r.range(0, 50), z: r.range(-R, R), v: r.range(2.2, 4), ph: r.next() * 6.28 });
    this.snowGeo = new THREE.BufferGeometry(); this.snowGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3).setUsage(THREE.DynamicDrawUsage));
    this.snowMesh = new THREE.Points(this.snowGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.5, transparent: true, opacity: 0, depthWrite: false }));
    this.snowMesh.frustumCulled = false; if (!Particles.noPoints) scene.add(this.snowMesh);
    // --- ateş böcekleri (yaz/ilkbahar geceleri) ---
    this.flyN = 220; const fp = new Float32Array(this.flyN * 3); this.flies = [];
    for (let i = 0; i < this.flyN; i++) this.flies.push({ x: r.range(-R, R), z: r.range(-R, R), h: r.range(0.4, 2.2), ph: r.next() * 6.28, sp: r.range(0.3, 0.9) });
    this.flyGeo = new THREE.BufferGeometry(); this.flyGeo.setAttribute('position', new THREE.BufferAttribute(fp, 3).setUsage(THREE.DynamicDrawUsage));
    this.flyMesh = new THREE.Points(this.flyGeo, new THREE.PointsMaterial({ color: new THREE.Color(0xd8ff70).multiplyScalar(4), size: 0.22, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: true }));
    this.flyMesh.frustumCulled = false; if (!Particles.noPoints) scene.add(this.flyMesh);
    // --- sonbahar yaprakları ---
    this.leafN = 500; const lp = new Float32Array(this.leafN * 3), lc = new Float32Array(this.leafN * 3); this.leaves = [];
    const lcol = [0xd9822b, 0xc0501f, 0xe6b33a, 0x9a3a1a].map(h => new THREE.Color(h));
    for (let i = 0; i < this.leafN; i++) { this.leaves.push({ x: r.range(-R, R), y: r.range(0, 14), z: r.range(-R, R), v: r.range(0.6, 1.4), ph: r.next() * 6.28 }); const c = lcol[i % 4]; lc.set([c.r, c.g, c.b], i * 3); }
    this.leafGeo = new THREE.BufferGeometry(); this.leafGeo.setAttribute('position', new THREE.BufferAttribute(lp, 3).setUsage(THREE.DynamicDrawUsage)); this.leafGeo.setAttribute('color', new THREE.BufferAttribute(lc, 3));
    this.leafMesh = new THREE.Points(this.leafGeo, new THREE.PointsMaterial({ size: 0.28, vertexColors: true, transparent: true, opacity: 0, depthWrite: false }));
    this.leafMesh.frustumCulled = false; if (!Particles.noPoints) scene.add(this.leafMesh);
    // --- kuşlar: kanat çırpan V şekilleri ---
    const wing = mergeParts([[new THREE.BoxGeometry(0.9, 0.04, 0.28), trs(0.45, 0, 0)]]);
    const body = new THREE.BoxGeometry(0.14, 0.12, 0.5);
    const bm = new THREE.MeshStandardMaterial({ color: 0x2a2622, roughness: 0.9, flatShading: true });
    this.birdN = 26;
    this.birdBody = new THREE.InstancedMesh(body, bm, this.birdN); this.wingL = new THREE.InstancedMesh(wing, bm, this.birdN); this.wingR = new THREE.InstancedMesh(wing, bm, this.birdN);
    for (const m of [this.birdBody, this.wingL, this.wingR]) { m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); }
    this.flocks = [0, 1, 2].map(k => ({ cx: r.range(-80, 80), cz: r.range(-80, 80), rad: r.range(30, 60), h: r.range(26, 40), sp: r.range(0.12, 0.2) * (k % 2 ? 1 : -1), ph: r.next() * 6.28 }));
    this.birds = []; for (let i = 0; i < this.birdN; i++) this.birds.push({ f: i % 3, off: new THREE.Vector3(r.range(-5, 5), r.range(-2, 2), r.range(-5, 5)), ph: r.next() * 6.28 });
    this.mat4 = new THREE.Matrix4(); this.tmp = new THREE.Matrix4();
    this.lightning = 0; this.nextBolt = 5; this.rainA = 0; this.snowA = 0; this.flyA = 0; this.leafA = 0; this.birdA = 1;
  }
  update(dt, t, center, w, env) {
    const { rain, snow, wind, storm } = w, { night, season, groundAt } = env;
    this.rainA += (rain - this.rainA) * Math.min(1, dt * 0.6); this.snowA += (snow - this.snowA) * Math.min(1, dt * 0.6);
    const fliesWant = night > 0.6 && (season === 0 || season === 1) && rain < 0.2 ? 1 : 0;
    this.flyA += (fliesWant - this.flyA) * Math.min(1, dt * 0.5);
    const leafWant = season === 2 ? 0.6 + wind * 0.4 : 0; this.leafA += (leafWant - this.leafA) * Math.min(1, dt * 0.3);
    const birdWant = night < 0.4 && season !== 3 && storm < 0.5 ? 1 : 0; this.birdA += (birdWant - this.birdA) * Math.min(1, dt * 0.3);
    const cx = center.x, cz = center.z, cy = center.y;
    const wrap = (p) => { if (p.x - cx > R) p.x -= 2 * R; else if (p.x - cx < -R) p.x += 2 * R; if (p.z - cz > R) p.z -= 2 * R; else if (p.z - cz < -R) p.z += 2 * R; };
    // yağmur
    this.rainMesh.visible = this.rainA > 0.02;
    if (this.rainMesh.visible) {
      const a = this.rainGeo.attributes.position.array, n = Math.floor(this.rainN * clamp(this.rainA, 0, 1)), wx = wind * 4;
      for (let i = 0; i < this.rainN; i++) {
        const p = this.rain[i];
        if (i < n) { p.y -= p.v * dt; p.x += wx * dt; if (p.y < 0) { p.y += 55 + Math.random() * 5; p.x = cx + (Math.random() * 2 - 1) * R; p.z = cz + (Math.random() * 2 - 1) * R; } wrap(p); }
        const y = cy + p.y - 8, o = i * 6, len = i < n ? 0.9 : 0;
        a[o] = p.x; a[o + 1] = y; a[o + 2] = p.z; a[o + 3] = p.x - wx * 0.02; a[o + 4] = y - len; a[o + 5] = p.z;
      }
      this.rainGeo.attributes.position.needsUpdate = true;
      this.rainMesh.material.opacity = 0.42 * this.rainA * (1 - night * 0.5);
    }
    // kar
    this.snowMesh.visible = this.snowA > 0.02;
    if (this.snowMesh.visible) {
      const a = this.snowGeo.attributes.position.array;
      for (let i = 0; i < this.snowN; i++) {
        const p = this.snow[i]; p.y -= p.v * dt; p.x += (Math.sin(t * 0.8 + p.ph) * 0.6 + wind * 2) * dt; p.z += Math.cos(t * 0.6 + p.ph) * 0.4 * dt;
        if (p.y < 0) { p.y += 50; p.x = cx + (Math.random() * 2 - 1) * R; p.z = cz + (Math.random() * 2 - 1) * R; }
        wrap(p); a[i * 3] = p.x; a[i * 3 + 1] = cy + p.y - 6; a[i * 3 + 2] = p.z;
      }
      this.snowGeo.attributes.position.needsUpdate = true; this.snowMesh.material.opacity = 0.9 * this.snowA;
    }
    // ateş böcekleri
    this.flyMesh.visible = this.flyA > 0.02;
    if (this.flyMesh.visible) {
      const a = this.flyGeo.attributes.position.array;
      for (let i = 0; i < this.flyN; i++) {
        const f = this.flies[i]; f.x += Math.sin(t * f.sp + f.ph) * dt * 0.8; f.z += Math.cos(t * f.sp * 1.3 + f.ph) * dt * 0.8; wrap(f);
        a[i * 3] = f.x; a[i * 3 + 1] = groundAt(f.x, f.z) + f.h + Math.sin(t * 2 + f.ph) * 0.3; a[i * 3 + 2] = f.z;
      }
      this.flyGeo.attributes.position.needsUpdate = true; this.flyMesh.material.opacity = this.flyA * (0.55 + 0.45 * Math.sin(t * 3.3));
    }
    // yapraklar
    this.leafMesh.visible = this.leafA > 0.02;
    if (this.leafMesh.visible) {
      const a = this.leafGeo.attributes.position.array;
      for (let i = 0; i < this.leafN; i++) {
        const p = this.leaves[i]; p.y -= p.v * dt; p.x += (Math.sin(t * 1.7 + p.ph) * 1.2 + wind * 3) * dt; p.z += Math.cos(t * 1.3 + p.ph) * 0.8 * dt;
        if (p.y < 0) { p.y += 14; p.x = cx + (Math.random() * 2 - 1) * R; p.z = cz + (Math.random() * 2 - 1) * R; }
        wrap(p); a[i * 3] = p.x; a[i * 3 + 1] = groundAt(p.x, p.z) + p.y; a[i * 3 + 2] = p.z;
      }
      this.leafGeo.attributes.position.needsUpdate = true; this.leafMesh.material.opacity = this.leafA;
    }
    // kuşlar
    const bvis = this.birdA > 0.02; this.birdBody.visible = this.wingL.visible = this.wingR.visible = bvis;
    if (bvis) {
      for (const f of this.flocks) f.ph += f.sp * dt;
      for (let i = 0; i < this.birdN; i++) {
        const b = this.birds[i], f = this.flocks[b.f];
        const x = f.cx + Math.cos(f.ph) * f.rad + b.off.x, z = f.cz + Math.sin(f.ph) * f.rad + b.off.z, y = f.h + b.off.y + Math.sin(t + b.ph) * 0.8;
        const head = Math.atan2(-Math.sin(f.ph) * Math.sign(f.sp), Math.cos(f.ph) * Math.sign(f.sp));
        const sc = this.birdA, flap = Math.sin(t * 9 + b.ph) * 0.7;
        this.mat4.compose(_v.set(x, y, z), _q.setFromEuler(_e.set(0, head, 0)), _s.setScalar(sc));
        this.birdBody.setMatrixAt(i, this.mat4);
        this.wingR.setMatrixAt(i, this.tmp.copy(this.mat4).multiply(_m4.makeRotationZ(flap)));
        this.wingL.setMatrixAt(i, this.tmp.copy(this.mat4).multiply(_m4.makeRotationY(Math.PI)).multiply(_m4.makeRotationZ(flap)));
      }
      for (const m of [this.birdBody, this.wingL, this.wingR]) m.instanceMatrix.needsUpdate = true;
    }
    // şimşek
    this.lightning = Math.max(0, this.lightning - dt * 4);
    if (storm > 0.5) { this.nextBolt -= dt; if (this.nextBolt <= 0) { this.lightning = 1; this.nextBolt = 3 + Math.random() * 9; } }
    return this.lightning > 0 ? (Math.random() < 0.7 ? this.lightning : this.lightning * 0.3) : 0;
  }
}
