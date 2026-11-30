// =====================================================================
// ARAZİ, SU, GÖKYÜZÜ ve BULUTLAR
// =====================================================================
import * as THREE from 'three';
import { N, CELL, HALF, RNG, Noise, idx, lerp, smooth, clamp } from '../core/constants.js';
import { _col, srgb, _m4, _q, _e, _v, _s, mergeParts, trs, addGrain } from './materials.js';

export class TerrainView {
  constructor(scene, world) {
    this.w = world; const W = N + 1, n = W * W;
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    for (let vj = 0; vj <= N; vj++) for (let vi = 0; vi <= N; vi++) { const k = vj * W + vi; pos[k * 3] = vi * CELL - HALF; pos[k * 3 + 1] = world.vh[k]; pos[k * 3 + 2] = vj * CELL - HALF; }
    const ind = new Uint32Array(N * N * 6); let p = 0;
    for (let vj = 0; vj < N; vj++) for (let vi = 0; vi < N; vi++) { const a = vj * W + vi, b = a + 1, c = a + W, d = c + 1; ind[p++] = a; ind[p++] = c; ind[p++] = b; ind[p++] = b; ind[p++] = c; ind[p++] = d; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(new THREE.BufferAttribute(ind, 1)); g.computeVertexNormals();
    this.geo = g; this.mesh = new THREE.Mesh(g, addGrain(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0, flatShading: true }), 'ground', 0.9, 0.3));
    this.mesh.receiveShadow = true; this.mesh.name = 'terrain'; scene.add(this.mesh);
    this.noise = new Float32Array(n); const r = new RNG(42); for (let k = 0; k < n; k++) this.noise[k] = r.next();
    this.tv = -1; this.wv = -1; this.season = -1; this.lastColor = 0; this.recolor(0);
  }
  update(engine, now) {
    const W = this.w;
    if (W.terrainVersion !== this.tv) {
      this.tv = W.terrainVersion; const pos = this.geo.attributes.position;
      for (let k = 0; k < pos.count; k++) pos.array[k * 3 + 1] = W.vh[k];
      pos.needsUpdate = true; this.geo.computeVertexNormals(); this.wv = -1;
    }
    if ((W.wearVersion !== this.wv || engine.season !== this.season) && now - this.lastColor > 1.2) { this.recolor(engine.season); this.lastColor = now; }
  }
  recolor(season) {
    const W = this.w, Wd = N + 1, col = this.geo.attributes.color.array;
    this.wv = W.wearVersion; this.season = season;
    const grass = [[0.36, 0.56, 0.22], [0.42, 0.55, 0.2], [0.58, 0.5, 0.23], [0.74, 0.77, 0.78]][season];
    const grass2 = [[0.28, 0.47, 0.18], [0.33, 0.47, 0.16], [0.5, 0.38, 0.17], [0.62, 0.66, 0.68]][season];
    for (let vj = 0; vj <= N; vj++) for (let vi = 0; vi <= N; vi++) {
      const k = vj * Wd + vi, h = W.vh[k], nz = this.noise[k];
      // sample neighbouring cells for wear / occupancy
      let wear = 0, occ = 0, field = 0, cnt = 0;
      for (let dj = -1; dj <= 0; dj++) for (let di = -1; di <= 0; di++) {
        const i = vi + di, j = vj + dj; if (i < 0 || j < 0 || i >= N || j >= N) continue; const c = idx(i, j); cnt++;
        wear += W.wear[c]; const o = W.occ[c]; if (o >= 0) { occ++; if (!W.blocked[c]) field++; } else if (o === -3) wear += 60;
      }
      wear /= Math.max(1, cnt);
      let r, g, b;
      const t = nz * 0.5 + (Math.sin(vi * 0.31) * Math.cos(vj * 0.27)) * 0.25 + 0.25;
      r = lerp(grass[0], grass2[0], t); g = lerp(grass[1], grass2[1], t); b = lerp(grass[2], grass2[2], t);
      if (h < 0.15) { r = 0.42; g = 0.38; b = 0.28; }                  // riverbed
      else if (h < 0.9) { const s = smooth(0.9, 0.3, h); r = lerp(r, 0.76, s); g = lerp(g, 0.69, s); b = lerp(b, 0.5, s); } // sand
      if (h > 6) { const s = smooth(6, 11, h); r = lerp(r, 0.5, s); g = lerp(g, 0.48, s); b = lerp(b, 0.45, s); }   // rock
      if (h > 13) { const s = smooth(13, 17, h); r = lerp(r, 0.93, s); g = lerp(g, 0.94, s); b = lerp(b, 0.96, s); } // snow caps
      if (wear > 12) { const s = smooth(12, 80, wear); r = lerp(r, 0.56, s); g = lerp(g, 0.44, s); b = lerp(b, 0.3, s); } // dirt roads
      if (occ) { const s = occ / 4; r = lerp(r, field ? 0.45 : 0.52, s); g = lerp(g, field ? 0.33 : 0.42, s); b = lerp(b, field ? 0.2 : 0.3, s); }
      srgb(r * (0.94 + nz * 0.1), g * (0.94 + nz * 0.1), b * (0.94 + nz * 0.08));
      col[k * 3] = _col.r; col[k * 3 + 1] = _col.g; col[k * 3 + 2] = _col.b;
    }
    this.geo.attributes.color.needsUpdate = true;
  }
}

