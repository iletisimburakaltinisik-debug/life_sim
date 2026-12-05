// =====================================================================
// VERLET — noktalar + mesafe kısıtları + zemin çarpışması.
// Ragdoll (15 eklem): ölen Sim son pozundan, darbe yönünde yığılır.
// Kumaş ızgarası (bayraklar): rüzgâr alanına tepki verir.
// three.js bağımsız; zemin yüksekliği fonksiyonla verilir.
// =====================================================================
export const RJ = { pelvis: 0, chest: 1, head: 2, shL: 3, elL: 4, haL: 5, shR: 6, elR: 7, haR: 8, hipL: 9, knL: 10, ftL: 11, hipR: 12, knR: 13, ftR: 14 };
const BONES = [[0, 1], [1, 2], [1, 3], [1, 6], [3, 6], [3, 4], [4, 5], [6, 7], [7, 8], [0, 9], [0, 12], [9, 12], [9, 10], [10, 11], [12, 13], [13, 14],
  [3, 9, 0.9], [6, 12, 0.9], [3, 12, 0.9], [6, 9, 0.9], [2, 3, 0.35], [2, 6, 0.35], [0, 2, 0.25], [9, 11, 0.05], [12, 14, 0.05]];
const RAD = [0.12, 0.12, 0.13, 0.07, 0.06, 0.05, 0.07, 0.06, 0.05, 0.08, 0.07, 0.05, 0.08, 0.07, 0.05];

export class Ragdoll {
  // J: 15 eklemin dünya konumu [[x,y,z]...]; dir: darbe yönü (x,z); power: m/sn
  constructor(J, ground, dir = null, power = 0.8) {
    this.n = J.length; this.p = new Float64Array(this.n * 3); this.o = new Float64Array(this.n * 3); this.ground = ground;
    for (let i = 0; i < this.n; i++) for (let k = 0; k < 3; k++) this.p[i * 3 + k] = this.o[i * 3 + k] = J[i][k];
    this.c = BONES.map(([a, b, s = 1]) => [a, b, this.dist(a, b), s]);
    const dt = 1 / 60, dx = dir ? dir.x : 0, dz = dir ? dir.z : 0;
    for (let i = 0; i < this.n; i++) { // üst gövde daha çok itilir, dizler bükülür
      const up = i <= 8 ? 1 : i === 10 || i === 13 ? 0.5 : 0.2;
      const jit = (Math.random() - 0.5) * 0.3;
      this.o[i * 3] -= (dx * power * up + jit * 0.3) * dt; this.o[i * 3 + 2] -= (dz * power * up + jit * 0.3) * dt;
      if (i === 10 || i === 13) { this.o[i * 3] -= -dx * 0.4 * dt; this.o[i * 3 + 2] -= -dz * 0.4 * dt; } // dizler ters yöne
    }
    this.t = 0; this.still = 0; this.asleep = false; this.events = []; this.hit = new Uint8Array(this.n);
  }
  dist(a, b) { const p = this.p; return Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]); }
  step(dt) {
    if (this.asleep) return; this.t += dt;
    const sub = Math.max(1, Math.ceil(dt / (1 / 60))), h = Math.min(dt / sub, 1 / 30), p = this.p, o = this.o;
    let maxMove = 0;
    for (let s = 0; s < sub; s++) {
      for (let i = 0; i < this.n; i++) {
        const k = i * 3, vx = (p[k] - o[k]) * 0.995, vy = (p[k + 1] - o[k + 1]) * 0.995, vz = (p[k + 2] - o[k + 2]) * 0.995;
        o[k] = p[k]; o[k + 1] = p[k + 1]; o[k + 2] = p[k + 2];
        p[k] += vx; p[k + 1] += vy - 9.8 * h * h; p[k + 2] += vz;
      }
      for (let it = 0; it < 8; it++) {
        for (const [a, b, L, st] of this.c) {
          const ka = a * 3, kb = b * 3, dx = p[kb] - p[ka], dy = p[kb + 1] - p[ka + 1], dz = p[kb + 2] - p[ka + 2], d = Math.hypot(dx, dy, dz) || 1e-6;
          const f = (d - L) / d * 0.5 * st; p[ka] += dx * f; p[ka + 1] += dy * f; p[ka + 2] += dz * f; p[kb] -= dx * f; p[kb + 1] -= dy * f; p[kb + 2] -= dz * f;
        }
        for (let i = 0; i < this.n; i++) { // zemin + sürtünme
          const k = i * 3, g = this.ground(p[k], p[k + 2]) + RAD[i];
          if (p[k + 1] < g) {
            const vy = (p[k + 1] - o[k + 1]) / h;
            if (!this.hit[i] && vy < -1.6 && (i === 0 || i === 1 || i === 2)) this.events.push({ x: p[k], y: g, z: p[k + 2], v: -vy, part: i });
            this.hit[i] = 1; p[k + 1] = g; o[k] = p[k] - (p[k] - o[k]) * 0.55; o[k + 2] = p[k + 2] - (p[k + 2] - o[k + 2]) * 0.55;
          }
        }
      }
      for (let i = 0; i < this.n * 3; i++) maxMove = Math.max(maxMove, Math.abs(p[i] - o[i]));
    }
    this.still = maxMove < 0.0015 ? this.still + dt : 0;
    if (this.still > 0.6 || this.t > 8) this.asleep = true;
  }
  get(i, out) { out[0] = this.p[i * 3]; out[1] = this.p[i * 3 + 1]; out[2] = this.p[i * 3 + 2]; return out; }
}

