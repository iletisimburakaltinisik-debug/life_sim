// =====================================================================
// PROSEDÜREL SİM BEDENİ (Aşama 2) — profil halkalarından üretilen sürekli beden:
//  • gövde, kollar ve bacaklar tek parça tüpler; eklemlerde iki kemik harmanlanır
//    (dirsek, diz, omuz, kalça, bel, boyun kopmaz)
//  • 5 biçim kanalı (köşe başına fark vektörü): kas, kilo, kadın, yaş, gebelik
//  • el: avuç + başparmak + işaret + parmak grubu; kıvrılma shader'da (kavrama, yumruk)
//  • ayakkabı ve çıplak ayak, insan ve ork başı, kundaklı bebek
// Geometri kemiğin yerel uzayında yazılır, bağlama (bind) matrisiyle model uzayına taşınır.
// =====================================================================
import * as THREE from 'three';

export const NM = 5; // biçim kanalı sayısı: 0 kas, 1 kilo, 2 kadın, 3 yaş (+yaşlı / −çocuk), 4 gebelik
const TAU = Math.PI * 2;
const sgnPow = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);
const lerp = (a, b, u) => a + (b - a) * u;
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// köşe noktası toplayıcı (indekssiz üçgen listesi; her köşe kendi özniteliklerini taşır)
export class MeshBuilder {
  constructor() { this.P = []; this.N = []; this.part = []; this.B = []; this.W = []; this.F = []; this.M = Array.from({ length: NM }, () => []); this.rings = []; }
  vert(v) {
    this.P.push(v.p[0], v.p[1], v.p[2]); this.N.push(v.n[0], v.n[1], v.n[2]); this.part.push(v.part);
    this.B.push(v.b0, v.b1); this.W.push(v.w); const f = v.f || [0, 0, 0, 0]; this.F.push(f[0], f[1], f[2], f[3]);
    for (let k = 0; k < NM; k++) { const d = v.m && v.m[k]; this.M[k].push(d ? d[0] : 0, d ? d[1] : 0, d ? d[2] : 0); }
  }
  // üçgen yönü köşe normallerine göre seçilir (halka sırası ya da eksen ne olursa olsun dış yüz görünür)
  tri(a, b, c) {
    const ux = b.p[0] - a.p[0], uy = b.p[1] - a.p[1], uz = b.p[2] - a.p[2], vx = c.p[0] - a.p[0], vy = c.p[1] - a.p[1], vz = c.p[2] - a.p[2];
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    const d = fx * (a.n[0] + b.n[0] + c.n[0]) + fy * (a.n[1] + b.n[1] + c.n[1]) + fz * (a.n[2] + b.n[2] + c.n[2]);
    if (d < 0) { this.vert(a); this.vert(c); this.vert(b); } else { this.vert(a); this.vert(b); this.vert(c); }
  }
  geometry() {
    const g = new THREE.BufferGeometry(), F32 = (a, n = 3) => new THREE.Float32BufferAttribute(new Float32Array(a), n);
    // aBP = (kemik 0, kemik 1, ağırlık 0, parça): öznitelik sınırı (16) için tek vec4'te
    const bp = new Float32Array(this.part.length * 4); for (let i = 0; i < this.part.length; i++) { bp[i * 4] = this.B[i * 2]; bp[i * 4 + 1] = this.B[i * 2 + 1]; bp[i * 4 + 2] = this.W[i]; bp[i * 4 + 3] = this.part[i]; }
    g.setAttribute('position', F32(this.P)); g.setAttribute('normal', F32(this.N)); g.setAttribute('aBP', new THREE.Float32BufferAttribute(bp, 4)); g.setAttribute('aF', F32(this.F, 4));
    for (let k = 0; k < NM; k++) g.setAttribute('aM' + k, F32(this.M[k]));
    return g;
  }
}

