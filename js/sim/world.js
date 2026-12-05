// =====================================================================
// DÜNYA YÖNETİCİSİ (arazi ızgarası, nehir, kaynaklar, arsa)
// =====================================================================
import { N, CELL, HALF, Noise, clamp, lerp, smooth, cellX, toCell, idx, dist2 } from '../core/constants.js';

export class WorldManager {
  constructor(rng, opts = {}) {
    this.rng = rng; this.noise = new Noise(rng); this.noise2 = new Noise(rng);
    this.opts = Object.assign({ hills: 1, forest: 1, rocks: 320, iron: 6, berries: 380, river: 1 }, opts);
    this.vh = new Float32Array((N + 1) * (N + 1));
    this.ch = new Float32Array(N * N);
    this.water = new Uint8Array(N * N);
    this.steep = new Uint8Array(N * N);
    this.blocked = new Uint8Array(N * N);
    this.occ = new Int32Array(N * N).fill(-1); // bina id / -2 rezerve / -3 kapı
    this.bridge = new Uint8Array(N * N);
    this.wear = new Float32Array(N * N);
    this.nodeAt = new Int32Array(N * N).fill(-1);
    this.nodes = [];
    this.bridges = [];
    this.terrainVersion = 0; this.wearVersion = 0; this.navVersion = 0; this.nodeVersion = 0;
    this.changedNodes = new Set();
    this.BK = 8; this.NB = N / this.BK; this.buckets = {};
    this.generate();
  }
  riverX(z) { return 26 + Math.sin(z * 0.03) * 20 + Math.sin(z * 0.011 + 1.3) * 14; }
  rawHeight(x, z) {
    const n = this.noise, H = this.opts.hills;
    let h = (n.fbm(x * 0.011 + 10, z * 0.011 + 10, 5) - 0.45) * 16 * H + 3.2;
    h += Math.pow(Math.max(0, n.fbm(x * 0.022 + 77, z * 0.022 - 30, 3) - 0.55), 1.5) * 40 * H;
    // izole ada: kıyıya yakın tepeler, sonra kumsal ve açık deniz
    const e = (Math.max(Math.abs(x), Math.abs(z)) * 0.55 + Math.hypot(x, z) * 0.45) / HALF + (n.n(x * 0.02 + 40, z * 0.02 - 9) - 0.5) * 0.12;
    h += smooth(0.55, 0.72, e) * 6 * (1 - smooth(0.74, 0.86, e));
    const td = Math.min(Math.hypot(x - this.tc.x, z - this.tc.z), this.opts.orcs ? Math.hypot(x - this.oc.x, z - this.oc.z) * 1.15 : 1e9);
    h = lerp(2.4 + n.fbm(x * 0.05, z * 0.05, 2) * 0.8, h, smooth(26, 62, td));
    h = Math.max(h, 0.9);
    const coast = smooth(0.8, 0.95, e); // kumsal → deniz
    if (coast > 0) h = lerp(h, -3.2, coast);
    const d = Math.abs(x - this.riverX(z)), w = (5.5 + this.noise2.n(z * 0.03, 3) * 2.5) * this.opts.river;
    if (d < w) h = lerp(-1.8, 0.2, Math.pow(d / w, 2));
    else h = lerp(0.35, h, smooth(0, 12, d - w));
    return h;
  }
  generate() {
    const rng = this.rng, O = this.opts;
    this.tc = { x: -62, z: 6 }; this.oc = { x: 112, z: -12 }; // insan kasabası / ork obası (nehrin doğusu)
    for (let vj = 0; vj <= N; vj++) for (let vi = 0; vi <= N; vi++) {
      const x = vi * CELL - HALF, z = vj * CELL - HALF;
      this.vh[vj * (N + 1) + vi] = this.rawHeight(x, z);
    }
    this.recomputeCells(0, 0, N, N);
    // nehir üzerindeki köprüler
    for (const bz of [-120, -50, 6, 64, 124]) {
      const j = toCell(bz); const rx = this.riverX(cellX(j));
      const cells = [];
      for (let i = 0; i < N; i++) { const x = cellX(i); if (Math.abs(x - rx) < 14 * Math.max(1, O.river)) { const c = idx(i, j); if (this.water[c] || this.ch[c] < 0.6) { this.bridge[c] = 1; cells.push(i); } } }
      if (!cells.length) continue;
      this.bridges.push({ j, i0: Math.min(...cells) - 1, i1: Math.max(...cells) + 1, z: cellX(j) });
      for (const i of [Math.min(...cells) - 1, Math.max(...cells) + 1]) if (i >= 0 && i < N) this.bridge[idx(i, j)] = 1;
    }
    this.tcCell = { i: toCell(this.tc.x), j: toCell(this.tc.z) }; this.ocCell = { i: toCell(this.oc.x), j: toCell(this.oc.z) };
    this.centers = { human: this.tc, orc: this.oc }; this.centerCells = { human: this.tcCell, orc: this.ocCell };
    // ---- kaynaklar ----
    const n = this.noise2;
    const tryNode = (i, j, type) => {
      const c = idx(i, j);
      if (this.water[c] || this.bridge[c] || this.nodeAt[c] >= 0 || this.steep[c]) return null;
      if (this.ch[c] < 0.5) return null;
      return this.addNode(type, i, j);
    };
    const fo = O.forest;
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
      const x = cellX(i), z = cellX(j);
      const td = Math.min(Math.hypot(x - this.tc.x, z - this.tc.z), this.opts.orcs ? Math.hypot(x - this.oc.x, z - this.oc.z) : 1e9);
      if (td < 22) continue;
      const dens = n.fbm(x * 0.028 + 100, z * 0.028 - 50, 4);
      const p = (dens - 0.48 / Math.max(0.3, Math.sqrt(fo))) * 2.2 * fo * smooth(22, 40, td);
      if (rng.next() < p) tryNode(i, j, 'tree');
      else if (rng.next() < 0.012 * fo * smooth(18, 30, td)) tryNode(i, j, 'tree');
    }
    for (let k = 0; k < O.rocks * 6 && this.count('rock') < O.rocks; k++) {
      const i = rng.int(2, N - 3), j = rng.int(2, N - 3); const x = cellX(i), z = cellX(j);
      const td = Math.min(Math.hypot(x - this.tc.x, z - this.tc.z), this.opts.orcs ? Math.hypot(x - this.oc.x, z - this.oc.z) : 1e9);
      if (td < 24) continue;
      if (this.ch[idx(i, j)] > 3.5 || rng.chance(0.25)) tryNode(i, j, 'rock');
    }
    // tepelerde demir yatakları
    const cands = [];
    for (let k = 0; k < 4000; k++) {
      const i = rng.int(6, N - 7), j = rng.int(6, N - 7), x = cellX(i), z = cellX(j);
      const td = Math.min(Math.hypot(x - this.tc.x, z - this.tc.z), this.opts.orcs ? Math.hypot(x - this.oc.x, z - this.oc.z) : 1e9);
      if (td > 40 && td < 170 && this.ch[idx(i, j)] > 3 * Math.min(1, O.hills)) cands.push({ i, j, h: this.ch[idx(i, j)] + rng.next() * 3 });
    }
    cands.sort((a, b) => b.h - a.h);
    const centers = [];
    for (const c of cands) { if (centers.length >= O.iron) break; if (centers.every(o => Math.hypot(o.i - c.i, o.j - c.j) > 22)) centers.push(c); }
    for (const c of centers) for (let k = 0; k < 40; k++) {
      const i = clamp(c.i + rng.int(-5, 5), 1, N - 2), j = clamp(c.j + rng.int(-5, 5), 1, N - 2);
      if (this.nodeAt[idx(i, j)] >= 0 && this.nodes[this.nodeAt[idx(i, j)]].type === 'tree') this.removeNode(this.nodes[this.nodeAt[idx(i, j)]]);
      tryNode(i, j, 'iron');
    }
    this.ironCenters = centers;
    for (let k = 0; k < O.berries * 25 && this.count('berry') < O.berries; k++) {
      const i = rng.int(2, N - 3), j = rng.int(2, N - 3), x = cellX(i), z = cellX(j);
      const td = Math.min(Math.hypot(x - this.tc.x, z - this.tc.z), this.opts.orcs ? Math.hypot(x - this.oc.x, z - this.oc.z) : 1e9);
      if (td < 14 || td > 140) continue;
      const dens = n.fbm(x * 0.028 + 100, z * 0.028 - 50, 4);
      if (dens > 0.38 && dens < 0.6) tryNode(i, j, 'berry');
    }
    this.changedNodes.clear();
  }
  count(type) { let c = 0; for (const nd of this.nodes) if (nd.type === type && nd.alive) c++; return c; }
  addNode(type, i, j) {
    const max = type === 'tree' ? 6 : type === 'rock' ? 20 : type === 'iron' ? 12 : 5;
    const nd = { id: this.nodes.length, type, i, j, x: cellX(i) + (this.rng.next() - 0.5) * 0.8, z: cellX(j) + (this.rng.next() - 0.5) * 0.8,
      amount: max, max, growth: 1, alive: true, reservedBy: -1, regrowT: 0, rot: this.rng.next() * 6.28, scale: 0.8 + this.rng.next() * 0.5,
      variant: type === 'tree' ? (this.ch[idx(i, j)] > 4 || this.rng.chance(0.45) ? 1 : 0) : 0 };
    this.nodes.push(nd); this.nodeAt[idx(i, j)] = nd.id;
    const key = type + ':' + Math.floor(i / this.BK) + ',' + Math.floor(j / this.BK);
    (this.buckets[key] || (this.buckets[key] = [])).push(nd);
    return nd;
  }
  removeNode(nd) { nd.alive = false; nd.amount = 0; this.nodeAt[idx(nd.i, nd.j)] = -1; this.markNode(nd); }
  markNode(nd) { this.changedNodes.add(nd.id); this.nodeVersion++; }
  findNearestNode(type, x, z, pred, maxR = 9) {
    const bi = Math.floor(toCell(x) / this.BK), bj = Math.floor(toCell(z) / this.BK);
    let best = null, bd = Infinity;
    for (let r = 0; r <= maxR; r++) {
      for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
        const list = this.buckets[type + ':' + (bi + di) + ',' + (bj + dj)]; if (!list) continue;
        for (const nd of list) {
          if (!nd.alive || nd.amount <= 0 || (nd.reservedBy >= 0)) continue;
          if (pred && !pred(nd)) continue;
          const d = dist2(x, z, nd.x, nd.z); if (d < bd) { bd = d; best = nd; }
        }
      }
      if (best && r >= 1 && Math.sqrt(bd) < (r - 0.5) * this.BK * CELL) break;
    }
    return best;
  }
  recomputeCells(i0, j0, i1, j1) {
    for (let j = Math.max(0, j0); j < Math.min(N, j1); j++) for (let i = Math.max(0, i0); i < Math.min(N, i1); i++) {
      const a = this.vh[j * (N + 1) + i], b = this.vh[j * (N + 1) + i + 1], c = this.vh[(j + 1) * (N + 1) + i], d = this.vh[(j + 1) * (N + 1) + i + 1];
      const h = (a + b + c + d) / 4, c0 = idx(i, j);
      this.ch[c0] = h; this.water[c0] = h < 0.12 ? 1 : 0;
      this.steep[c0] = (Math.max(a, b, c, d) - Math.min(a, b, c, d)) > 2.6 ? 1 : 0;
    }
  }
  heightAt(x, z) {
    const fx = clamp((x + HALF) / CELL, 0, N - 0.001), fz = clamp((z + HALF) / CELL, 0, N - 0.001);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, W = N + 1;
    const a = this.vh[j * W + i], b = this.vh[j * W + i + 1], c = this.vh[(j + 1) * W + i], d = this.vh[(j + 1) * W + i + 1];
    return lerp(lerp(a, b, u), lerp(c, d, u), v);
  }
  groundAt(x, z) { const c = idx(toCell(x), toCell(z)); const h = this.heightAt(x, z); return this.bridge[c] ? Math.max(h, 0.75) : h; }
  passable(c) { return this.bridge[c] === 1 || (!this.water[c] && !this.blocked[c] && !this.steep[c]); }
  // taraf: insanlar nehrin batısına, orklar doğusuna yerleşir (birbirinin topraklarına yerleşemez)
  sideOf(x, z) { return x > this.riverX(z) ? 'orc' : 'human'; }
  isFree(i, j, s, margin = 1, faction = 'human') {
    if (i - margin < 1 || j - margin < 1 || i + s + margin >= N - 1 || j + s + margin >= N - 1) return false;
    let hmin = 1e9, hmax = -1e9;
    for (let y = j - margin; y < j + s + margin; y++) for (let x = i - margin; x < i + s + margin; x++) {
      const c = idx(x, y);
      if (this.occ[c] !== -1 || this.bridge[c] || this.water[c]) return false;
      const inside = x >= i && x < i + s && y >= j && y < j + s;
      if (inside) {
        if (this.steep[c]) return false;
        const nd = this.nodeAt[c]; if (nd >= 0 && this.nodes[nd].type !== 'tree' && this.nodes[nd].type !== 'berry') return false;
        hmin = Math.min(hmin, this.ch[c]); hmax = Math.max(hmax, this.ch[c]);
      }
    }
    if (hmax - hmin > 3) return false;
    const ci = i + s / 2, cj = j + s / 2;
    if (Math.hypot(ci - this.tcCell.i, cj - this.tcCell.j) < 6 || Math.hypot(ci - this.ocCell.i, cj - this.ocCell.j) < 6) return false;
    const wx = (ci + 0.5) * CELL - HALF, wz = (cj + 0.5) * CELL - HALF, rx = this.riverX(wz);
    if (faction === 'orc' ? wx < rx + 10 : wx > rx - 10) return false;
    return true;
  }
  reserve(i, j, s, v) { for (let y = j; y < j + s; y++) for (let x = i; x < i + s; x++) this.occ[idx(x, y)] = v; }
  flatten(i, j, s) {
    let sum = 0, cnt = 0; const W = N + 1;
    for (let y = j; y <= j + s; y++) for (let x = i; x <= i + s; x++) { sum += this.vh[y * W + x]; cnt++; }
    const avg = Math.max(0.8, sum / cnt);
    for (let y = j - 1; y <= j + s + 1; y++) for (let x = i - 1; x <= i + s + 1; x++) {
      if (x < 0 || y < 0 || x > N || y > N) continue;
      const edge = (x < i || y < j || x > i + s || y > j + s);
      this.vh[y * W + x] = edge ? lerp(this.vh[y * W + x], avg, 0.5) : avg;
    }
    this.recomputeCells(i - 2, j - 2, i + s + 2, j + s + 2);
    this.terrainVersion++; this.navVersion++;
  }
  addWear(c) {
    const before = this.wear[c]; this.wear[c] = Math.min(400, before + 1);
    if ((before < 25 && this.wear[c] >= 25) || (before < 90 && this.wear[c] >= 90)) this.wearVersion++;
  }
  decayWear() { for (let c = 0; c < N * N; c++) this.wear[c] *= 0.96; this.wearVersion++; }
}