// kumaş: cols×rows ızgara, sol sütun direğe sabit; pos dünya koordinatında
export class ClothGrid {
  constructor(x, y, z, w, h, cols, rows, dir = 0) {
    this.cols = cols; this.rows = rows; this.n = cols * rows; this.p = new Float32Array(this.n * 3); this.o = new Float32Array(this.n * 3); this.pin = new Float32Array(this.n * 3);
    this.sx = w / (cols - 1); this.sy = h / (rows - 1); this.diag = Math.hypot(this.sx, this.sy);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const i = r * cols + c, k = i * 3, px = x + Math.cos(dir) * c * this.sx, pz = z + Math.sin(dir) * c * this.sx, py = y - r * this.sy;
      this.p[k] = this.o[k] = this.pin[k] = px; this.p[k + 1] = this.o[k + 1] = this.pin[k + 1] = py; this.p[k + 2] = this.o[k + 2] = this.pin[k + 2] = pz;
    }
    this.t = Math.random() * 100;
  }
  step(dt, wx, wz, gust) {
    this.t += dt; const h = Math.min(dt, 1 / 30), p = this.p, o = this.o, C = this.cols, R = this.rows;
    for (let i = 0; i < this.n; i++) {
      const k = i * 3, c = i % C; if (c === 0) { p[k] = this.pin[k]; p[k + 1] = this.pin[k + 1]; p[k + 2] = this.pin[k + 2]; o[k] = p[k]; o[k + 1] = p[k + 1]; o[k + 2] = p[k + 2]; continue; }
      const fl = 0.7 + 0.6 * Math.sin(this.t * 6.1 + c * 0.9 + (i / C) * 0.7) * gust; // dalgalanma
      const ax = wx * 9 * fl, az = wz * 9 * fl, ay = -9.8 * 0.35 + Math.sin(this.t * 4.3 + c) * 0.6 * gust;
      const vx = (p[k] - o[k]) * 0.97, vy = (p[k + 1] - o[k + 1]) * 0.97, vz = (p[k + 2] - o[k + 2]) * 0.97;
      o[k] = p[k]; o[k + 1] = p[k + 1]; o[k + 2] = p[k + 2];
      p[k] += vx + ax * h * h; p[k + 1] += vy + ay * h * h; p[k + 2] += vz + az * h * h;
    }
    const sat = (a, b, L) => {
      const ka = a * 3, kb = b * 3, dx = p[kb] - p[ka], dy = p[kb + 1] - p[ka + 1], dz = p[kb + 2] - p[ka + 2], d = Math.hypot(dx, dy, dz) || 1e-6, f = (d - L) / d;
      const wa = a % C === 0 ? 0 : 0.5, wb = b % C === 0 ? 0 : 0.5, s = wa + wb; if (!s) return;
      p[ka] += dx * f * wa / s; p[ka + 1] += dy * f * wa / s; p[ka + 2] += dz * f * wa / s; p[kb] -= dx * f * wb / s; p[kb + 1] -= dy * f * wb / s; p[kb + 2] -= dz * f * wb / s;
    };
    for (let it = 0; it < 4; it++) for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
      const i = r * C + c; if (c < C - 1) sat(i, i + 1, this.sx); if (r < R - 1) sat(i, i + C, this.sy); if (c < C - 1 && r < R - 1) sat(i, i + C + 1, this.diag);
    }
  }
}
