// =====================================================================
// RENDERER (sahne kurulumu, gün döngüsü aydınlatması, IBL, post-processing,
// dinamik ışık havuzu, hava efektleri, seçim ve kare senkronizasyonu)
// =====================================================================
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { CELL, RNG, clamp, lerp, smooth, cellX } from '../core/constants.js';
import { MAT, GEO, GLOBAL_U, initMaterials, initGeometries, mergeParts, trs } from './materials.js';
import { TerrainView, WaterView, SkyView, CloudLayer } from './environment.js';
import { VegetationView } from './vegetation.js';
import { BuildingView } from './buildings.js';
import { CharacterView } from './characters.js';
import { Particles } from './particles.js';
import { WeatherFX } from './weather.js';
import { DeadView } from './dead.js';
import { CameraController } from './camera.js';
import { Debris } from './physics/debris.js';
import { WindField } from './physics/wind.js';
import { ClothSet, RippleView, FootprintView } from './physics/worldfx.js';
import { toCell, idx } from '../core/constants.js';

export const QUALITY = {
  low:    { name: 'Düşük',  pr: 1,    shadow: 1024, soft: false, bloom: false, grass: 3000, fx: 0.4, cloudShadow: false, envEvery: 6, lights: 2 },
  medium: { name: 'Orta',   pr: 1.25, shadow: 2048, soft: true,  bloom: true,  grass: 6000, fx: 0.65, cloudShadow: false, envEvery: 4, lights: 4 },
  high:   { name: 'Yüksek', pr: 1.5,  shadow: 2048, soft: true,  bloom: true,  grass: 9000, fx: 0.85, cloudShadow: true,  envEvery: 2.5, lights: 6 },
  ultra:  { name: 'Ultra',  pr: 2,    shadow: 4096, soft: true,  bloom: true,  grass: 14000, fx: 1,    cloudShadow: true,  envEvery: 1.5, lights: 8 },
};

