// =====================================================================
// RÜZGÂR ALANI — tek kaynak: çimen/ağaç salınımı, saç, etek, bayrak,
// parçacık ve rüzgâr sesi aynı vektörü okur. Zamanda ve uzayda esintili.
// =====================================================================
export class WindField {
  constructor() { this.t = 0; this.base = 0.3; this.dir = 0.7; this.gust = 0.5; this.strength = 0.3; this.x = 0.2; this.z = 0.2; }
  update(dt, base) {
    this.t += dt; const t = this.t; this.base = base;
    this.dir += (Math.sin(t * 0.031) * 0.6 + Math.sin(t * 0.0127 + 2) * 0.4) * dt * 0.08; // yön yavaşça döner
    const g = 0.5 + 0.28 * Math.sin(t * 0.37) + 0.16 * Math.sin(t * 0.91 + 1.3) + 0.06 * Math.sin(t * 2.3 + 0.4);
    this.gust = Math.max(0, Math.min(1, g));
    this.strength = base * (0.55 + 0.9 * this.gust) + 0.03;
    this.x = Math.cos(this.dir) * this.strength; this.z = Math.sin(this.dir) * this.strength;
  }
  // yerel şiddet: alan boyunca ilerleyen esinti dalgaları
  at(x, z) {
    const t = this.t, w = 0.75 + 0.25 * Math.sin(x * 0.045 * Math.cos(this.dir) + z * 0.045 * Math.sin(this.dir) - t * 1.4) + 0.12 * Math.sin(x * 0.13 - t * 2.1 + z * 0.07);
    return this.strength * w;
  }
}