// Su: derinliğe göre renk/opaklık, kıyı köpüğü, dalgalanma ve gökyüzü yansıması (scene.environment)
export class WaterView {
  constructor(scene, world) {
    const SEG = 128;
    const g = new THREE.PlaneGeometry(N * CELL * 3.5, N * CELL * 3.5, SEG * 2, SEG * 2); g.rotateX(-Math.PI / 2); // adayı çevreleyen açık deniz
    const pos = g.attributes.position, depth = new Float32Array(pos.count);
    for (let k = 0; k < pos.count; k++) { const x = pos.getX(k), z = pos.getZ(k), out = Math.max(Math.abs(x), Math.abs(z)) > N; depth[k] = out ? 1 : clamp((0.15 - world.heightAt(x, z)) / 1.9, 0, 1); }
    g.setAttribute('aDepth', new THREE.BufferAttribute(depth, 1));
    const cv = document.createElement('canvas'); cv.width = cv.height = 128; const cx = cv.getContext('2d'); const img = cx.createImageData(128, 128);
    const nz = new Noise(new RNG(5));
    for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
      const h = (u, v) => nz.fbm(u / 16, v / 16, 3);
      const dx = h(x + 1, y) - h(x - 1, y), dy = h(x, y + 1) - h(x, y - 1); const o = (y * 128 + x) * 4;
      img.data[o] = 128 + dx * 600; img.data[o + 1] = 128 + dy * 600; img.data[o + 2] = 255; img.data[o + 3] = 255;
    }
    cx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(cv); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(84, 84);
    this.uniforms = { uTime: { value: 0 }, uShallow: { value: new THREE.Color(0x4fa3a8) }, uDeep: { value: new THREE.Color(0x1d4f78) }, uRain: { value: 0 } };
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.9, normalMap: tex, normalScale: new THREE.Vector2(0.55, 0.55), envMapIntensity: 1.25 });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.uniforms);
      sh.vertexShader = 'uniform float uTime; attribute float aDepth; varying float vDepth;\n' + sh.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n vDepth = aDepth; transformed.y += (sin(position.x*0.35+uTime*1.3)*0.06 + cos(position.z*0.28+uTime*1.1)*0.06) * (0.4 + aDepth);');
      sh.fragmentShader = 'uniform vec3 uShallow; uniform vec3 uDeep; uniform float uTime; uniform float uRain; varying float vDepth;\n' + sh.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
          float foam = smoothstep(0.12, 0.0, vDepth) * (0.55 + 0.45*sin(uTime*2.0 + vViewPosition.x*0.8));
          diffuseColor.rgb = mix(uShallow, uDeep, smoothstep(0.0, 0.8, vDepth));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92,0.95,0.95), foam*0.55);
          diffuseColor.a = mix(0.55, 0.93, smoothstep(0.0, 0.5, vDepth));`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = clamp(roughnessFactor + uRain*0.25, 0.0, 1.0);');
    };
    this.tex = tex; this.mat = m; this.mesh = new THREE.Mesh(g, m); this.mesh.position.y = 0.02; this.mesh.receiveShadow = true; scene.add(this.mesh);
  }
  update(t, wind, rain) { this.uniforms.uTime.value = t; this.uniforms.uRain.value = rain; this.tex.offset.x = t * (0.01 + wind * 0.01); this.tex.offset.y = t * 0.02; this.mat.normalScale.setScalar(0.45 + wind * 0.35 + rain * 0.3); }
}

// Gökyüzü: degrade + güneş halesi + ufuk pusu; ortam haritası için ayrı sahnede kopyası tutulur
const SKY_VS = 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }';
const SKY_FS = `uniform vec3 top; uniform vec3 horizon; uniform vec3 ground; uniform vec3 sunDir; uniform vec3 sunCol; uniform float glow; varying vec3 vP;
void main(){
  vec3 d = normalize(vP);
  float t = clamp(d.y*1.6+0.1,0.0,1.0);
  vec3 c = mix(horizon, top, pow(t,0.7));
  c = mix(c, ground, smoothstep(0.02, -0.25, d.y));
  float sd = max(dot(d, normalize(sunDir)), 0.0);
  c += sunCol * (pow(sd, 6.0)*0.35 + pow(sd, 64.0)*0.6) * glow;
  c += horizon * pow(1.0 - abs(d.y), 8.0) * 0.12;
  gl_FragColor = vec4(c,1.0);
  #include <colorspace_fragment>
}`;
export class SkyView {
  constructor(scene) {
    this.uniforms = { top: { value: new THREE.Color(0x4a7fc0) }, horizon: { value: new THREE.Color(0xbcd6ea) }, ground: { value: new THREE.Color(0x5a6a5a) },
      sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color(0xffe2b0) }, glow: { value: 1 } };
    const mk = () => new THREE.ShaderMaterial({ uniforms: this.uniforms, side: THREE.BackSide, depthWrite: false, fog: false, vertexShader: SKY_VS, fragmentShader: SKY_FS });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(700, 32, 16), mk()); this.dome.renderOrder = -10; this.dome.frustumCulled = false; scene.add(this.dome);
    this.envScene = new THREE.Scene(); this.envScene.add(new THREE.Mesh(new THREE.SphereGeometry(40, 32, 16), mk()));
    const sp = [], sz = []; const r = new RNG(9); for (let k = 0; k < 1800; k++) { const u = r.next() * 2 - 1, a = r.next() * 6.283, s = Math.sqrt(1 - u * u); if (u < 0.05) continue; sp.push(Math.cos(a) * s * 650, u * 650, Math.sin(a) * s * 650); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 1.7, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false })); this.stars.frustumCulled = false; scene.add(this.stars);
    this.sun = new THREE.Mesh(new THREE.SphereGeometry(16, 16, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff1c0).multiplyScalar(6), fog: false, toneMapped: true })); scene.add(this.sun);
    this.moon = new THREE.Mesh(new THREE.SphereGeometry(10, 16, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xdde6f5).multiplyScalar(1.6), fog: false })); scene.add(this.moon);
  }
}

// Bulutlar: rüzgârla süzülen, güneşle aydınlanan, gölge düşüren kümeler
export class CloudLayer {
  constructor(scene, shadows) {
    const variants = [];
    const r = new RNG(21);
    for (let v = 0; v < 3; v++) {
      const parts = []; const n = 6 + v * 2;
      for (let k = 0; k < n; k++) { const a = r.next() * 6.28, d = r.next() * 9; parts.push([new THREE.IcosahedronGeometry(4 + r.next() * 4, 1), trs(Math.cos(a) * d * 1.6, r.next() * 2.5, Math.sin(a) * d, 0, 0, 0, 1.3, 0.7, 1)]); }
      variants.push(mergeParts(parts));
    }
    this.mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, flatShading: true, transparent: true, opacity: 0.92, depthWrite: true });
    this.N = 60; this.items = [];
    this.meshes = variants.map(g => { const m = new THREE.InstancedMesh(g, this.mat, this.N); m.castShadow = shadows; m.receiveShadow = false; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); return m; });
    for (let k = 0; k < this.N * 3; k++) this.items.push({ mesh: k % 3, slot: Math.floor(k / 3), x: r.range(-380, 380), z: r.range(-380, 380), y: r.range(85, 135), s: r.range(0.8, 1.8), rot: r.next() * 6.28, th: r.next(), cur: 0 });
    this.cover = 0.3;
  }
  update(dt, wind, cover, sunI, night, storm) {
    this.cover += (cover - this.cover) * Math.min(1, dt * 0.25);
    const vx = (2 + wind * 9) * dt, vz = (0.8 + wind * 3) * dt;
    for (const it of this.items) {
      it.x += vx; it.z += vz; if (it.x > 400) it.x -= 800; if (it.z > 400) it.z -= 800;
      const want = it.th < this.cover ? 1 : 0; it.cur += (want - it.cur) * Math.min(1, dt * 0.4);
      const s = it.s * it.cur;
      _m4.compose(_v.set(it.x, it.y, it.z), _q.setFromEuler(_e.set(0, it.rot, 0)), _s.set(s, s * (0.8 + storm * 0.5), s));
      this.meshes[it.mesh].setMatrixAt(it.slot, _m4);
    }
    for (const m of this.meshes) m.instanceMatrix.needsUpdate = true;
    const g = lerp(1, 0.42, storm) * lerp(1, 0.25, night);
    this.mat.color.setRGB(g, g, g * (1 + night * 0.15));
    this.mat.emissive.setRGB(0.04 * night, 0.05 * night, 0.08 * night);
  }
}