// Renk derecelendirme: vinyet, doygunluk, kontrast ve günün saatine göre ton (OutputPass sonrası, sRGB uzayında)
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uVig: { value: 0.32 }, uSat: { value: 1.08 }, uContrast: { value: 1.04 }, uTint: { value: new THREE.Vector3(1, 1, 1) }, uFlash: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uVig; uniform float uSat; uniform float uContrast; uniform vec3 uTint; uniform float uFlash; varying vec2 vUv;
  void main(){
    vec4 c = texture2D(tDiffuse, vUv);
    float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
    c.rgb = mix(vec3(l), c.rgb, uSat);
    c.rgb = (c.rgb - 0.5) * uContrast + 0.5;
    c.rgb *= uTint;
    vec2 d = vUv - 0.5; float v = smoothstep(0.85, 0.2, length(d * vec2(1.0, 0.85)));
    c.rgb *= mix(1.0 - uVig, 1.0, v);
    c.rgb += uFlash * vec3(0.75, 0.8, 1.0);
    gl_FragColor = vec4(clamp(c.rgb, 0.0, 1.0), c.a);
  }`,
};

export class Renderer3D {
  // Arka uç seçimi: 'webgpu' (deneysel; tarayıcı desteklemezse veya hata olursa WebGL'e düşer) ya da 'webgl'
  static async create(engine, container, gfx = {}) {
    if (gfx.backend === 'webgpu') {
      try {
        if (!navigator.gpu) throw new Error('Bu tarayıcı WebGPU desteklemiyor');
        const { default: WebGPURenderer } = await import('three/addons/renderers/webgpu/WebGPURenderer.js');
        const R = new WebGPURenderer({ antialias: true }); await R.init();
        // ön test: tipik nesnelerle (instanced, vertex renkli, nokta) deneme çizimi; hata verirse WebGL'e düş
        const ts = new THREE.Scene(), tc = new THREE.PerspectiveCamera(50, 1, 0.1, 100); tc.position.set(0, 0, 5);
        const sg = new THREE.SphereGeometry(1, 32, 16); sg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(sg.attributes.position.count * 3).fill(1), 3));
        ts.add(new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ vertexColors: true })));
        const im = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial(), 64); for (let i = 0; i < 64; i++) im.setColorAt(i, new THREE.Color(1, 1, 1)); ts.add(im, new THREE.DirectionalLight());
        R.setSize(64, 64); await R.render(ts, tc);
        sg.dispose();
        Particles.basic = true; Particles.noPoints = true;
        const r3 = new Renderer3D(engine, container, { ...gfx, _renderer: R }); r3.backend = 'WebGPU (deneysel)'; return r3;
      } catch (err) { console.warn('WebGPU başlatılamadı, WebGL kullanılıyor:', err); Particles.basic = false; Particles.noPoints = false; const r3 = new Renderer3D(engine, container, gfx); r3.backend = 'WebGL (WebGPU başarısız: ' + err.message + ')'; return r3; }
    }
    const r3 = new Renderer3D(engine, container, gfx); r3.backend = 'WebGL'; return r3;
  }
  constructor(engine, container, gfx = {}) {
    this.engine = engine; initMaterials(); initGeometries();
    this.gfx = gfx; const Q = this.Q = QUALITY[gfx.quality] || QUALITY.high;
    const R = this.renderer = gfx._renderer || new THREE.WebGLRenderer({ antialias: !Q.bloom, powerPreference: 'high-performance' });
    this.gpu = !!R.isWebGPURenderer;
    R.setPixelRatio(Math.min(window.devicePixelRatio, Q.pr)); R.setSize(container.clientWidth, container.clientHeight);
    R.shadowMap.enabled = true; R.shadowMap.type = Q.soft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.0;
    container.appendChild(R.domElement);
    const S = this.scene = new THREE.Scene(); S.fog = new THREE.Fog(0xbcd6ea, 140, 460);
    this.camera = new THREE.PerspectiveCamera(48, container.clientWidth / container.clientHeight, 0.5, 1800);
    this.hemi = new THREE.HemisphereLight(0xcfe4ff, 0x5a4a32, 0.3); S.add(this.hemi);
    const sun = this.sun = new THREE.DirectionalLight(0xfff2dd, 2.6); sun.castShadow = true; sun.shadow.mapSize.set(Q.shadow, Q.shadow);
    Object.assign(sun.shadow.camera, { left: -95, right: 95, top: 95, bottom: -95, near: 1, far: 460 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.035; sun.shadow.radius = 3; sun.shadow.camera.updateProjectionMatrix();
    S.add(sun); S.add(sun.target);
    this.moonLight = new THREE.DirectionalLight(0x8fa8d8, 0.3); S.add(this.moonLight); S.add(this.moonLight.target);
    const W = engine.world;
    this.terrain = new TerrainView(S, W); this.water = new WaterView(S, W); this.sky = new SkyView(S);
    this.clouds = gfx.clouds !== false ? new CloudLayer(S, Q.cloudShadow) : null;
    this.veg = new VegetationView(S, W, Q.grass);
    // Sim modeli: iskeletli tek ağ + LOD (WebGL2); WebGPU'da ya da seçilirse eski parçalı model
    this.chars = new CharacterView(S, { model: this.gpu ? 'parts' : (gfx.charModel || 'skinned'), webgl2: !this.gpu && !!(R.capabilities && R.capabilities.isWebGL2),
      lod: { low: [40, 100], medium: [52, 125], high: [65, 150], ultra: [90, 200] }[gfx.quality] });
    this.smoke = new Particles(S, 520, 0xb8b4ae, false, true); this.sparks = new Particles(S, 220, new THREE.Color(0xffa040).multiplyScalar(4), true, false);
    this.goodFx = new Particles(S, 260, new THREE.Color(0xffd56a).multiplyScalar(3), true, true); this.crimeFx = new Particles(S, 260, new THREE.Color(0xff3030).multiplyScalar(2.5), true, false); this.loveFx = new Particles(S, 200, new THREE.Color(0xff6fa8).multiplyScalar(2.5), true, true);
    this.chips = { wood: new Particles(S, 500, 0x9a6a3a, false, false), stone: new Particles(S, 400, 0x8f8a82, false, false), dirt: new Particles(S, 400, 0x5e4630, false, false), blood: new Particles(S, 300, 0x8a1010, false, false) };
    this.lastImpacts = []; this.pendingFx = [];
    // fizik: 0 kapalı, 1 düşük, 2 yüksek (yalnızca görsel; simülasyonu etkilemez)
    this.phys = { off: 0, low: 1, high: 2 }[gfx.physics || 'high'] ?? 2;
    if (gfx.quality === 'low' && this.phys > 1) this.phys = 1; // düşük kalitede IK/ikincil hareket kapalı
    this.nearR = { low: 40, medium: 50, high: 60, ultra: 80 }[gfx.quality] || 60; // tam ayrıntı yarıçapı
    this.wind = new WindField();
    this.debris = this.phys > 0 ? new Debris(S, this.phys > 1 ? 800 : 360) : null;
    this.cloth = this.phys > 0 && gfx.cloth !== false ? new ClothSet(S) : null;
    this.ripples = new RippleView(S); this.prints = new FootprintView(S); this.wetK = 0;
    if (this.cloth) { const fl = (c, col, trim) => this.cloth.add(c.x - 3.2, W.heightAt(c.x - 3.2, c.z - 3.6), c.z - 3.6, col, { trim, pole: 4.6, dir: 0.3 }); fl(W.tc, 0x8a1a1a, 0xd8b040); if (engine.cfg.orcs.enabled) fl(W.oc, 0x2a2018, 0xa02020); }
    this.weatherFx = gfx.weatherFx !== false ? new WeatherFX(S, Q.fx) : null;
    this.views = new Map();
    this.dead = new DeadView(S); this.flies = new Particles(S, 300, 0x141210, false, false);
    this.makeBridges(); this.makeCamp(W.tc, false); this.makePillory(W.tc);
    if (engine.cfg.orcs.enabled) { this.makeCamp(W.oc, true); this.makePillory(W.oc); }
    // dinamik ışık havuzu: kameraya en yakın fenerlere gece atanır
    this.pool = []; for (let i = 0; i < Q.lights; i++) { const l = new THREE.PointLight(0xffa850, 0, 18, 1.7); S.add(l); this.pool.push(l); }
    this.poolT = 0;
    this.camCtl = new CameraController(this.camera, R.domElement, W);
    // seçim işaretçileri
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.75, 24), new THREE.MeshBasicMaterial({ color: 0xffd25a, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
    this.ring.rotation.x = -Math.PI / 2; this.ring.visible = false; S.add(this.ring);
    this.marker = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd25a).multiplyScalar(2) })); this.marker.visible = false; S.add(this.marker);
    this.bbox = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: 0xffd25a })); this.bbox.visible = false; S.add(this.bbox);
    this.flashes = [];
    // IBL: gökyüzünden ortam haritası
    this.pmrem = this.gpu ? null : new THREE.PMREMGenerator(R); this.envT = 999; this.envRT = null;
    if (this.gpu) this.hemi.intensity = 0.6; // WebGPU'da ortam haritası yok: yarımküre ışığı telafi eder
    // post-processing
    this.composer = null;
    if (Q.bloom && gfx.bloom !== false && !this.gpu) {
      const size = new THREE.Vector2(); R.getSize(size);
      const rt = new THREE.WebGLRenderTarget(size.x * R.getPixelRatio(), size.y * R.getPixelRatio(), { type: THREE.HalfFloatType, samples: 4 });
      this.composer = new EffectComposer(R, rt);
      this.composer.addPass(new RenderPass(S, this.camera));
      this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.4, 0.55, 2.5); this.composer.addPass(this.bloom);
      this.composer.addPass(new OutputPass());
      this.grade = new ShaderPass(GradeShader); this.composer.addPass(this.grade);
    }
    this.raycaster = new THREE.Raycaster(); this.selection = null; this.onSelect = null;
    let down = null;
    R.domElement.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; });
    R.domElement.addEventListener('pointerup', e => { if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6 && e.button === 0) this.pick(e); down = null; });
    this.onResize = () => { const w = container.clientWidth, h = container.clientHeight; this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); R.setSize(w, h); if (this.composer) this.composer.setSize(w, h); };
    window.addEventListener('resize', this.onResize);
    this.time = 0; this.frameN = 0;
    this.wx = { rain: 0, snow: 0, wind: 0.3, storm: 0, cover: 0.2, fog: 0 };
  }
  makeBridges() {
    const W = this.engine.world;
    for (const br of W.bridges) {
      const x0 = cellX(br.i0) - 1, x1 = cellX(br.i1) + 1, len = x1 - x0, cx = (x0 + x1) / 2, z = br.z, list = [];
      list.push([GEO.box, trs(cx, 0.75, z, 0, 0, 0, len, 0.22, 3.0)]);
      for (let x = x0 + 0.4; x < x1; x += 0.7) list.push([GEO.box, trs(x, 0.88, z, 0, 0, 0, 0.5, 0.06, 3.0)]);
      for (const side of [-1.45, 1.45]) { list.push([GEO.box, trs(cx, 1.6, z + side, 0, 0, 0, len, 0.12, 0.12)]); for (let x = x0; x <= x1; x += 2.2) list.push([GEO.box, trs(x, 1.1, z + side, 0, 0, 0, 0.16, 1.1, 0.16)]); }
      for (let x = x0 + 1.5; x < x1 - 1; x += 3.3) for (const side of [-1.2, 1.2]) list.push([GEO.cyl, trs(x, -0.5, z + side, 0, 0, 0, 0.35, 2.4, 0.35)]);
      const m = new THREE.Mesh(mergeParts(list), MAT.plank); m.castShadow = true; m.receiveShadow = true; this.scene.add(m);
    }
  }
  makeCamp(tc, orc) {
    const W = this.engine.world, y = W.heightAt(tc.x, tc.z), list = [];
    for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; list.push([GEO.cyl, trs(tc.x + Math.cos(a) * 0.55, y + 0.15, tc.z + Math.sin(a) * 0.55, Math.PI / 2, a, 0, 0.18, 1.2, 0.18)]); }
    for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2; list.push([GEO.rock, trs(tc.x + Math.cos(a) * 1.15, y + 0.1, tc.z + Math.sin(a) * 1.15, 0, a, 0, 0.35, 0.35, 0.35)]); }
    const logs = new THREE.Mesh(mergeParts(list), MAT.darkWood); logs.castShadow = true; this.scene.add(logs);
    const fire = new THREE.Mesh(GEO.cone, MAT.fire); fire.position.set(tc.x, y + 0.55, tc.z); this.scene.add(fire);
    const fl = new THREE.PointLight(0xff9a40, 0, 34, 1.5); fl.position.set(tc.x, y + 1.6, tc.z); fl.castShadow = !orc && this.Q.lights >= 8; fl.shadow.mapSize.set(512, 512); fl.shadow.bias = -0.002; this.scene.add(fl);
    (this.fires = this.fires || []).push({ fire, light: fl });
    if (!orc) { this.fire = fire; this.fireLight = fl; }
    else { // ork totemi: üst üste kafatasları ve kırmızı sancak
      const tot = []; for (let k = 0; k < 4; k++) tot.push([GEO.cyl, trs(tc.x + 3, y + 0.6 + k * 1.1, tc.z + 3, 0, k, 0, 0.7 - k * 0.08, 1.1, 0.7 - k * 0.08)]);
      const tm = new THREE.Mesh(mergeParts(tot), MAT.orcWood); tm.castShadow = true; this.scene.add(tm);
      const sk = new THREE.Mesh(GEO.sphere, MAT.bone); sk.position.set(tc.x + 3, y + 5.0, tc.z + 3); sk.scale.set(0.6, 0.65, 0.6); this.scene.add(sk);
      const bn = new THREE.Mesh(GEO.box, MAT.orcBanner); bn.position.set(tc.x + 3.5, y + 4, tc.z + 3); bn.scale.set(0.9, 1.6, 0.05); bn.castShadow = true; this.scene.add(bn);
    }
    const tents = []; const r = new RNG(11);
    for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2 + 0.4, d = 10 + r.next() * 3, x = tc.x + Math.cos(a) * d, z = tc.z + Math.sin(a) * d; tents.push([new THREE.ConeGeometry(1.5, 2.0, 4), trs(x, W.heightAt(x, z) + 1.0, z, 0, a + Math.PI / 4, 0)]); }
    const tm = new THREE.Mesh(mergeParts(tents), orc ? MAT.hideWall : MAT.cloth); tm.castShadow = true; tm.receiveShadow = true; this.scene.add(tm);
  }
  makePillory(tc) { // adalet meydanındaki pranga
    const W = this.engine.world, px = tc.x + 4.5, pz = tc.z - 3.5 - 0.45, y = W.heightAt(px, pz), list = [];
    for (const dx of [-1.6, 1.6]) list.push([GEO.box, trs(px + dx, y + 0.8, pz, 0, 0, 0, 0.16, 1.6, 0.16)]);
    list.push([GEO.box, trs(px, y + 1.25, pz, 0, 0, 0, 3.4, 0.22, 0.14)]);
    list.push([GEO.box, trs(px, y + 0.05, pz, 0, 0, 0, 3.8, 0.1, 1.2)]);
    const m = new THREE.Mesh(mergeParts(list), MAT.pillory); m.castShadow = true; m.receiveShadow = true; this.scene.add(m);
  }
  // OLAY HATTI: karakter vuruşları, adımlar, ağaç ve parça olayları → görsel etki; aynı liste ses motoruna gider (lastImpacts)
  nodeNear(p, type) {
    const W = this.engine.world, id = W.nodeAt[idx(toCell(p.x), toCell(p.z))], n = id >= 0 ? W.nodes[id] : null;
    if (n && n.alive && (n.type === type || (type === 'rock' && n.type === 'iron'))) return n;
    return W.nodes.find(m => m.alive && (m.type === type || (type === 'rock' && m.type === 'iron')) && Math.abs(m.x - p.x) < 0.8 && Math.abs(m.z - p.z) < 0.8) || null;
  }
  surfaceAt(x, z) {
    const e = this.engine, W = e.world, c = idx(toCell(x), toCell(z));
    if (W.bridge[c]) return 'wood';
    if (e.season === 3 && !e.weather.wet) return 'snow';
    if (e.weather.wet) return 'mud';
    if (Math.hypot(x - W.tc.x, z - W.tc.z) < 9 || Math.hypot(x - W.oc.x, z - W.oc.z) < 7) return 'stone';
    return W.wear[c] > 30 ? 'dirt' : 'grass';
  }
  opponentNear(im) {
    let best = null, bd = 1.8 * 1.8; const me = im.sim;
    for (const o of this.engine.sims) { if (o === me || o.hidden || o.faction === me.faction) continue; const d = (o.x - im.x) ** 2 + (o.z - im.z) ** 2; if (d < bd) { bd = d; best = o; } }
    return best;
  }
  collapse(v) { // yıkılan/yağmalanan bina: tahta, saman, toz
    const b = v.b, W = this.engine.world, y = W.heightAt(b.cx, b.cz);
    if (this.debris) { this.debris.burst('plank', b.cx, y + 1.8, b.cz, 14, 3.2, 4); this.debris.burst('straw', b.cx, y + 2.4, b.cz, 14, 2.5, 3); }
    for (let k = 0; k < 18; k++) { const a = k / 18 * 6.283; this.smoke.emit(b.cx + Math.cos(a) * 2, y + 0.6, b.cz + Math.sin(a) * 2, Math.cos(a) * 1.6, 0.9, Math.sin(a) * 1.6, 3, 1.8); }
    this.pendingFx.push({ type: 'collapse', x: b.cx, z: b.cz, y: y + 1 });
  }
  lootFx(v) {
    const b = v.b, W = this.engine.world, y = W.heightAt(b.cx, b.cz), d = b.toWorld(0, b.size * 0.9);
    if (this.debris) { this.debris.burst('plank', d.x, y + 1, d.z, 4, 2.2, 3, null, 0.6); this.debris.burst('straw', d.x, y + 1.2, d.z, 8, 2, 2.5); }
    this.pendingFx.push({ type: 'loot', x: d.x, z: d.z, y: y + 1 });
  }
  handleImpacts(dt) {
    const e = this.engine, W = e.world, R = (a) => (Math.random() - 0.5) * a, D = this.debris;
    const burst = (P, im, n, sp, up, life, size) => { for (let k = 0; k < n; k++) P.emit(im.x + R(0.3), im.y + R(0.2), im.z + R(0.3), R(sp), up * (0.5 + Math.random()), R(sp), life * (0.6 + Math.random() * 0.6), size); };
    const out = this.lastImpacts = []; const add = ev => { if (out.length < 96) out.push(ev); };
    for (const ev of this.pendingFx) add(ev); this.pendingFx.length = 0;
    for (const im of this.chars.impacts) {
      const back = im.dir ? { x: -im.dir.x * 0.5, z: -im.dir.z * 0.5 } : null;
      switch (im.type) {
        case 'chop': {
          const n = im.face && this.nodeNear(im.face, 'tree'); if (n) { this.veg.shake(n.id, { x: im.sim.x, z: im.sim.z }); im.seed = n.id; }
          im.mat = 'wood';
          if (D) { D.burst('wood', im.x, im.y, im.z, 5 + (Math.random() * 3 | 0), 2.2, 2.8, back); D.burst('bark', im.x, im.y, im.z, 2, 1.5, 2); if (n && Math.random() < 0.35) D.burst('leaf', n.x, im.y + 2.4, n.z, 3 + (Math.random() * 4 | 0), 0.8, 0.4); }
          else burst(this.chips.wood, im, 9, 3, 3.2, 0.9, 0.13);
          break;
        }
        case 'mine': {
          const n = im.face && this.nodeNear(im.face, 'rock'); if (n) { this.veg.shake(n.id); im.seed = n.id; }
          im.mat = 'stone';
          if (D) { D.burst(n && n.type === 'iron' ? 'ore' : 'stone', im.x, im.y + 0.1, im.z, 5, 2.6, 3, back); D.burst('spark', im.x, im.y + 0.15, im.z, 4, 3.5, 2.5); }
          else { burst(this.chips.stone, im, 8, 3, 3, 0.8, 0.12); for (let k = 0; k < 4; k++) this.sparks.emit(im.x, im.y + 0.1, im.z, R(4), 2 + Math.random() * 2, R(4), 0.35, 0.1); }
          break;
        }
        case 'attack': { // hedef bulunursa: kalkanla blok ya da isabet (sarsılma, kan)
          const o = this.opponentNear(im);
          if (!o) { add({ type: 'swing', x: im.x, y: im.y, z: im.z, v: 1, miss: 1, sim: im.sim }); continue; }
          const shield = !o.look.orc && (o.action === 'raid' || o.action === 'defend');
          if (shield && Math.random() < 0.33) {
            this.chars.react(o.id, 'block'); add({ type: 'block', x: im.x, y: im.y, z: im.z, v: im.v, sim: o });
            if (D) D.burst('spark', im.x, im.y, im.z, 7, 3.5, 2); else for (let k = 0; k < 6; k++) this.sparks.emit(im.x, im.y, im.z, R(5), 1 + Math.random() * 2.5, R(5), 0.3, 0.09);
            continue;
          }
          this.chars.react(o.id, 'hit', im.dir); im.target = o;
          if (D) { D.burst('blood', im.x, im.y, im.z, 6, 1.6, 1.5, im.dir); D.burst('spark', im.x, im.y, im.z, 2, 3, 1.5); }
          else { burst(this.chips.blood, im, 5, 2.2, 1.8, 0.6, 0.1); for (let k = 0; k < 6; k++) this.sparks.emit(im.x, im.y, im.z, R(5), 1 + Math.random() * 2.5, R(5), 0.3, 0.09); }
          add({ type: 'hit', x: im.x, y: im.y, z: im.z, v: im.v, sim: o, attacker: im.sim });
          break;
        }
        case 'hammer': case 'build': im.mat = 'wood'; if (D) D.burst('wood', im.x, im.y, im.z, 2, 1.4, 2); else burst(this.chips.wood, im, 3, 1.5, 2, 0.6, 0.09); this.smoke.emit(im.x, im.y, im.z, 0, 0.6, 0, 1.2, 0.5); break;
        case 'dig': case 'farm': im.mat = 'dirt'; if (D) D.burst('dirt', im.x, im.y, im.z, 6, 1.6, 2.6, back); else burst(this.chips.dirt, im, 7, 1.8, 2.4, 0.8, 0.12); break;
        case 'step': {
          const sf = im.surface = this.surfaceAt(im.x, im.z);
          if (sf === 'snow') { this.prints.add(im.x, im.y, im.z, im.heading, im.side); if (D && im.run && Math.random() < 0.5) D.burst('snow', im.x, im.y, im.z, 2, 0.8, 1.2); }
          else if (sf === 'mud') { if (D && Math.random() < (im.run ? 0.8 : 0.25)) D.burst('water', im.x, im.y + 0.05, im.z, 3, 0.9, 1.4); }
          else if (im.run && (sf === 'dirt' || sf === 'grass') && Math.random() < 0.6) this.smoke.emit(im.x + R(0.3), im.y, im.z + R(0.3), R(0.4), 0.4, R(0.4), 1.0, 0.45);
          break;
        }
        case 'bodyfall': if (D) D.burst(e.weather.wet ? 'water' : 'dirt', im.x, im.y, im.z, 4, 1.2, 1.4); this.smoke.emit(im.x, im.y + 0.1, im.z, 0, 0.4, 0, 1.4, 0.8); break;
      }
      add(im);
    }
    for (const ev of this.veg.events) add(ev);
    for (const f of this.veg.fallImpacts) {
      const y = W.heightAt(f.x, f.z);
      if (f.first) for (let k = 0; k < 16; k++) { const a = k / 16 * 6.283; this.smoke.emit(f.x + Math.cos(a) * 1.5, y + 0.3, f.z + Math.sin(a) * 1.5, Math.cos(a) * 1.2, 0.5, Math.sin(a) * 1.2, 2.2, 1.3); }
      if (D) { D.burst('leaf', f.x, y + 1.2, f.z, f.first ? 28 : 8, 2.4, 2.2); D.burst('wood', f.x, y + 0.6, f.z, f.first ? 8 : 2, 2.5, 2.5); }
      add({ type: 'treeFall', x: f.x, z: f.z, y: y + 0.5, v: f.v, first: f.first });
    }
    if (D) for (const ev of D.events) { if (ev.type === 'splash') this.ripples.spawn(ev.x, ev.z, 0.35 + Math.min(1, ev.v / 8) * 0.5, 1.2); add(ev); }
  }
  flash(b) { this.flashes.push({ x: b.cx, z: b.cz, t: 0 }); }
  pick(e) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const m = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(m, this.camera);
    const targets = []; for (const v of this.views.values()) targets.push(v.group);
    const hits = this.raycaster.intersectObjects(targets, true), ps = this.chars.pick(this.raycaster.ray);
    let sel = ps ? { type: 'sim', id: ps.id } : null;
    for (const h of hits) {
      if (ps && ps.t <= h.distance) break; // Sim binadan önce
      let o = h.object; while (o && o.userData.buildingId == null) o = o.parent;
      if (o) { sel = { type: 'building', id: o.userData.buildingId }; break; }
    }
    if (this.onSelect) this.onSelect(sel);
  }
  weatherTargets(dt) {
    const w = this.engine.weather, k = w.kind, T = { rain: 0, snow: 0, wind: w.wind, storm: 0, cover: w.cloud, fog: 0 };
    if (k === 'rain') T.rain = 1; if (k === 'storm') { T.rain = 1.4; T.storm = 1; } if (k === 'snow') T.snow = 1; if (k === 'fog') T.fog = 1;
    const a = Math.min(1, dt * 0.35);
    for (const key in T) this.wx[key] += (T[key] - this.wx[key]) * a;
    GLOBAL_U.uWind.value = this.wx.wind;
    return this.wx;
  }
  lighting(alphaMin, dt, flash) {
    const e = this.engine, m = e.minuteOfDay + alphaMin, dayT = (m - 6 * 60) / (12 * 60);
    const ang = dayT * Math.PI, sy = Math.sin(ang);
    const dir = new THREE.Vector3(Math.cos(ang) * 0.85, sy, 0.42).normalize();
    const day = smooth(-0.1, 0.28, sy), dusk = clamp(1 - Math.abs(sy) * 3.2, 0, 1) * (dayT > -0.15 && dayT < 1.15 ? 1 : 0);
    const winter = e.season === 3 ? 1 : 0, wx = this.wx, overcast = clamp(wx.cover - 0.2, 0, 1);
    this.sun.intensity = 2.8 * day * (winter ? 0.8 : 1) * (1 - overcast * 0.62) * (1 - wx.fog * 0.4);
    this.sun.color.setRGB(1, lerp(0.6, 0.96, smooth(0, 0.5, sy)), lerp(0.38, 0.88, smooth(0, 0.5, sy)), THREE.SRGBColorSpace);
    this.hemi.intensity = (this.gpu ? 0.25 + 0.55 * day : 0.08 + 0.28 * day) * (1 + overcast * 0.8) + flash * 3;
    this.moonLight.intensity = 0.55 * (1 - day) * (1 - overcast * 0.7);
    const grey = overcast * 0.75;
    const top = new THREE.Color().lerpColors(new THREE.Color(0x050a1a), new THREE.Color(winter ? 0x6f8fb0 : 0x3a74c2), day).lerp(new THREE.Color(0x7d8794).multiplyScalar(0.3 + day * 0.7), grey);
    const hor = new THREE.Color().lerpColors(new THREE.Color(0x141d36), new THREE.Color(winter ? 0xc8d4dc : 0xbcd8ee), day);
    hor.lerp(new THREE.Color(0xf09a58), dusk * 0.7 * (1 - overcast)); hor.lerp(new THREE.Color(0x9aa2aa).multiplyScalar(0.25 + day * 0.75), grey);
    if (wx.fog > 0.01) hor.lerp(new THREE.Color(0xc4c9cc).multiplyScalar(0.2 + day * 0.8), wx.fog * 0.8);
    if (flash > 0) { top.lerp(new THREE.Color(0xdde4ff), flash * 0.6); hor.lerp(new THREE.Color(0xdde4ff), flash * 0.6); }
    const U = this.sky.uniforms;
    U.top.value.copy(top); U.horizon.value.copy(hor); U.ground.value.copy(hor).multiplyScalar(0.55);
    U.sunDir.value.copy(dir); U.sunCol.value.setRGB(1, lerp(0.55, 0.9, smooth(0, 0.5, sy)), lerp(0.3, 0.75, smooth(0, 0.5, sy))); U.glow.value = (day + dusk * 0.8) * (1 - overcast * 0.85);
    this.sky.refresh(this.time, wx.wind, day, 1 - day);
    this.scene.fog.color.copy(hor);
    const fogNear = lerp(140, 18, wx.fog) * lerp(1, 0.6, clamp(wx.rain + wx.snow, 0, 1)), fogFar = lerp(470, 150, wx.fog) * lerp(1, 0.62, clamp(wx.rain + wx.snow, 0, 1));
    this.scene.fog.near = fogNear; this.scene.fog.far = fogFar;
    this.sky.stars.material.opacity = clamp(1 - day * 1.6, 0, 1) * (1 - overcast);
    const tgt = this.camCtl.controls.target, cp = this.camera.position;
    this.sky.dome.position.copy(cp); this.sky.stars.position.copy(cp); this.sky.far.position.set(cp.x, 30, cp.z); this.sky.high.position.set(cp.x, 170, cp.z);
    this.sky.sun.position.copy(cp).addScaledVector(dir, 600); this.sky.moon.position.copy(cp).addScaledVector(dir, -600);
    this.sky.sun.visible = sy > -0.12 && overcast < 0.7; this.sky.moon.visible = sy < 0.15 && overcast < 0.7;
    // gölge kamerasını yakınlaştırmaya göre sıkılaştır (yakında keskin gölgeler)
    const dist = cp.distanceTo(tgt), ext = clamp(dist * 1.15, 38, 150), sc = this.sun.shadow.camera;
    if (Math.abs(sc.right - ext) > 2) { sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.updateProjectionMatrix(); }
    const sd = dir.y > 0.02 ? dir : new THREE.Vector3(dir.x, 0.02, dir.z).normalize();
    this.sun.position.copy(tgt).addScaledVector(sd, 200); this.sun.target.position.copy(tgt);
    this.moonLight.position.copy(tgt).addScaledVector(new THREE.Vector3(-dir.x, Math.max(0.3, -dir.y), -dir.z), 150); this.moonLight.target.position.copy(tgt);
    const night = clamp(1 - day * 1.3, 0, 1);
    MAT.window.emissiveIntensity = night * 1.8; MAT.lamp.emissiveIntensity = night * 3.2;
    this.night = 1 - day; this.day = day; this.dusk = dusk;
    // post-process parametreleri
    if (this.composer) {
      this.bloom.strength = lerp(0.15, 0.5, night) + flash * 0.6; this.bloom.threshold = lerp(2.6, 1.05, night); this.bloom.radius = lerp(0.35, 0.5, night);
      const G = this.grade.uniforms;
      G.uTint.value.set(lerp(1, 1.06, dusk), lerp(1, 0.98, dusk), lerp(1, 0.9, dusk)).lerp(new THREE.Vector3(0.8, 0.9, 1.15), night * 0.85);
      G.uSat.value = lerp(1.1, 0.85, Math.max(overcast * 0.6, night * 0.5)); G.uVig.value = lerp(0.28, 0.45, night); G.uFlash.value = flash * 0.35;
    }
    // ortam haritasını periyodik yenile
    this.envT += dt;
    if (this.pmrem && this.envT > this.Q.envEvery) {
      this.envT = 0;
      const rt = this.pmrem.fromScene(this.sky.envScene, 0, 0.1, 100);
      if (this.envRT) this.envRT.dispose(); this.envRT = rt; this.scene.environment = rt.texture;
    }
    return day;
  }
  updateLightPool(dt) {
    this.poolT -= dt; if (this.poolT > 0) return; this.poolT = 0.4;
    const tgt = this.camCtl.controls.target, night = clamp((this.night - 0.35) / 0.4, 0, 1);
    const cands = [];
    if (night > 0) for (const v of this.views.values()) { if (!v.lamp || v.b.state !== 'operational') continue; const d = (v.lamp.x - tgt.x) ** 2 + (v.lamp.z - tgt.z) ** 2; if (d < 90 * 90) cands.push({ v, d }); }
    cands.sort((a, b) => a.d - b.d);
    this.pool.forEach((l, i) => { const c = cands[i]; if (!c) { l.intensity = 0; return; } l.position.set(c.v.lamp.x, c.v.lamp.y + 0.1, c.v.lamp.z); l.intensity = 9 * night; });
  }
  frame(dt, alpha, running) {
    const e = this.engine; this.time += dt; this.frameN++;
    const t = this.time, now = performance.now() / 1000; GLOBAL_U.uTime.value = t;
    const wx = this.weatherTargets(dt);
    const W = e.world, tgt = this.camCtl.controls.target;
    const flash = this.weatherFx ? this.weatherFx.update(dt, t, { x: tgt.x, y: W.heightAt(tgt.x, tgt.z), z: tgt.z }, wx, { night: this.night || 0, season: e.season, groundAt: (x, z) => W.heightAt(x, z) }) : 0;
    this.flashV = flash; this.running = running;
    this.wind.update(dt, wx.wind); GLOBAL_U.uWind.value = this.wind.strength; // esintiler bitki shader'ına da yansır
    this.lighting(alpha, dt, flash);
    this.terrain.update(e, now); this.water.update(t, wx.wind, clamp(wx.rain, 0, 1)); this.veg.update(e, t, now, dt);
    if (this.clouds) this.clouds.update(dt, wx.wind, wx.cover, this.sun.intensity, this.night, wx.storm);
    for (const b of e.buildings) if (!this.views.has(b.id)) this.views.set(b.id, new BuildingView(this, b));
    for (const [id, v] of this.views) {
      if (!e.buildingById.has(id)) { if (v.b.state !== 'construction') this.collapse(v); if (v.flag) this.cloth.remove(v.flag); v.dispose(); this.views.delete(id); continue; }
      v.update(e, t, dt);
      if (v.lootSeen === undefined) v.lootSeen = v.b.lootedAt; else if (v.b.lootedAt !== v.lootSeen) { v.lootSeen = v.b.lootedAt; this.lootFx(v); } // yağma: kırılan sandık, savrulan saman
      if (this.cloth && !v.flag && v.b.kind === 'market' && v.b.state === 'operational') { const p = v.b.toWorld(4.3, 4.3); v.flag = this.cloth.add(p.x, W.heightAt(p.x, p.z), p.z, [0x2e4a7a, 0x7a2e2e, 0x4a6a2e][v.b.id % 3], { trim: 0xd8c070, pole: 3.8, w: 1.3, h: 0.85, dir: v.b.rot * Math.PI / 2 }); }
    }
    const tA = performance.now();
    this.chars.update(e, alpha, dt, running, { phys: this.phys, nearR: this.nearR, cam: tgt, eye: this.camera.position, wind: this.wind, footIK: this.gfx.footIK, ragdoll: this.gfx.ragdoll, recent: this.lastImpacts });
    this.dead.update(e, this.views, this.chars.dying);
    this.handleImpacts(dt);
    const tB = performance.now();
    if (running) for (const c of e.health.corpses) { const r = e.health.rot(c); if (r > 0 && c.carriedBy == null && Math.random() < dt * 6 * r) this.flies.emit(c.x + (Math.random() - 0.5), W.groundAt(c.x, c.z) + 0.4 + Math.random() * 0.6, c.z + (Math.random() - 0.5), (Math.random() - 0.5) * 2, 0.6 + Math.random(), (Math.random() - 0.5) * 2, 0.8, 0.07); }
    this.flies.update(dt, 0);
    const tC = performance.now();
    if (this.debris) this.debris.update(dt, W, this.wind);
    if (this.cloth) this.cloth.update(dt, this.wind, tgt);
    const tD = performance.now(); const sm = (a, b) => a == null ? b : a * 0.95 + b * 0.05;
    this.perf = { chars: sm(this.perf?.chars, tB - tA), fx: sm(this.perf?.fx, tD - tC) };
    this.ripples.update(dt);
    if (e.season === 3) this.prints.update(dt); else if (this.prints.items.some(Boolean)) this.prints.clear();
    // ıslak zemin: yağmurda toprak koyulaşır ve parlar; suya düşen damlalar halka yapar
    this.wetK += ((e.weather.wet ? 1 : 0) - this.wetK) * Math.min(1, dt * 0.25);
    const tm = this.terrain.mesh.material; tm.roughness = 0.96 - this.wetK * 0.4; tm.color.setScalar(1 - this.wetK * 0.16);
    if (wx.rain > 0.15) { const n = Math.min(6, wx.rain * 30 * dt + Math.random()); for (let k = 0; k < n; k++) { const x = tgt.x + (Math.random() - 0.5) * 70, z = tgt.z + (Math.random() - 0.5) * 70, c = idx(toCell(x), toCell(z)); if (W.water[c] && !W.bridge[c]) this.ripples.spawn(x, z, 0.3 + Math.random() * 0.2, 0.9); } }
    this.updateLightPool(dt);
    // efektler
    const winterBoost = e.season === 3 ? 1.6 : 1, mOfDay = e.minuteOfDay;
    if (running) for (const v of this.views.values()) {
      const b = v.b; if (b.state !== 'operational') continue;
      for (const em of v.emitters) {
        let rate = 0;
        if (em.kind === 'chimney') rate = b.residents.length && (mOfDay > 17 * 60 || mOfDay < 9 * 60 || e.season === 3) ? 1.6 * winterBoost : 0;
        else if (em.kind === 'forge' || em.kind === 'oven') rate = v.active ? 4 : 0.3;
        else if (em.kind === 'spark') { if (v.active && Math.random() < dt * 9 && Particles.noPoints && this.debris) { this.debris.burst('spark', em.x, em.y, em.z, 3, 1.4, 3); continue; } if (v.active && Math.random() < dt * 9) for (let k = 0; k < 5; k++) this.sparks.emit(em.x, em.y, em.z, (Math.random() - 0.5) * 3, 2 + Math.random() * 3, (Math.random() - 0.5) * 3, 0.5 + Math.random() * 0.3, 0.12); continue; }
        if (Math.random() < rate * dt) this.smoke.emit(em.x + (Math.random() - 0.5) * 0.2, em.y, em.z + (Math.random() - 0.5) * 0.2, (Math.random() - 0.5) * 0.3, 1.1 + Math.random() * 0.5, (Math.random() - 0.5) * 0.3, 4 + Math.random() * 2, 1.0);
      }
    }
    if (running) for (const F of this.fires) if (Math.random() < dt * 2) { const p = F.fire.position; this.smoke.emit(p.x, p.y + 0.7, p.z, 0, 1.2, 0, 4, 0.8); }
    // ahlak olay efektleri (iyilik: altın kıvılcımlar, suç: kırmızı patlama)
    const fx = e.morality.fx; while (fx.length) {
      const f = fx.shift(), y = W.groundAt(f.x, f.z) + 1.4; if (this.lastImpacts.length < 96) this.lastImpacts.push({ type: f.type === 'love' ? 'love' : f.type === 'good' ? 'goodDeed' : 'crime', x: f.x, z: f.z, y });
      if (f.type === 'love') for (let k = 0; k < 16; k++) this.loveFx.emit(f.x + (Math.random() - 0.5) * 0.6, y + 0.4, f.z + (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.5, 0.6 + Math.random() * 0.6, (Math.random() - 0.5) * 0.5, 2 + Math.random(), 0.3);
      else if (f.type === 'good') for (let k = 0; k < 22; k++) this.goodFx.emit(f.x + (Math.random() - 0.5) * 0.8, y + Math.random() * 0.6, f.z + (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.6, 0.8 + Math.random() * 1.2, (Math.random() - 0.5) * 0.6, 1.4 + Math.random(), 0.22);
      else for (let k = 0; k < 26; k++) { const a = Math.random() * 6.28; this.crimeFx.emit(f.x, y, f.z, Math.cos(a) * 2.5, 2 + Math.random() * 2.5, Math.sin(a) * 2.5, 0.7 + Math.random() * 0.4, 0.2); }
    }
    const nightK = this.night || 0;
    (this.smoke.basic ? this.smoke.points.material.color : this.smoke.points.material.uniforms.color.value).setRGB(lerp(0.48, 0.07, nightK), lerp(0.46, 0.07, nightK), lerp(0.43, 0.08, nightK));
    this.smoke.update(dt, 0.6 + wx.wind * 1.5); this.sparks.update(dt, 0); this.goodFx.update(dt, 0); this.crimeFx.update(dt, 0); this.loveFx.update(dt, 0); for (const k in this.chips) this.chips[k].update(dt, 0);
    const fl = 0.85 + Math.sin(t * 13) * 0.08 + Math.sin(t * 7.3) * 0.07;
    for (const F of this.fires) { F.fire.scale.set(0.9 * fl, 1.1 * fl + 0.1, 0.9 * fl); F.light.intensity = (3 + nightK * 32) * fl * (1 - clamp(wx.rain, 0, 1) * 0.4); }
    for (const f of this.flashes) { f.t += dt; if (f.t < 0.05) for (let k = 0; k < 24; k++) { const a = k / 24 * 6.283; this.smoke.emit(f.x + Math.cos(a) * 4, W.heightAt(f.x, f.z) + 0.5, f.z + Math.sin(a) * 4, Math.cos(a) * 1.5, 0.8, Math.sin(a) * 1.5, 2.5, 1.6); } }
    this.flashes = this.flashes.filter(f => f.t < 1);
    // seçim
    let followPos = null; this.ring.visible = this.marker.visible = this.bbox.visible = false;
    const sel = this.selection;
    if (sel && sel.type === 'sim') {
      const s = e.simById(sel.id), rp = s && this.chars.renderPos(s.id);
      if (s && rp) {
        const y = W.groundAt(rp.x, rp.z);
        this.ring.visible = true; this.ring.position.set(rp.x, y + 0.06, rp.z);
        this.marker.visible = !s.hidden; this.marker.position.set(rp.x, y + 2.5 + Math.sin(t * 3) * 0.12, rp.z); this.marker.rotation.y = t * 2;
        if (this.camCtl.follow === s.id) followPos = rp;
        if (s.hidden) { const h = e.buildingById.get(s.homeId); if (h) { this.ring.position.set(h.door.x, W.groundAt(h.door.x, h.door.z) + 0.06, h.door.z); if (this.camCtl.follow === s.id) followPos = { x: h.door.x, z: h.door.z }; } }
      }
    } else if (sel && sel.type === 'building') {
      const b = e.buildingById.get(sel.id);
      if (b) { const sz = b.size * CELL + 0.6; this.bbox.visible = true; this.bbox.position.set(b.cx, W.heightAt(b.cx, b.cz) + 3, b.cz); this.bbox.scale.set(sz, 6.5, sz); this.bbox.rotation.y = b.rot * Math.PI / 2; }
    }
    this.camCtl.update(dt, followPos);
    if (this.composer) this.composer.render(dt);
    else if (this.gpu) { // WebGPU: asenkron hataları yakala → WebGL'e otomatik geçiş
      try { const pr = this.renderer.render(this.scene, this.camera); if (pr && pr.catch) pr.catch(err => this.onGpuError && this.onGpuError(err)); }
      catch (err) { if (this.onGpuError) this.onGpuError(err); }
    } else this.renderer.render(this.scene, this.camera);
  }
  worldToScreen(x, y, z) {
    const v = new THREE.Vector3(x, y, z).project(this.camera), el = this.renderer.domElement;
    return { x: (v.x * 0.5 + 0.5) * el.clientWidth, y: (-v.y * 0.5 + 0.5) * el.clientHeight, visible: v.z < 1 && v.z > -1 };
  }
  dispose() {
    window.removeEventListener('resize', this.onResize);
    this.renderer.dispose(); this.renderer.domElement.remove();
  }
}
