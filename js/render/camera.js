// =====================================================================
// KAMERA KONTROLCÜSÜ (yörünge, kaydırma, yakınlaştırma, serbest uçuş, takip, sinematik)
// =====================================================================
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { HALF, clamp, smooth } from '../core/constants.js';

export class CameraController {
  constructor(camera, dom, world) {
    this.cam = camera; this.dom = dom; this.world = world; this.mode = 'orbit'; this.follow = null; this.keys = {};
    this.controls = new OrbitControls(camera, dom);
    Object.assign(this.controls, { enableDamping: true, dampingFactor: 0.08, maxPolarAngle: 1.45, minDistance: 5, maxDistance: 340, screenSpacePanning: false, zoomSpeed: 1.1, panSpeed: 1.0 });
    this.controls.target.set(world.tc.x, 2, world.tc.z);
    camera.position.set(world.tc.x + 55, 62, world.tc.z + 70);
    this.yaw = 0; this.pitch = -0.5; this.fly = null;
    window.addEventListener('keydown', e => { if (['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return; this.keys[e.code] = true; });
    window.addEventListener('blur', () => { this.keys = {}; });
    window.addEventListener('keyup', e => { this.keys[e.code] = false; });
    let drag = false, lx = 0, ly = 0;
    dom.addEventListener('pointerdown', e => { if (this.mode === 'free') { drag = true; lx = e.clientX; ly = e.clientY; } });
    window.addEventListener('pointerup', () => drag = false);
    window.addEventListener('pointermove', e => { if (drag && this.mode === 'free') { this.yaw -= (e.clientX - lx) * 0.004; this.pitch = clamp(this.pitch - (e.clientY - ly) * 0.004, -1.5, 1.5); lx = e.clientX; ly = e.clientY; } });
    dom.addEventListener('wheel', e => { if (this.mode === 'free') { const d = new THREE.Vector3(); this.cam.getWorldDirection(d); this.cam.position.addScaledVector(d, -e.deltaY * 0.05); } }, { passive: true });
  }
  setMode(m) {
    if (m === this.mode) return; this.mode = m;
    if (m === 'free') {
      this.controls.enabled = false; const d = new THREE.Vector3(); this.cam.getWorldDirection(d);
      this.yaw = Math.atan2(-d.x, -d.z); this.pitch = Math.asin(clamp(d.y, -1, 1)); this.follow = null;
    } else {
      this.controls.enabled = true; const d = new THREE.Vector3(); this.cam.getWorldDirection(d);
      const t = this.cam.position.clone().addScaledVector(d, 40); t.y = this.world.heightAt(t.x, t.z); this.controls.target.copy(t);
    }
  }
  flyTo(x, z, dist = 38) {
    const W = this.world, y = W.heightAt(x, z);
    const off = this.cam.position.clone().sub(this.controls.target); off.setLength(dist); if (off.y < dist * 0.45) off.y = dist * 0.6;
    this.fly = { t: 0, fromT: this.controls.target.clone(), toT: new THREE.Vector3(x, y + 1, z), fromP: this.cam.position.clone(), toP: new THREE.Vector3(x, y + 1, z).add(off) };
    if (this.mode === 'free') this.setMode('orbit');
  }
  update(dt, followPos) {
    const k = this.keys, sp = (k.ShiftLeft || k.ShiftRight ? 3 : 1);
    if (this.mode === 'orbit') {
      const fwd = new THREE.Vector3(); this.cam.getWorldDirection(fwd); fwd.y = 0; fwd.normalize();
      const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
      const dist = this.cam.position.distanceTo(this.controls.target), mv = new THREE.Vector3();
      if (k.KeyW || k.ArrowUp) mv.add(fwd); if (k.KeyS || k.ArrowDown) mv.sub(fwd); if (k.KeyD || k.ArrowRight) mv.add(right); if (k.KeyA || k.ArrowLeft) mv.sub(right);
      if (mv.lengthSq() > 0) { mv.normalize().multiplyScalar(dt * (12 + dist * 0.9) * sp); this.cam.position.add(mv); this.controls.target.add(mv); this.follow = null; }
      if (k.KeyQ) this.rotateAround(dt * 1.2); if (k.KeyE) this.rotateAround(-dt * 1.2);
      if (this.auto) this.rotateAround(dt * 0.07);
      if (this.fly) {
        this.fly.t = Math.min(1, this.fly.t + dt * 1.6); const e = smooth(0, 1, this.fly.t);
        this.controls.target.lerpVectors(this.fly.fromT, this.fly.toT, e); this.cam.position.lerpVectors(this.fly.fromP, this.fly.toP, e);
        if (this.fly.t >= 1) this.fly = null;
      } else if (followPos) {
        const tgt = new THREE.Vector3(followPos.x, this.world.groundAt(followPos.x, followPos.z) + 1, followPos.z);
        const delta = tgt.clone().sub(this.controls.target).multiplyScalar(Math.min(1, dt * 5));
        this.controls.target.add(delta); this.cam.position.add(delta);
      }
      const t = this.controls.target; t.x = clamp(t.x, -HALF, HALF); t.z = clamp(t.z, -HALF, HALF);
      this.controls.update();
    } else {
      const dir = new THREE.Vector3(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch));
      const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw)), s = dt * 28 * sp;
      if (k.KeyW || k.ArrowUp) this.cam.position.addScaledVector(dir, s); if (k.KeyS || k.ArrowDown) this.cam.position.addScaledVector(dir, -s);
      if (k.KeyD || k.ArrowRight) this.cam.position.addScaledVector(right, s); if (k.KeyA || k.ArrowLeft) this.cam.position.addScaledVector(right, -s);
      if (k.KeyE || k.Space) this.cam.position.y += s; if (k.KeyQ) this.cam.position.y -= s;
      this.cam.lookAt(this.cam.position.clone().add(dir));
    }
    const gy = this.world.heightAt(this.cam.position.x, this.cam.position.z) + 1.5; if (this.cam.position.y < gy) this.cam.position.y = gy;
  }
  rotateAround(a) {
    const t = this.controls.target, p = this.cam.position, dx = p.x - t.x, dz = p.z - t.z, c = Math.cos(a), s = Math.sin(a);
    p.x = t.x + dx * c - dz * s; p.z = t.z + dx * s + dz * c;
  }
}