// ---------------------------------------------------------------- halka tüpü
// rings: [{ y, rx, rz, cx, cz, sq, fr (ön şişkinlik), bk (arka), m: { kanal: { rx, rz, cz, fr, bk, cx } } }]
// axis: 'y' (halkalar XZ düzleminde, eksen Y) ya da 'z' (halkalar XY düzleminde, eksen Z; ayakkabı)
function ringPoint(R, a, mv, axis) {
  let rx = R.rx, rz = R.rz, cx = R.cx || 0, cz = R.cz || 0, fr = R.fr || 0, bk = R.bk || 0, y = R.y;
  if (mv) for (let k = 0; k < NM; k++) { const d = R.m && R.m[k]; if (!d || !mv[k]) continue; const s = mv[k]; rx += s * (d.rx || 0); rz += s * (d.rz || 0); cx += s * (d.cx || 0); cz += s * (d.cz || 0); fr += s * (d.fr || 0); bk += s * (d.bk || 0); y += s * (d.y || 0); }
  const e = 2 / (R.sq || 2), ca = Math.cos(a), sa = Math.sin(a);
  let x = rx * sgnPow(ca, e), z = rz * sgnPow(sa, e);
  if (z > 0) z *= 1 + fr * Math.pow(sa, 2); else z *= 1 + bk * Math.pow(sa, 2);
  return axis === 'z' ? [cx + x, cz + z, y] : [cx + x, y, cz + z];
}
const unit = k => { const v = new Array(NM).fill(0); v[k] = 1; return v; };
const UNITS = Array.from({ length: NM }, (_, k) => unit(k));

/**
 * tube(mb, opt): halka listesinden kapalı yüzey.
 * opt: { rings, seg, part, bind (Matrix4; yerelden modele), weights(y) → [b0, b1, w], axis, capStart, capEnd, finger: { pivot:[x,y,z], g }, flip }
 */
export function tube(mb, o) {
  const R = o.rings, seg = o.seg, n = R.length, bind = o.bind, axis = o.axis || 'y', rot = new THREE.Matrix3().setFromMatrix4(bind);
  const V = []; // [ring][seg] köşe verisi
  const tl = (p) => new THREE.Vector3(p[0], p[1], p[2]).applyMatrix4(bind);
  const tr = (d) => new THREE.Vector3(d[0], d[1], d[2]).applyMatrix3(rot);
  const fPivot = o.finger ? tl(o.finger.pivot) : null;
  for (let i = 0; i < n; i++) {
    const row = [];
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * TAU + (o.phase || 0), p = ringPoint(R[i], a, null, axis);
      const m = UNITS.map(u => { const q = ringPoint(R[i], a, u, axis); return [q[0] - p[0], q[1] - p[1], q[2] - p[2]]; });
      row.push({ lp: p, a, m });
    }
    V.push(row);
  }
  // normal: halka ve açı yönündeki komşulardan (merkezden dışarı dönük)
  const out = [];
  for (let i = 0; i < n; i++) {
    const r = [];
    for (let j = 0; j < seg; j++) {
      const P = V[i][j].lp, A = V[i][(j + 1) % seg].lp, Bp = V[i][(j + seg - 1) % seg].lp;
      const U = V[Math.min(n - 1, i + 1)][j].lp, D = V[Math.max(0, i - 1)][j].lp;
      const da = new THREE.Vector3(A[0] - Bp[0], A[1] - Bp[1], A[2] - Bp[2]), dy = new THREE.Vector3(U[0] - D[0], U[1] - D[1], U[2] - D[2]);
      const nn = new THREE.Vector3().crossVectors(da, dy);
      const c = axis === 'z' ? new THREE.Vector3(R[i].cx || 0, R[i].cz || 0, R[i].y) : new THREE.Vector3(R[i].cx || 0, R[i].y, R[i].cz || 0);
      const radial = new THREE.Vector3(P[0], P[1], P[2]).sub(c);
      if (nn.lengthSq() < 1e-12) nn.copy(radial.lengthSq() > 1e-12 ? radial : (axis === 'z' ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0)));
      if (nn.dot(radial) < 0) nn.negate();
      nn.normalize(); if (o.flip) nn.negate();
      const yv = axis === 'z' ? P[2] : P[1];
      const [b0, b1, w] = o.weights(yv, P);
      const wp = tl(P), wn = tr([nn.x, nn.y, nn.z]).normalize();
      r.push({ p: [wp.x, wp.y, wp.z], n: [wn.x, wn.y, wn.z], part: o.part, b0, b1, w, m: V[i][j].m.map(d => { const t = tr(d); return [t.x, t.y, t.z]; }), f: fPivot ? [fPivot.x, fPivot.y, fPivot.z, o.finger.g] : null });
    }
    out.push(r);
  }
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < seg; j++) {
    const a = out[i][j], b = out[i][(j + 1) % seg], c = out[i + 1][j], d = out[i + 1][(j + 1) % seg];
    if (o.flip) { mb.tri(a, c, b); mb.tri(b, c, d); } else { mb.tri(a, b, c); mb.tri(b, d, c); }
  }
  const cap = (ri, dirSign) => { // yelpaze kapak: halka merkezinde tek köşe
    const ring = out[ri], R0 = R[ri], cl = axis === 'z' ? [R0.cx || 0, R0.cz || 0, R0.y] : [R0.cx || 0, R0.y, R0.cz || 0];
    const ax = axis === 'z' ? [0, 0, dirSign] : [0, dirSign, 0], wp = tl(cl), wn = tr(ax).normalize();
    const yv = R0.y, [b0, b1, w] = o.weights(yv, cl);
    const m = UNITS.map(u => { let s = [0, 0, 0]; for (let j = 0; j < seg; j++) { const q = ring[j].m[u.indexOf(1)]; s = [s[0] + q[0] / seg, s[1] + q[1] / seg, s[2] + q[2] / seg]; } return s; });
    const C = { p: [wp.x, wp.y, wp.z], n: [wn.x, wn.y, wn.z], part: o.part, b0, b1, w, m, f: ring[0].f };
    for (let j = 0; j < seg; j++) { const a = ring[j], b = ring[(j + 1) % seg]; const cap = { ...a, n: C.n }, cbp = { ...b, n: C.n }; if ((dirSign > 0) !== !!o.flip) mb.tri(cap, C, cbp); else mb.tri(cap, cbp, C); }
  };
  if (o.capStart) cap(0, R[0].y < R[n - 1].y ? -1 : 1);
  if (o.capEnd) cap(n - 1, R[n - 1].y > R[0].y ? 1 : -1);
  mb.rings.push({ part: o.part, out, seg });
  return out;
}

