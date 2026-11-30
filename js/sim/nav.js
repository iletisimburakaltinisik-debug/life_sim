// =====================================================================
// NAVİGASYON (bütçeli ızgara A*, görüş hattı yumuşatma, önbellek)
// =====================================================================
import { N, cellX, toCell, idx } from '../core/constants.js';

export class NavigationSystem {
  constructor(world) {
    this.w = world; const S = N * N;
    this.g = new Float32Array(S); this.came = new Int32Array(S); this.open = new Uint32Array(S); this.closed = new Uint32Array(S);
    this.gen = 1; this.heapIdx = []; this.heapF = [];
    this.budget = 0; this.cache = new Map(); this.cacheVersion = -1; this.stats = { searches: 0, cacheHits: 0 };
  }
  resetBudget(n) { this.budget = n; }
  stepCost(c) { const w = this.w.wear[c]; return 1 - Math.min(0.45, w / 200); }
  nearestPassable(i, j) {
    const W = this.w;
    if (W.passable(idx(i, j))) return idx(i, j);
    for (let r = 1; r < 8; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
      const x = i + di, y = j + dj; if (x < 0 || y < 0 || x >= N || y >= N) continue;
      if (W.passable(idx(x, y))) return idx(x, y);
    }
    return -1;
  }
  // returns array of {x,z} | null (no path) | undefined (deferred, budget exhausted)
  findPath(sx, sz, tx, tz) {
    const W = this.w;
    if (this.cacheVersion !== W.navVersion) { this.cache.clear(); this.cacheVersion = W.navVersion; }
    const si = toCell(sx), sj = toCell(sz);
    const goal = this.nearestPassable(toCell(tx), toCell(tz)); if (goal < 0) return null;
    let start = idx(si, sj), pre = null;
    if (!W.passable(start)) { start = this.nearestPassable(si, sj); if (start < 0) return null; pre = { x: cellX(start % N), z: cellX((start / N) | 0) }; }
    if (start === goal) return pre ? [pre, { x: tx, z: tz }] : [{ x: tx, z: tz }];
    const key = start * 20000 + goal;
    const cached = this.cache.get(key);
    if (cached === 0) { this.stats.cacheHits++; return null; } // bilinen ulaşılamaz hedef
    if (cached) { this.stats.cacheHits++; const r = cached.map(p => ({ x: p.x, z: p.z })); r[r.length - 1] = { x: tx, z: tz }; if (pre) r.unshift(pre); return r; }
    if (this.budget <= 0) return undefined;
    this.budget--; this.stats.searches++;
    const gen = ++this.gen; const g = this.g, came = this.came, open = this.open, closed = this.closed;
    const hx = goal % N, hy = (goal / N) | 0;
    const H = c => { const dx = Math.abs(c % N - hx), dy = Math.abs(((c / N) | 0) - hy); return (dx + dy) + (1.4142 - 2) * Math.min(dx, dy); };
    const hi = this.heapIdx, hf = this.heapF; hi.length = 0; hf.length = 0;
    const push = (c, f) => { let k = hi.length; hi.push(c); hf.push(f); while (k > 0) { const p = (k - 1) >> 1; if (hf[p] <= f) break; hi[k] = hi[p]; hf[k] = hf[p]; k = p; } hi[k] = c; hf[k] = f; };
    const pop = () => { const top = hi[0]; const lc = hi.pop(), lf = hf.pop(); if (hi.length) { let k = 0; const n = hi.length; while (true) { let l = 2 * k + 1, r = l + 1, m = k; let mf = lf; if (l < n && hf[l] < mf) { m = l; mf = hf[l]; } if (r < n && hf[r] < mf) { m = r; } if (m === k) break; hi[k] = hi[m]; hf[k] = hf[m]; k = m; } hi[k] = lc; hf[k] = lf; } return top; };
    g[start] = 0; open[start] = gen; came[start] = -1; push(start, H(start));
    let found = false, exp = 0;
    const DX = [1, -1, 0, 0, 1, 1, -1, -1], DY = [0, 0, 1, -1, 1, -1, 1, -1], DC = [1, 1, 1, 1, 1.4142, 1.4142, 1.4142, 1.4142];
    while (hi.length) {
      const c = pop(); if (closed[c] === gen) continue; closed[c] = gen;
      if (c === goal) { found = true; break; }
      if (++exp > 14000) break;
      const cx = c % N, cy = (c / N) | 0;
      for (let d = 0; d < 8; d++) {
        const nx = cx + DX[d], ny = cy + DY[d]; if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
        const nc = ny * N + nx; if (closed[nc] === gen || !W.passable(nc)) continue;
        if (d >= 4 && (!W.passable(cy * N + nx) || !W.passable(ny * N + cx))) continue;
        const slope = Math.abs(W.ch[nc] - W.ch[c]) * 0.6;
        const ng = g[c] + DC[d] * (this.stepCost(nc) + slope);
        if (open[nc] !== gen || ng < g[nc]) { g[nc] = ng; came[nc] = c; open[nc] = gen; push(nc, ng + H(nc)); }
      }
    }
    if (!found) { if (this.cache.size > 600) this.cache.clear(); this.cache.set(key, 0); return null; }
    const cells = []; for (let c = goal; c !== -1; c = came[c]) cells.push(c); cells.reverse();
    // LOS smoothing
    const pts = []; let anchor = 0;
    for (let k = 2; k < cells.length; k++) {
      if (!this.los(cells[anchor], cells[k]) || k - anchor > 10) { pts.push(cells[k - 1]); anchor = k - 1; }
    }
    pts.push(goal);
    const out = pts.map(c => ({ x: cellX(c % N), z: cellX((c / N) | 0) }));
    out[out.length - 1] = { x: tx, z: tz };
    if (this.cache.size > 600) this.cache.clear();
    this.cache.set(key, out.map(p => ({ x: p.x, z: p.z })));
    if (pre) out.unshift(pre);
    return out;
  }
  los(a, b) {
    let x0 = a % N, y0 = (a / N) | 0; const x1 = b % N, y1 = (b / N) | 0;
    const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1; let err = dx - dy;
    while (true) {
      if (!this.w.passable(y0 * N + x0)) return false;
      if (x0 === x1 && y0 === y1) return true;
      const e2 = 2 * err; if (e2 > -dy) { err -= dy; x0 += sx; } if (e2 < dx) { err += dx; y0 += sy; }
    }
  }
}
