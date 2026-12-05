// =====================================================================
// PARÇACIKLAR (duman, kıvılcım, ahlak efektleri) — nesne havuzlu
// =====================================================================
import * as THREE from 'three';

export class Particles {
  static noPoints = false; // WebGPU (r160) bazı platformlarda nokta tamponlarını oluşturamıyor: nokta efektleri kapatılır
  static basic = false; // WebGPU modunda özel shader yerine PointsMaterial (parçacık başı saydamlık yok)
  constructor(scene, max, color, additive, grow) {
    this.max = max; this.grow = grow; this.n = 0;
    this.pos = new Float32Array(max * 3); this.alpha = new Float32Array(max); this.size = new Float32Array(max);
    this.vel = new Float32Array(max * 3); this.life = new Float32Array(max); this.maxLife = new Float32Array(max); this.size0 = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo = g;
    this.basic = Particles.basic;
    const m = this.basic ? new THREE.PointsMaterial({ color: new THREE.Color(color), size: 0.25, transparent: true, opacity: grow ? 0.35 : 0.85, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending })
      : new THREE.ShaderMaterial({ uniforms: { color: { value: new THREE.Color(color) } }, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: 'attribute float aAlpha; attribute float aSize; varying float vA; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); gl_PointSize = aSize*(300.0/-mv.z); gl_Position = projectionMatrix*mv; vA = aAlpha; }',
      fragmentShader: 'uniform vec3 color; varying float vA; void main(){ vec2 c = gl_PointCoord-0.5; float d = length(c); if(d>0.5) discard; gl_FragColor = vec4(color, vA*(1.0-d*2.0)); }' });
    this.points = new THREE.Points(g, m); this.points.frustumCulled = false; if (!Particles.noPoints) scene.add(this.points);
    for (let i = 0; i < max; i++) this.life[i] = 0;
  }
  emit(x, y, z, vx, vy, vz, life, size) {
    let i = -1; for (let k = 0; k < this.max; k++) { const j = (this.n + k) % this.max; if (this.life[j] <= 0) { i = j; break; } } if (i < 0) return; this.n = (i + 1) % this.max;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z; this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.life[i] = life; this.maxLife[i] = life; this.size0[i] = size;
  }
  update(dt, wind) {
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; this.size[i] = 0; if (this.basic) this.pos[i * 3 + 1] = -9999; continue; }
      this.life[i] -= dt; const f = 1 - this.life[i] / this.maxLife[i];
      this.pos[i * 3] += (this.vel[i * 3] + wind * f) * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      if (!this.grow) this.vel[i * 3 + 1] -= 6 * dt;
      this.alpha[i] = this.grow ? Math.sin(f * Math.PI) * 0.45 : (1 - f);
      this.size[i] = this.size0[i] * (this.grow ? 1 + f * 2.5 : 1);
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.aAlpha.needsUpdate = true; this.geo.attributes.aSize.needsUpdate = true;
  }
}