// sert bir geometriyi (eski parçalar: saç, şapka, alet…) tek kemiğe bağla
export function rigid(mb, geo, part, bone, bind) {
  const g = geo.index ? geo.toNonIndexed() : geo, P = g.attributes.position, N = g.attributes.normal, rot = new THREE.Matrix3().setFromMatrix4(bind), v = new THREE.Vector3(), nv = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i).applyMatrix4(bind); nv.fromBufferAttribute(N, i).applyMatrix3(rot).normalize();
    mb.vert({ p: [v.x, v.y, v.z], n: [nv.x, nv.y, nv.z], part, b0: bone, b1: bone, w: 1 });
  }
}

// elips gövdeli küçük kapalı şekil (burun, kulak, parmak ucu…): tube ile kutuplara kapanan halkalar
function blob(cy, ry, rx, rz, nr, extra = {}) {
  const rings = [];
  for (let i = 0; i <= nr; i++) { const t = i / nr, ph = Math.PI * t, s = Math.sin(ph); rings.push({ y: cy - Math.cos(ph) * ry, rx: Math.max(1e-4, rx * s), rz: Math.max(1e-4, rz * s), ...extra }); }
  return rings;
}

// ---------------------------------------------------------------- beden
// q: ayrıntı düzeyi (0 yakın, 1 orta, 2 uzak); bind(k): kemiğin bağlama matrisi; bone(k): kemik indeksi; part(k): parça indeksi
export function buildBody(mb, q, bind, bone, part, old) {
  const S = [14, 9, 6][q], SL = [12, 8, 5][q], SH = [10, 7, 5][q]; // gövde, uzuv, el/ayak çevre bölütleri
  const pick = (rings, keep) => q === 0 ? rings : rings.filter((_, i) => keep.includes(i)); // uzakta halka sayısı azalır
  const W1 = b => () => [b, b, 1];
  const blend = (bA, bB, y0, y1) => (y) => { const t = sstep(y0, y1, y); return [bA, bB, 1 - t]; }; // y0'da tamamen A, y1'de B

  // --- leğen (pantolon) + gövde (gömlek): kalça kemiği uzayında; bel bölgesi kalça → gövde harmanı
  const torsoW = (y) => { const t = sstep(0.12, 0.34, y); return [bone('hips'), bone('tor'), 1 - t]; };
  const M = (o) => o; // okunabilirlik
  const pelvis = pick([
    { y: -0.155, rx: 0.06, rz: 0.05 },
    { y: -0.13, rx: 0.15, rz: 0.115, m: { 1: { rx: 0.02, rz: 0.015 }, 2: { rx: 0.02 } } },
    { y: -0.06, rx: 0.2, rz: 0.14, bk: 0.12, m: M({ 1: { rx: 0.03, rz: 0.025, bk: 0.1 }, 2: { rx: 0.035, bk: 0.12 }, 3: { rx: -0.01 } }) },
    { y: 0.03, rx: 0.205, rz: 0.145, bk: 0.08, m: { 1: { rx: 0.03, rz: 0.03, fr: 0.1 }, 2: { rx: 0.03, bk: 0.08 }, 4: { fr: 0.15 } } },
    { y: 0.12, rx: 0.195, rz: 0.148, m: { 0: { rx: 0.005 }, 1: { rx: 0.03, rz: 0.04, fr: 0.25 }, 2: { rx: -0.012 }, 3: { rx: 0.012, fr: 0.06 }, 4: { fr: 0.55, rz: 0.03 } } },
  ], [0, 2, 4]);
  tube(mb, { rings: pelvis, seg: S, part: part('hips'), bind: bind('hips'), weights: torsoW, capStart: true });
  const torso = pick([
    { y: 0.12, rx: 0.195, rz: 0.148, m: { 0: { rx: 0.005 }, 1: { rx: 0.03, rz: 0.04, fr: 0.25 }, 2: { rx: -0.012 }, 3: { rx: 0.012, fr: 0.06 }, 4: { fr: 0.55, rz: 0.03 } } },
    { y: 0.24, rx: 0.2, rz: 0.155, m: { 0: { rx: 0.008 }, 1: { rx: 0.035, rz: 0.05, fr: 0.35 }, 2: { rx: -0.02 }, 3: { fr: 0.1, rx: 0.01 }, 4: { fr: 0.9, rz: 0.05, rx: 0.02 } } },
    { y: 0.38, rx: 0.218, rz: 0.165, fr: 0.04, m: { 0: { rx: 0.02, fr: 0.05 }, 1: { rx: 0.03, rz: 0.035, fr: 0.18 }, 2: { rx: -0.018, fr: 0.12 }, 3: { fr: -0.02 }, 4: { fr: 0.35 } } },
    { y: 0.5, rx: 0.235, rz: 0.17, fr: 0.07, bk: 0.03, sq: 2.3, m: { 0: { rx: 0.03, fr: 0.1, bk: 0.03 }, 1: { rx: 0.02, rz: 0.02 }, 2: { rx: -0.022, fr: 0.2 }, 3: { fr: -0.05, bk: 0.06 } } },
    { y: 0.6, rx: 0.262, rz: 0.158, bk: 0.05, sq: 2.8, m: { 0: { rx: 0.035, rz: 0.012 }, 2: { rx: -0.03 }, 3: { rx: -0.01, bk: 0.08 } } },
    { y: 0.69, rx: 0.25, rz: 0.13, sq: 2.6, m: { 0: { rx: 0.03, rz: 0.015 }, 2: { rx: -0.03 }, 3: { rx: -0.015, cz: -0.015 } } },
    { y: 0.755, rx: 0.15, rz: 0.1, m: { 0: { rx: 0.03, rz: 0.01 }, 2: { rx: -0.02 } } },
    { y: 0.8, rx: 0.078, rz: 0.074, m: { 0: { rx: 0.012, rz: 0.01 } } },
  ], [0, 2, 4, 5, 7]);
  tube(mb, { rings: torso, seg: S, part: part('torso'), bind: bind('hips'), weights: torsoW, capEnd: true });
  // kemer: belde ince halka
  if (q < 2) tube(mb, { rings: [{ y: 0.075, rx: 0.205, rz: 0.156, m: pelvis[pelvis.length - 1].m }, { y: 0.135, rx: 0.205, rz: 0.156, m: pelvis[pelvis.length - 1].m }].map(r => ({ ...r, rx: r.rx + 0.006, rz: r.rz + 0.006 })), seg: S, part: part('belt'), bind: bind('hips'), weights: torsoW });

  // --- boyun: gövde → baş harmanı (gövde kemiği uzayında)
  const neckW = (y) => { const t = sstep(0.73, 0.82, y); return [bone('tor'), bone('head'), 1 - t]; };
  tube(mb, { rings: pick([{ y: 0.66, rx: 0.074, rz: 0.07 }, { y: 0.74, rx: 0.066, rz: 0.064, m: { 0: { rx: 0.018, rz: 0.014 }, 2: { rx: -0.008, rz: -0.006 } } }, { y: 0.8, rx: 0.062, rz: 0.06, m: { 0: { rx: 0.014, rz: 0.012 }, 2: { rx: -0.008 } } }, { y: 0.86, rx: 0.058, rz: 0.058 }], [0, 2, 3]), seg: SL, part: part('neck'), bind: bind('tor'), weights: neckW });

  // --- kollar: omuzdan bileğe tek tüp (üst kol uzayında); omuz gövdeye, dirsek ön kola harmanlanır
  for (const side of [-1, 1]) {
    const S_ = side < 0 ? 'L' : 'R', up = bone('upper' + S_), fo = bone('fore' + S_), tor = bone('tor');
    const armW = (y) => y > -0.05 ? [up, tor, 1 - 0.38 * sstep(-0.05, 0.07, y)] : [up, fo, 1 - sstep(-0.27, -0.37, y)];
    const mus = (d) => ({ 0: { rx: d, rz: d * 0.9 }, 1: { rx: d * 0.5, rz: d * 0.5 }, 2: { rx: -d * 0.45, rz: -d * 0.45 }, 3: { rx: -d * 0.4, rz: -d * 0.4 } });
    const arm = [
      { y: 0.05, rx: 0.038, rz: 0.04, cx: -side * 0.035 },
      { y: 0.03, rx: 0.07, rz: 0.072, cx: -side * 0.012, m: mus(0.02) },
      { y: -0.02, rx: 0.084, rz: 0.08, cx: side * 0.004, m: mus(0.024) },
      { y: -0.1, rx: 0.074, rz: 0.077, fr: 0.06, m: mus(0.022) },
      { y: -0.22, rx: 0.064, rz: 0.066, m: mus(0.012) },
      { y: -0.32, rx: 0.058, rz: 0.06, bk: 0.08, m: mus(0.008) },
      { y: -0.4, rx: 0.06, rz: 0.062, m: mus(0.014) },
      { y: -0.5, rx: 0.05, rz: 0.054, m: mus(0.008) },
      { y: -0.585, rx: 0.038, rz: 0.044, m: mus(0.005) },
      { y: -0.61, rx: 0.036, rz: 0.042, m: mus(0.004) },
    ];
    const armK = q === 0 ? arm : q === 1 ? arm.filter((_, i) => [0, 1, 3, 5, 6, 8, 9].includes(i)) : arm.filter((_, i) => [0, 2, 5, 8, 9].includes(i));
    const elbow = armK.findIndex(r => r.y <= -0.32);
    tube(mb, { rings: armK.slice(0, elbow + 1), seg: SL, part: part('upper' + S_), bind: bind('upper' + S_), weights: armW, capStart: true });
    tube(mb, { rings: armK.slice(elbow), seg: SL, part: part('fore' + S_), bind: bind('upper' + S_), weights: armW });
    // el (ön kol uzayında: bilek y −0.28, boğum −0.36, uçlar −0.43); avuç vücuda dönük
    const hb = bind('fore' + S_), hand = part('hand' + S_), inX = -side; // avuç yönü: vücudun içi
    const hm = (s) => ({ 0: { rx: s * 0.6, rz: s, y: 0 } }); // kas: ork/işçi elleri iri
    const palm = [
      { y: -0.27, rx: 0.029, rz: 0.045, m: hm(0.004) },
      { y: -0.3, rx: 0.034, rz: 0.052, sq: 2.6, m: hm(0.008) },
      { y: -0.34, rx: 0.032, rz: 0.054, sq: 3, m: hm(0.01) },
      { y: -0.365, rx: 0.025, rz: 0.05, sq: 3, m: hm(0.01) },
    ];
    if (q < 2) tube(mb, { rings: q === 0 ? palm : [palm[0], palm[2], palm[3]], seg: SH, part: hand, bind: hb, weights: W1(fo), capEnd: q > 0 });
    if (q === 0) {
      // işaret parmağı (önde), diğer üç parmak (arkada, tek grup), başparmak (ön-iç yanda)
      const fing = (cz, wz, len, g) => tube(mb, { rings: blob(-0.365 - len / 2, len / 2 + 0.006, 0.019, wz, 5).map(r => ({ ...r, cz, cx: inX * 0.004 })), seg: 6, part: hand, bind: hb, weights: W1(fo), finger: { pivot: [inX * 0.004, -0.362, cz], g: (side < 0 ? 0 : 3) + g } });
      fing(0.031, 0.014, 0.074, 2);
      fing(-0.013, 0.034, 0.068, 3);
      tube(mb, { rings: blob(-0.33, 0.034, 0.014, 0.014, 5).map(r => ({ ...r, cx: inX * 0.016 + inX * (r.y + 0.3) * -0.15, cz: 0.044 + (-0.3 - r.y) * 0.25 })), seg: 6, part: hand, bind: hb, weights: W1(fo), finger: { pivot: [inX * 0.016, -0.3, 0.042], g: (side < 0 ? 0 : 3) + 1 } });
    } else if (q === 1) tube(mb, { rings: blob(-0.395, 0.04, 0.02, 0.04, 3), seg: SH, part: hand, bind: hb, weights: W1(fo) }); // eldiven el
  }

  // --- bacaklar: kalçadan bileğe tek tüp (uyluk uzayında); kalça leğene, diz baldıra harmanlanır
  for (const side of [-1, 1]) {
    const S_ = side < 0 ? 'L' : 'R', th = bone('thigh' + S_), sh = bone('shin' + S_), hp = bone('hips');
    const legW = (y) => y > -0.06 ? [th, hp, 1 - 0.45 * sstep(-0.06, 0.06, y)] : [th, sh, 1 - sstep(-0.36, -0.48, y)];
    const lm = (d) => ({ 0: { rx: d, rz: d }, 1: { rx: d * 0.9, rz: d * 0.8 }, 2: { rx: d * 0.25 }, 3: { rx: -d * 0.45, rz: -d * 0.45 } });
    const leg = [
      { y: 0.06, rx: 0.1, rz: 0.1, cx: -side * 0.008 },
      { y: -0.03, rx: 0.104, rz: 0.104, cx: -side * 0.004, m: lm(0.02) },
      { y: -0.16, rx: 0.094, rz: 0.096, fr: 0.04, m: lm(0.022) },
      { y: -0.31, rx: 0.078, rz: 0.08, m: lm(0.012) },
      { y: -0.42, rx: 0.07, rz: 0.072, fr: 0.06, m: lm(0.006) },
      { y: -0.52, rx: 0.072, rz: 0.074, bk: 0.22, m: lm(0.016) },
      { y: -0.66, rx: 0.06, rz: 0.06, bk: 0.08, m: lm(0.01) },
      { y: -0.79, rx: 0.048, rz: 0.05, m: lm(0.004) },
      { y: -0.85, rx: 0.046, rz: 0.048 },
    ];
    const legK = q === 0 ? leg : q === 1 ? leg.filter((_, i) => [0, 1, 3, 4, 5, 7, 8].includes(i)) : leg.filter((_, i) => [0, 2, 4, 6, 8].includes(i));
    const knee = legK.findIndex(r => r.y <= -0.42);
    tube(mb, { rings: legK.slice(0, knee + 1), seg: SL, part: part('thigh' + S_), bind: bind('thigh' + S_), weights: legW, capStart: true });
    tube(mb, { rings: legK.slice(knee), seg: SL, part: part('shin' + S_), bind: bind('thigh' + S_), weights: legW, capEnd: true });
    // ayakkabı (ayak uzayında, eksen Z: topuktan buruna); bilek yakası baldırla harmanlanır
    const fb = bind('foot' + S_), ft = bone('foot' + S_);
    const shoeW = (z, P) => { const t = sstep(0.045, 0.0, P[1]); return [ft, sh, 0.5 + 0.5 * t]; };
    const shoe = (pk, slim) => {
      const rings = [
        { y: -0.075, rx: 0.035 * slim, rz: 0.03, cz: -0.01 },
        { y: -0.065, rx: 0.05 * slim, rz: 0.05, cz: 0.0, sq: 2.6 },
        { y: -0.02, rx: 0.056 * slim, rz: 0.056, cz: 0.005, sq: 2.8 },
        { y: 0.05, rx: 0.056 * slim, rz: 0.042, cz: -0.012, sq: 3 },
        { y: 0.12, rx: 0.052 * slim, rz: 0.03, cz: -0.022, sq: 3 },
        { y: 0.175, rx: 0.04 * slim, rz: 0.024, cz: -0.026, sq: 2.4 },
        { y: 0.195, rx: 0.018 * slim, rz: 0.014, cz: -0.03 },
      ];
      tube(mb, { rings: q === 0 ? rings : rings.filter((_, i) => [0, 2, 4, 6].includes(i)), seg: SH, part: part(pk), bind: fb, axis: 'z', weights: shoeW, capStart: true, capEnd: true });
      if (q < 2) tube(mb, { rings: [{ y: -0.03, rx: 0.05 * slim, rz: 0.048 }, { y: 0.03, rx: 0.05 * slim, rz: 0.05 }, { y: 0.07, rx: 0.047 * slim, rz: 0.047 }], seg: SH, part: part(pk), bind: fb, weights: (y) => [ft, sh, 1 - sstep(0.0, 0.06, y)] });
    };
    shoe('foot' + S_, 1); shoe('bare' + S_, 0.86);
  }

  // --- etek / tunik eteği (sert, kendi kemiği): genişleyen etek
  {
    const sk = [{ y: 0.0, rx: 0.205, rz: 0.158 }, { y: -0.12, rx: 0.25, rz: 0.2 }, { y: -0.32, rx: 0.32, rz: 0.27 }, { y: -0.52, rx: 0.37, rz: 0.32 }, { y: -0.6, rx: 0.39, rz: 0.34 }];
    tube(mb, { rings: q === 0 ? sk : [sk[0], sk[2], sk[4]], seg: S + 2, part: part('skirt'), bind: bind('skirt'), weights: W1(bone('skirt')) });
    tube(mb, { rings: (q === 0 ? sk : [sk[0], sk[2], sk[4]]).map(r => ({ ...r, rx: r.rx - 0.008, rz: r.rz - 0.008 })), seg: S + 2, part: part('skirt'), bind: bind('skirt'), weights: W1(bone('skirt')), flip: true }); // iç yüz
  }

  // --- baş (baş uzayında; eski başla aynı zarf: merkez y 0.15)
  const headH = (orc) => {
    const rings = [], nr = [11, 8, 6][q];
    for (let i = 0; i <= nr; i++) {
      const t = i / nr, ph = Math.PI * t, s = Math.sin(ph), y = 0.15 - Math.cos(ph) * (orc ? 0.158 : 0.164);
      const low = sstep(0.12, 0.0, y), mid = Math.exp(-(((y - 0.13) / 0.05) ** 2)), brow = Math.exp(-(((y - 0.205) / 0.025) ** 2));
      let rx = (orc ? 0.152 : 0.142) * s, rz = (orc ? 0.152 : 0.15) * s;
      rx *= orc ? 1 - 0.05 * low + 0.04 * mid : 1 - 0.2 * low + 0.03 * mid;  // insan: çene daralır; ork: geniş çene
      rings.push({ y, rx: Math.max(1e-4, rx), rz: Math.max(1e-4, rz), cz: orc ? 0.012 * low : -0.006 + 0.01 * low, fr: orc ? 0.12 * low + 0.06 * brow : 0.06 * low + 0.03 * brow, bk: orc ? -0.05 : 0.04 * mid, sq: orc ? 2.25 : 2.1 });
    }
    return rings;
  };
  const hbind = bind('head'), hbone = bone('head'), HW = W1(hbone);
  tube(mb, { rings: headH(false), seg: [16, 10, 7][q], part: part('head'), bind: hbind, weights: HW });
  tube(mb, { rings: headH(true), seg: [16, 10, 7][q], part: part('headOrc'), bind: hbind, weights: HW });
  if (q < 2) {
    // insan: burun ve kulaklar
    tube(mb, { rings: [{ y: 0.17, rx: 0.012, rz: 0.004, cz: 0.142 }, { y: 0.14, rx: 0.02, rz: 0.018, cz: 0.15 }, { y: 0.115, rx: 0.022, rz: 0.022, cz: 0.152 }, { y: 0.105, rx: 0.012, rz: 0.012, cz: 0.15 }], seg: 6, part: part('head'), bind: hbind, weights: HW, capEnd: true });
    for (const sx of [-1, 1]) tube(mb, { rings: blob(0.15, 0.036, 0.012, 0.022, 4).map(r => ({ ...r, cx: sx * 0.138, cz: -0.006 })), seg: 6, part: part('head'), bind: hbind, weights: HW });
    // ork: geniş basık burun ve sivri kulaklar
    tube(mb, { rings: [{ y: 0.175, rx: 0.016, rz: 0.004, cz: 0.15 }, { y: 0.14, rx: 0.03, rz: 0.02, cz: 0.165 }, { y: 0.115, rx: 0.034, rz: 0.022, cz: 0.165 }, { y: 0.105, rx: 0.016, rz: 0.012, cz: 0.16 }], seg: 6, part: part('headOrc'), bind: hbind, weights: HW, capEnd: true });
    for (const sx of [-1, 1]) tube(mb, { rings: [{ y: 0.12, rx: 0.006, rz: 0.03 }, { y: 0.15, rx: 0.012, rz: 0.03 }, { y: 0.2, rx: 0.008, rz: 0.018 }, { y: 0.245, rx: 0.002, rz: 0.004 }].map((r, i) => ({ ...r, cx: sx * (0.15 + i * 0.012), cz: -0.01 - i * 0.008 })), seg: 6, part: part('headOrc'), bind: hbind, weights: HW, capStart: true });
  }

  // --- kundaklı bebek (annenin kucağında ya da sırtında; kendi kemiği)
  {
    const bb = bind('baby'), bw = W1(bone('baby'));
    tube(mb, { rings: blob(-0.04, 0.17, 0.085, 0.075, [6, 4, 3][q]), seg: [10, 7, 5][q], part: part('baby'), bind: bb, weights: bw });
    tube(mb, { rings: blob(0.175, 0.062, 0.06, 0.058, [6, 4, 3][q]), seg: [10, 7, 5][q], part: part('babyHead'), bind: bb, weights: bw });
    if (q < 2) tube(mb, { rings: blob(0.18, 0.075, 0.072, 0.07, 4).map(r => ({ ...r, cz: -0.012 })).filter(r => r.y > 0.16), seg: [10, 7][q], part: part('baby'), bind: bb, weights: bw, capStart: true }); // başlık örtüsü
  }

  // --- eski sert parçalar: saç, sakal, şapka, başlık, dişler, gözler, kalkan, aletler, sandık, ceset
  for (const k of ['eyes', 'hairCap', 'hairLong', 'beard', 'hat', 'hood', 'tusk', 'tuskBig', 'tuskBroken', 'shield', 'handle', 'toolHead', 'crate', 'body']) if (old[k]) rigid(mb, old[k], part(k), bone(k), bind(k));
}
