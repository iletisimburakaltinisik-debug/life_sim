// =====================================================================
// MODAL SENTEZ PARAMETRELERİ — darbe sesinin "fiziği" (saf fonksiyon, Node'da test edilir)
// Bir nesneye vurulunca titreşim kipleri (frekans, sönüm, genlik) çalar.
// Malzeme kip yapısını belirler; nesneye özgü tını tohumu frekansları kaydırır
// (her ağaç/kaya biraz farklı); darbe gücü parlaklığı ve kip sayısını artırır.
// =====================================================================
// oranlar: temel frekansa göre; d: sönüm süresi (sn); a: göreli genlik
export const MATERIALS = {
  wood:  { f0: 170, modes: [[1, 0.13, 1], [2.32, 0.08, 0.55], [4.1, 0.05, 0.3], [6.7, 0.03, 0.16]], click: 900, clickQ: 1.1, noise: 0.35 },
  stone: { f0: 620, modes: [[1, 0.09, 1], [1.93, 0.06, 0.7], [3.11, 0.045, 0.45], [4.67, 0.03, 0.3], [6.2, 0.02, 0.2]], click: 3200, clickQ: 1.8, noise: 0.5 },
  metal: { f0: 1180, modes: [[1, 0.9, 1], [2.76, 0.6, 0.6], [5.4, 0.42, 0.42], [8.93, 0.3, 0.28], [13.3, 0.2, 0.2], [1.51, 0.7, 0.35]], click: 5200, clickQ: 2.5, noise: 0.25 },
  flesh: { f0: 95, modes: [[1, 0.09, 1], [1.7, 0.06, 0.4]], click: 380, clickQ: 0.8, noise: 0.6 },
  dirt:  { f0: 120, modes: [[1, 0.05, 0.6]], click: 420, clickQ: 0.7, noise: 0.9 },
  straw: { f0: 300, modes: [[1, 0.03, 0.3]], click: 2600, clickQ: 0.6, noise: 0.95 },
};
// küçük, belirlenimli karma (tohum → 0..1)
export function hash01(n) { let x = (n | 0) * 374761393 + 668265263; x = (x ^ (x >>> 13)) * 1274126177; x ^= x >>> 16; return (x >>> 0) / 4294967296; }

// mat: malzeme; strength: 0..2 (darbe gücü); seed: nesne tohumu (aynı nesne benzer tınlar); size: >1 büyük nesne (pes)
export function modalModes(mat, strength = 1, seed = 0, size = 1, jitter = Math.random) {
  const M = MATERIALS[mat] || MATERIALS.wood, st = Math.max(0.05, Math.min(2, strength));
  const base = M.f0 * (0.88 + hash01(seed) * 0.24) / Math.pow(Math.max(0.2, size), 0.6);
  const n = Math.max(1, Math.min(M.modes.length, Math.round(M.modes.length * (0.45 + st * 0.35))));
  const out = [];
  for (let i = 0; i < n; i++) {
    const [r, d, a] = M.modes[i];
    const f = base * r * (1 + (hash01(seed * 31 + i * 7) - 0.5) * 0.06) * (1 + (jitter() - 0.5) * 0.02); // nesne tınısı + her vuruşta küçük sapma
    if (f > 16000) continue;
    out.push({ f, d: d * (0.8 + st * 0.2) * Math.pow(Math.max(0.2, size), 0.4), a: a * Math.min(1, 0.35 + st * 0.5) });
  }
  return { modes: out, click: M.click * (0.7 + st * 0.3), clickQ: M.clickQ, noise: M.noise * Math.min(1, 0.4 + st * 0.4), gain: Math.min(1, 0.25 + st * 0.45) };
}
