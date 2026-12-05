// =====================================================================
// YAYLAR — ikinci derece dinamik (f = frekans Hz, z = sönüm, r = ilk tepki)
// Pozlar hedefe sert lerp yerine yay gibi gider: aşma, gecikmeli takip,
// geri yaylanma. Darbeler hıza itki olarak eklenir. three.js bağımsız (Node'da test edilir).
// =====================================================================
const PI = Math.PI;
export function springK(f, z, r) {
  const w = 2 * PI * f;
  return { k1: z / (PI * f), k2: 1 / (w * w), k3: r * z / w };
}
// y, v, xp: aynı anahtarlı nesneler (yerinde güncellenir); x: hedef
export function springStep(keys, y, v, x, xp, dt, K) {
  if (!(dt > 0)) return;
  const n = dt > 1 / 25 ? Math.min(4, Math.ceil(dt / (1 / 25))) : 1, h = dt / n; // k2 sınırı her adımı kararlı kılar; alt adım yalnızca çok yavaş karelerde
  const k2 = Math.max(K.k2, h * h / 2 + h * K.k1 / 2, h * K.k1); // kararlılık sınırı
  for (const key of keys) {
    const dx = x[key] - xp[key], xd = Math.abs(dx) > 0.6 ? 0 : dx / dt; let yy = y[key], vv = v[key]; // poz değişiminde sıçrama yok
    for (let i = 0; i < n; i++) { yy += h * vv; vv += h * (x[key] + K.k3 * xd - yy - K.k1 * vv) / k2; }
    if (!Number.isFinite(yy) || !Number.isFinite(vv)) { yy = x[key]; vv = 0; }
    y[key] = yy; v[key] = vv; xp[key] = x[key];
  }
}
// tek değişkenli sönümlü yay (ikincil hareket: saç, etek); s = { y, v }
export function damp(s, target, dt, omega, zeta) {
  const n = Math.min(4, Math.max(1, Math.ceil(dt / (1 / 40)))), h = dt / n;
  for (let i = 0; i < n; i++) { const a = omega * omega * (target - s.y) - 2 * zeta * omega * s.v; s.v += a * h; s.y += s.v * h; }
  if (!Number.isFinite(s.y)) { s.y = target; s.v = 0; }
  return s.y;
}
