// =====================================================================
// BİNA GÖRÜNÜMLERİ (prosedürel mimari + animasyonlu inşaat)
// =====================================================================
import * as THREE from 'three';
import { CELL, DAY, RNG, clamp } from '../core/constants.js';
import { MAT, GEO, C_SRGB, _m4, _q, _e, _v, _s, mergeParts, trs, swayMaterial, kindMat } from './materials.js';

export function buildingParts(b) {
  const P = []; const B = GEO.box, PR = GEO.prism, CY = GEO.cyl, M = MAT, PI = Math.PI;
  const add = (geo, mat, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0, o = {}) => { P.push({ geo, mat, x, y, z, sx, sy, sz, rx, ry, rz, ...o }); };
  const roofM = [M.thatch, M.thatch2, M.roofRed, M.thatch, M.slate][b.id % 5], wallM = [M.plaster, M.plaster2, M.whitewash][b.id % 3];
  const half = b.size * CELL / 2;
  switch (b.kind) {
    case 'house': { // yarı ahşap (fachwerk) ortaçağ evi: taş temel, kirişli sıva, dik saman çatı
      const two = b.id % 3 !== 0, tall = two ? 1.55 : 2.0, w = 4.3, d = 3.5;
      add(B, M.stone, 0, 0.3, 0, w + 0.5, 0.6, d + 0.5);
      add(B, wallM, 0, 0.6 + tall / 2, 0, w, tall, d);
      let top = 0.6 + tall;
      const frame = (y0, h, ww, dd) => { // köşe dikmeleri, ara dikmeler, çaprazlar ve kuşaklar
        for (const x of [-ww / 2, ww / 2]) for (const z of [-dd / 2, dd / 2]) add(B, M.darkWood, x, y0 + h / 2, z, 0.2, h + 0.05, 0.2);
        for (const z of [-dd / 2 - 0.02, dd / 2 + 0.02]) {
          add(B, M.darkWood, 0, y0 + 0.06, z, ww + 0.1, 0.14, 0.12); add(B, M.darkWood, 0, y0 + h - 0.06, z, ww + 0.1, 0.16, 0.12);
          for (const x of [-ww / 4.5, ww / 4.5]) add(B, M.darkWood, x, y0 + h / 2, z, 0.14, h, 0.1);
          for (const sx of [-1, 1]) add(B, M.darkWood, sx * ww * 0.36, y0 + h / 2, z, 0.12, h * 1.05, 0.09, 0, 0, sx * 0.62);
        }
        for (const x of [-ww / 2 - 0.02, ww / 2 + 0.02]) { add(B, M.darkWood, x, y0 + h - 0.06, 0, 0.12, 0.16, dd + 0.1); add(B, M.darkWood, x, y0 + h / 2, 0, 0.09, h * 1.05, 0.12, 0.6, 0, 0); }
      };
      frame(0.6, tall, w, d);
      if (two) { // çıkmalı üst kat
        add(B, M.darkWood, 0, top + 0.08, 0, w + 0.7, 0.16, d + 0.7);
        add(B, wallM, 0, top + 0.16 + 0.65, 0, w + 0.5, 1.3, d + 0.5); frame(top + 0.16, 1.3, w + 0.5, d + 0.5);
        add(B, M.window, -1.1, top + 0.85, d / 2 + 0.27, 0.42, 0.42, 0.06); add(B, M.window, 1.1, top + 0.85, d / 2 + 0.27, 0.42, 0.42, 0.06);
        top += 1.46;
      }
      const rw = (two ? w + 0.5 : w) + 0.9, rd = (two ? d + 0.5 : d) + 0.9, rh = 2.5 + (b.id % 2) * 0.4;
      add(PR, roofM, 0, top + rh / 2 - 0.05, 0, rw, rh, rd);
      add(B, M.darkWood, 0, top + rh - 0.02, 0, rw + 0.1, 0.18, 0.18);
      // kapı, kapı kasası, saçak ve küçük pencereler + kepenkler
      add(B, M.darkWood, -0.3, 1.45, d / 2 + 0.06, 0.85, 1.6, 0.08); add(B, M.wood, -0.3, 2.3, d / 2 + 0.08, 1.1, 0.12, 0.12);
      add(B, M.metal, -0.05, 1.4, d / 2 + 0.12, 0.06, 0.06, 0.06);
      for (const x of [1.25]) {
        add(B, M.window, x, 1.75, d / 2 + 0.04, 0.48, 0.48, 0.06); add(B, M.darkWood, x, 1.75, d / 2 + 0.08, 0.05, 0.5, 0.03); add(B, M.darkWood, x, 1.75, d / 2 + 0.08, 0.5, 0.05, 0.03);
        add(B, M.plank, x - 0.42, 1.75, d / 2 + 0.16, 0.24, 0.52, 0.04, 0, 0.7, 0); add(B, M.plank, x + 0.42, 1.75, d / 2 + 0.16, 0.24, 0.52, 0.04, 0, -0.7, 0);
      }
      add(B, M.window, w / 2 + 0.03, 1.75, 0, 0.06, 0.42, 0.42); add(B, M.window, -w / 2 - 0.03, 1.75, 0, 0.06, 0.42, 0.42);
      add(B, M.stone, 1.5, top + rh * 0.55, -0.7, 0.55, rh * 1.25 + (top - 2.2), 0.55, 0, 0, 0, { emit: 'chimney', ey: top + rh + 0.4 });
      add(B, M.darkStone, 1.5, top + rh + 0.12, -0.7, 0.7, 0.12, 0.7);
      // odun yığını, fıçı
      for (let k = 0; k < 5; k++) add(CY, M.wood, -w / 2 - 0.35, 0.18 + Math.floor(k / 3) * 0.3, -0.9 + (k % 3) * 0.32 + (k >= 3 ? 0.16 : 0), 0.28, 1.2, 0.28, PI / 2, 0, 0, { t0: 0.93 });
      add(CY, M.plank, 1.6, 0.4, d / 2 + 0.55, 0.55, 0.8, 0.55, 0, 0, 0, { t0: 0.94 }); add(CY, M.metal, 1.6, 0.6, d / 2 + 0.55, 0.58, 0.05, 0.58, 0, 0, 0, { t0: 0.95 });
      break;
    }
    case 'farm': {
      add(B, M.field, 0, 0.06, -3, 11.4, 0.12, 5.6, 0, 0, 0, { t0: 0 }); add(B, M.field, 2.5, 0.06, 3, 6.6, 0.12, 5.6, 0, 0, 0, { t0: 0.02 });
      for (let z = -5.4; z <= -0.6; z += 0.8) add(B, M.furrow, 0, 0.14, z, 11, 0.05, 0.16, 0, 0, 0, { t0: 0.05 });
      for (let z = 0.6; z <= 5.4; z += 0.8) add(B, M.furrow, 2.5, 0.14, z, 6.2, 0.05, 0.16, 0, 0, 0, { t0: 0.08 });
      add(B, M.stone, -3.6, 0.2, 3, 4.4, 0.4, 4.8); add(B, M.wood, -3.6, 1.6, 3, 4.0, 2.4, 4.4);
      for (const x of [-5.55, -1.65]) for (const z of [0.85, 5.15]) add(B, M.darkWood, x, 1.6, z, 0.22, 2.5, 0.22);
      add(PR, M.roofRed, -3.6, 3.7, 3, 4.9, 1.8, 4.7, 0, PI / 2, 0);
      add(B, M.darkWood, -3.6, 1.3, 5.24, 1.6, 2.0, 0.1); add(B, M.window, -4.9, 2.0, 5.24, 0.5, 0.5, 0.08);
      add(GEO.cone, M.hay, -0.9, 0.8, 5.0, 1.4, 1.6, 1.4);
      for (let k = -5.6; k <= 5.6; k += 1.6) { add(B, M.wood, k, 0.45, -5.85, 0.14, 0.9, 0.14); add(B, M.wood, 5.85, 0.45, k, 0.14, 0.9, 0.14); if (k < 0) add(B, M.wood, -5.85, 0.45, k, 0.14, 0.9, 0.14); }
      add(B, M.wood, 0, 0.7, -5.85, 11.6, 0.08, 0.06); add(B, M.wood, 5.85, 0.7, 0, 0.06, 0.08, 11.6);
      break;
    }
    case 'lumberMill': {
      add(B, M.darkWood, 0, 0.15, 0, 6.2, 0.3, 5.2);
      for (const x of [-2.8, 0, 2.8]) for (const z of [-2.3, 2.3]) add(B, M.wood, x, 1.6, z, 0.28, 2.9, 0.28);
      add(PR, M.thatch, 0, 3.6, 0, 6.8, 1.3, 5.8);
      add(B, M.plank, 0, 0.75, 0.3, 2.8, 0.6, 0.9);
      add(GEO.disc, M.metal, 0, 1.2, 0.3, 1.1, 1, 1.1, PI / 2, 0, 0, { tag: 'saw' });
      const logs = [[-3.4, 0.3], [-2.85, 0.3], [-2.3, 0.3], [-3.12, 0.8], [-2.58, 0.8], [-2.85, 1.3]];
      logs.forEach(([z, y], k) => add(CY, M.wood, 0, y, z, 0.55, 3, 0.55, 0, 0, PI / 2, { stock: { g: 'wood', n: k * 9 + 1 } }));
      for (let k = 0; k < 6; k++) add(B, M.plank, 2.6, 0.12 + k * 0.2, 2.0, 1.6, 0.18, 0.7, 0, 0.05 * (k % 2), 0, { stock: { g: 'lumber', n: k * 8 + 1 } });
      break;
    }
    case 'mine': {
      add(GEO.rock, M.darkStone, 0, 0.9, -1.4, 4.4, 3.6, 3.9);
      add(B, M.black, 0, 1.0, 0.95, 1.6, 2.0, 0.5);
      add(B, M.darkWood, -0.95, 1.1, 1.25, 0.28, 2.2, 0.28); add(B, M.darkWood, 0.95, 1.1, 1.25, 0.28, 2.2, 0.28); add(B, M.darkWood, 0, 2.25, 1.25, 2.3, 0.28, 0.32);
      for (let k = 0; k < 5; k++) add(B, M.darkWood, 0, 0.04, 1.6 + k * 0.6, 1.1, 0.06, 0.18);
      add(B, M.metal, -0.35, 0.1, 2.8, 0.07, 0.07, 3.0); add(B, M.metal, 0.35, 0.1, 2.8, 0.07, 0.07, 3.0);
      add(B, M.darkWood, 0, 0.55, 3.1, 0.9, 0.5, 0.7); add(CY, M.metal, -0.48, 0.25, 3.1, 0.3, 0.06, 0.3, 0, 0, PI / 2); add(CY, M.metal, 0.48, 0.25, 3.1, 0.3, 0.06, 0.3, 0, 0, PI / 2);
      add(GEO.rock, M.ore, 2.3, 0.3, 2.4, 1.1, 0.8, 1.1, 0, 0, 0, { stock: { g: 'ironOre', n: 1 } }); add(GEO.rock, M.ore, 2.6, 0.5, 1.4, 1.5, 1.2, 1.5, 0, 1, 0, { stock: { g: 'ironOre', n: 25 } });
      add(GEO.rock, M.stone, -2.4, 0.3, 2.4, 1.1, 0.8, 1.1, 0, 0, 0, { stock: { g: 'stone', n: 1 } });
      add(B, M.darkWood, -2.5, 1.4, 0.8, 0.12, 2.8, 0.12); add(B, M.window, -2.5, 2.8, 0.8, 0.25, 0.3, 0.25);
      break;
    }
    case 'blacksmith': {
      add(B, M.stone, 0, 0.2, 0, 6.4, 0.4, 5.4);
      add(B, M.darkStone, 0, 1.7, -1.0, 5.8, 2.6, 3.0);
      add(PR, M.slate, 0, 3.8, -1.0, 6.3, 1.6, 3.6);
      add(B, M.darkWood, -2.6, 1.55, 2.0, 0.25, 2.7, 0.25); add(B, M.darkWood, 2.6, 1.55, 2.0, 0.25, 2.7, 0.25);
      add(B, M.slate, 0, 2.95, 1.0, 6.0, 0.14, 2.6, -0.14, 0, 0);
      add(B, M.darkWood, -0.3, 1.3, 0.52, 1.0, 1.8, 0.1); add(B, M.window, 1.6, 1.8, 0.52, 0.7, 0.6, 0.08);
      add(B, M.stone, -2.2, 4.0, -1.8, 0.9, 3.4, 0.9, 0, 0, 0, { emit: 'forge', ey: 5.8 });
      add(B, M.stone, -1.6, 0.75, 1.0, 1.3, 0.7, 1.0); add(B, M.glow, -1.6, 1.12, 1.0, 0.9, 0.06, 0.6, 0, 0, 0, { tag: 'glow' });
      add(B, M.darkWood, 1.2, 0.6, 1.1, 0.4, 0.5, 0.4); add(B, M.metal, 1.2, 0.95, 1.1, 0.75, 0.25, 0.32, 0, 0, 0, { emit: 'spark', ey: 1.15 });
      for (let k = 0; k < 4; k++) add(B, M.metal, 2.4, 1.0 + k * 0.28, 0.58, 0.7, 0.06, 0.06, 0, 0, 0, { stock: { g: 'tools', n: k * 3 + 1 } });
      add(B, M.metal, -0.6, 0.45, 2.1, 0.5, 0.5, 0.5, 0, 0, 0, { stock: { g: 'ironIngot', n: 1 } });
      break;
    }
    case 'bakery': {
      add(B, M.stone, 0, 0.2, 0, 5.6, 0.4, 4.6);
      add(B, wallM, 0, 1.6, -0.2, 5.2, 2.4, 3.8);
      for (const x of [-2.55, 2.55]) for (const z of [-2.05, 1.65]) add(B, M.darkWood, x, 1.6, z, 0.22, 2.5, 0.22);
      add(PR, M.thatch, 0, 3.75, -0.2, 5.9, 1.9, 4.6);
      add(B, M.darkWood, -0.8, 1.3, 1.72, 0.9, 1.6, 0.1); add(B, M.window, 1.0, 1.9, 1.72, 0.8, 0.55, 0.08); add(B, M.window, -2.62, 1.9, -0.2, 0.08, 0.55, 0.8);
      add(GEO.dome, M.stone, 3.0, 0.45, 0.9, 1.9, 1.7, 1.9);
      add(CY, M.stone, 3.0, 1.6, 0.9, 0.35, 1.4, 0.35, 0, 0, 0, { emit: 'oven', ey: 2.4 });
      add(B, M.bread, -2.1, 2.25, 1.95, 0.8, 0.5, 0.06); add(B, M.darkWood, -2.1, 2.6, 1.85, 0.06, 0.4, 0.3);
      add(B, M.plank, 1.1, 0.55, 2.1, 1.5, 0.5, 0.6);
      add(B, M.bread, 1.1, 0.88, 2.1, 1.2, 0.18, 0.45, 0, 0, 0, { stock: { g: 'bread', n: 1 } });
      add(B, M.bread, 1.1, 1.05, 2.1, 0.9, 0.16, 0.35, 0, 0, 0, { stock: { g: 'bread', n: 30 } });
      add(GEO.sphere, M.white, -2.2, 0.55, 2.3, 0.55, 0.65, 0.55, 0, 0, 0, { stock: { g: 'flour', n: 1 } }); add(GEO.sphere, M.white, -1.6, 0.5, 2.4, 0.5, 0.6, 0.5, 0, 0, 0, { stock: { g: 'flour', n: 10 } });
      add(GEO.sphere, M.hay, 2.3, 0.5, -2.6, 0.6, 0.7, 0.6, 0, 0, 0, { stock: { g: 'wheat', n: 1 } });
      break;
    }
    case 'market': {
      add(B, M.stone, 0, 0.05, 0, 9.4, 0.1, 9.4, 0, 0, 0, { t0: 0 });
      const st = [[-3, -2.8], [3, -2.8], [-3, 2.4], [3, 2.4]], aw = [M.awnRed, M.awnBlue, M.awnYellow, M.awnGreen], goods = ['bread', 'berries', 'tools', 'bread'], gm = [M.bread, MAT.awnRed, M.metal, M.bread];
      st.forEach(([sx, sz], k) => {
        for (const dx of [-1.1, 1.1]) for (const dz of [-0.7, 0.7]) add(B, M.wood, sx + dx, 1.1, sz + dz, 0.12, 2.2, 0.12);
        add(B, M.plank, sx, 0.5, sz + 0.3, 2.2, 0.9, 0.6);
        add(B, aw[k], sx, 2.3, sz, 2.6, 0.08, 1.8, 0.18, 0, 0);
        add(B, gm[k], sx, 1.02, sz + 0.3, 1.6, 0.15, 0.4, 0, 0, 0, { stock: { g: goods[k], n: k === 3 ? 15 : 1 } });
      });
      add(CY, M.stone, 0, 0.45, 0, 1.4, 0.9, 1.4); add(CY, M.black, 0, 0.92, 0, 1.1, 0.05, 1.1);
      add(B, M.wood, -0.75, 1.4, 0, 0.12, 1.9, 0.12); add(B, M.wood, 0.75, 1.4, 0, 0.12, 1.9, 0.12); add(PR, M.roofRed, 0, 2.55, 0, 1.9, 0.7, 1.6);
      break;
    }
    case 'constructionWorkshop': {
      add(B, M.darkWood, 0, 0.12, 0, 6, 0.24, 5);
      for (const x of [-2.7, 2.7]) for (const z of [-2.2, 2.2]) add(B, M.wood, x, 1.5, z, 0.26, 2.8, 0.26);
      add(B, M.plank, 0, 3.0, 0, 6.4, 0.18, 5.4, 0.08, 0, 0);
      add(B, M.plank, -0.8, 0.85, 0.6, 2.4, 0.14, 0.9); for (const x of [-1.8, 0.2]) add(B, M.wood, x, 0.4, 0.6, 0.12, 0.8, 0.7);
      add(B, M.wood, 1.6, 0.62, 1.4, 1.4, 0.12, 0.2); add(B, M.wood, 1.0, 0.3, 1.4, 0.1, 0.6, 0.5); add(B, M.wood, 2.2, 0.3, 1.4, 0.1, 0.6, 0.5);
      for (let k = 0; k < 4; k++) add(B, M.plank, -1.6, 0.35 + k * 0.18, -1.4, 2.6, 0.16, 0.8, 0, 0.04 * k, 0);
      add(B, M.darkWood, 3.4, 3.3, -3.1, 0.3, 6.6, 0.3); add(B, M.darkWood, 2.0, 6.4, -3.1, 3.2, 0.22, 0.22); add(B, M.black, 0.7, 5.4, -3.1, 0.04, 2.0, 0.04); add(B, M.stone, 0.7, 4.3, -3.1, 0.4, 0.4, 0.4);
      break;
    }
    case 'undertaker': { // şapel + çitle çevrili mezarlık (mezarlar ayrı instanced çizilir)
      add(B, M.stone, -2.6, 0.2, -2.4, 3.6, 0.4, 3.2);
      add(B, M.darkStone, -2.6, 1.55, -2.4, 3.2, 2.3, 2.8);
      add(PR, M.slate, -2.6, 3.4, -2.4, 3.6, 1.5, 3.2, 0, PI / 2, 0);
      add(B, M.darkStone, -2.6, 3.6, -0.9, 0.9, 2.2, 0.9); add(GEO.cone, M.slate, -2.6, 5.15, -0.9, 1.2, 0.9, 1.2);
      add(B, M.darkWood, -2.6, 1.2, -0.95, 0.8, 1.5, 0.1); add(B, M.window, -1.0, 1.9, -2.4, 0.08, 0.6, 0.4); add(B, M.window, -4.2, 1.9, -2.4, 0.08, 0.6, 0.4);
      add(B, M.darkWood, -2.6, 6.0, -0.9, 0.08, 0.6, 0.08); add(B, M.darkWood, -2.6, 6.1, -0.9, 0.4, 0.08, 0.08);
      for (let k = -4.6; k <= 4.6; k += 1.15) { add(B, M.darkWood, k, 0.35, -4.7, 0.1, 0.7, 0.1, 0, 0, 0, { t0: 0.9 }); add(B, M.darkWood, 4.7, 0.35, k, 0.1, 0.7, 0.1, 0, 0, 0, { t0: 0.9 }); }
      add(B, M.darkWood, 0, 0.55, -4.7, 9.4, 0.06, 0.05, 0, 0, 0, { t0: 0.9 }); add(B, M.darkWood, 4.7, 0.55, 0, 0.05, 0.06, 9.4, 0, 0, 0, { t0: 0.9 });
      add(B, M.dirt, 2.2, 0.03, -1.6, 4.6, 0.06, 6.0, 0, 0, 0, { t0: 0 });
      for (let k = 0; k < 3; k++) add(B, M.darkWood, -3.4 + k * 0.05, 0.18 + k * 0.3, 2.6, 0.55, 0.28, 1.6, 0, 0.1 * k, 0);
      add(GEO.rock, M.dirt, 0.6, 0.15, 3.6, 0.9, 0.5, 0.9);
      break;
    }
    case 'warehouse': {
      const rm = b.id % 2 ? M.roofRed : M.slate;
      add(B, M.stone, 0, 0.25, 0, 8.6, 0.5, 6.6);
      add(B, M.wood, 0, 2.3, 0, 8.2, 3.6, 6.2);
      for (const x of [-4.05, 0, 4.05]) for (const z of [-3.05, 3.05]) add(B, M.darkWood, x, 2.3, z, 0.26, 3.7, 0.26);
      add(PR, rm, 0, 5.0, 0, 8.9, 1.9, 6.9);
      add(B, M.darkWood, 0, 1.95, 3.13, 2.6, 2.9, 0.12); add(B, M.window, -2.6, 3.0, 3.13, 0.7, 0.5, 0.08); add(B, M.window, 2.6, 3.0, 3.13, 0.7, 0.5, 0.08);
      const cr = [['wood', M.wood, -3.4], ['stone', M.stone, -2.4], ['wheat', M.hay, 2.4], ['lumber', M.plank, 3.4]];
      cr.forEach(([g, m, x]) => { add(B, m, x, 0.42, 4.0, 0.8, 0.8, 0.8, 0, 0, 0, { stock: { g, n: 1 } }); add(B, m, x, 1.22, 4.0, 0.7, 0.7, 0.7, 0, 0.3, 0, { stock: { g, n: 25 } }); });
      add(GEO.rock, M.ore, 0, 0.3, 4.4, 0.9, 0.6, 0.9, 0, 0, 0, { stock: { g: 'ironOre', n: 1 } });
      break;
    }
  }
  // kapı feneri (gece yanar, bloom ile parlar)
  { const lx = b.kind === 'house' ? -1.75 : -1.6, lz = half + (b.kind === 'house' ? -0.1 : 0.4);
    add(B, M.darkWood, lx, 1.1, lz, 0.1, 2.2, 0.1, 0, 0, 0, { t0: 0.97 });
    add(B, M.darkWood, lx, 2.2, lz + 0.18, 0.08, 0.08, 0.4, 0, 0, 0, { t0: 0.97 });
    add(B, M.lamp, lx, 2.0, lz + 0.36, 0.2, 0.26, 0.2, 0, 0, 0, { t0: 0.98, light: true }); }
  if (b.kind !== 'house') { // zanaat renginde tabela
    add(B, M.darkWood, 1.9, 1.4, half + 0.5, 0.14, 2.8, 0.14, 0, 0, 0, { t0: 0.95 });
    add(B, kindMat(b.kind), 1.9, 2.4, half + 0.5, 0.06, 0.7, 0.9, 0, 0, 0, { t0: 0.96 });
  }
  if (b.faction === 'orc') { // ork mimarisi: deri duvarlar, koyu çatılar, sivri kazıklar ve kafatası direkleri
    const map = new Map([[M.plaster, M.hideWall], [M.plaster2, M.hideWall], [M.roofRed, M.hideRoof], [M.thatch, M.hideRoof], [M.slate, M.hideRoof], [M.thatch2, M.hideRoof], [M.whitewash, M.hideWall], [M.stone, M.orcStone], [M.wood, M.orcWood], [M.plank, M.orcWood]]);
    for (const p of P) if (map.has(p.mat)) p.mat = map.get(p.mat);
    for (const [x, z] of [[-half + 0.3, half - 0.3], [half - 0.3, half - 0.3]]) {
      add(B, M.orcWood, x, 1.2, z, 0.14, 2.4, 0.14, 0, 0, 0, { t0: 0.95 }); add(GEO.sphere, M.bone, x, 2.55, z, 0.32, 0.36, 0.34, 0, 0, 0, { t0: 0.96 });
      add(GEO.cone, M.orcWood, x + 0.25, 0.5, z + 0.2, 0.12, 1.0, 0.12, 0.4, 0, -0.5, { t0: 0.95 });
    }
    add(B, M.orcBanner, half - 0.3, 1.9, half - 0.05, 0.04, 0.9, 0.5, 0, 0, 0, { t0: 0.97 });
  }
  const n = P.length; P.forEach((p, k) => { if (p.t0 == null) p.t0 = Math.min(0.92, (k / n) * 0.92); });
  return P;
}
export class BuildingView {
  constructor(r, b) {
    this.r = r; this.b = b; this.state = null; this.group = new THREE.Group(); this.group.userData.buildingId = b.id;
    this.ground = r.engine.world.heightAt(b.cx, b.cz);
    this.group.position.set(b.cx, this.ground, b.cz); this.group.rotation.y = b.rot * Math.PI / 2;
    this.parts = buildingParts(b); this.emitters = []; this.dyn = []; this.stockParts = [];
    for (const p of this.parts) {
      const m = new THREE.Mesh(p.geo, p.mat); m.position.set(p.x, p.y, p.z); m.rotation.set(p.rx, p.ry, p.rz); m.scale.set(p.sx, p.sy, p.sz);
      m.castShadow = true; m.receiveShadow = true; p.mesh = m; this.group.add(m);
      if (p.emit) { const w = b.toWorld(p.x, p.z); this.emitters.push({ kind: p.emit, x: w.x, y: this.ground + p.ey, z: w.z }); }
      if (p.light) { const w = b.toWorld(p.x, p.z); this.lamp = { x: w.x, y: this.ground + p.y, z: w.z }; }
      if (p.tag) this.dyn.push(p); if (p.stock) this.stockParts.push(p);
    }
    r.scene.add(this.group);
    if (b.kind === 'farm') this.makeCrops();
    this.sync(true);
  }
  makeScaffold() {
    const s = this.b.size * CELL / 2 - 0.2, list = [];
    for (const x of [-s, 0, s]) for (const z of [-s, 0, s]) if (x || z) list.push([GEO.box, trs(x, 2.1, z, 0, 0, 0, 0.12, 4.2, 0.12)]);
    for (const y of [1.4, 2.9, 4.1]) { list.push([GEO.box, trs(0, y, s, 0, 0, 0, 2 * s, 0.1, 0.1)]); list.push([GEO.box, trs(0, y, -s, 0, 0, 0, 2 * s, 0.1, 0.1)]); list.push([GEO.box, trs(s, y, 0, 0, 0, 0, 0.1, 0.1, 2 * s)]); list.push([GEO.box, trs(-s, y, 0, 0, 0, 0, 0.1, 0.1, 2 * s)]); }
    list.push([GEO.box, trs(0, 2.9, s - 0.4, 0, 0, 0, 2 * s, 0.06, 0.7)]);
    this.scaffold = new THREE.Mesh(mergeParts(list), MAT.scaffold); this.scaffold.castShadow = true; this.group.add(this.scaffold);
    // material piles that fill as deliveries arrive
    this.piles = [];
    for (let k = 0; k < 5; k++) { const m = new THREE.Mesh(GEO.cyl, MAT.wood); m.position.set(-s - 1.0, 0.25 + Math.floor(k / 3) * 0.45, -1 + (k % 3) * 0.48 + (k >= 3 ? 0.24 : 0)); m.rotation.x = Math.PI / 2; m.scale.set(0.45, 2.4, 0.45); m.castShadow = true; this.group.add(m); this.piles.push({ m, g: this.b.required.lumber ? 'lumber' : 'wood', f: (k + 1) / 5 }); }
    for (let k = 0; k < 3; k++) { const m = new THREE.Mesh(GEO.rock, MAT.stone); m.position.set(s + 1.0, 0.25, -0.8 + k * 0.8); m.scale.setScalar(0.9); m.castShadow = true; this.group.add(m); this.piles.push({ m, g: 'stone', f: (k + 1) / 3 }); }
  }
  makeCrops() {
    const g = mergeParts([[new THREE.ConeGeometry(0.07, 0.9, 3), trs(0, 0.45, 0)], [new THREE.ConeGeometry(0.06, 0.8, 3), trs(0.12, 0.4, 0.05, 0, 0, 0.25)], [new THREE.ConeGeometry(0.06, 0.8, 3), trs(-0.1, 0.4, -0.06, 0, 0, -0.25)]]);
    const spots = [];
    for (let x = -5.2; x <= 5.2; x += 0.75) for (let z = -5.3; z <= -0.7; z += 0.8) spots.push([x, z]);
    for (let x = -0.4; x <= 5.4; x += 0.75) for (let z = 0.7; z <= 5.3; z += 0.8) spots.push([x, z]);
    this.cropSpots = spots;
    this.crops = new THREE.InstancedMesh(g, swayMaterial(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true }), 0.12), spots.length);
    this.crops.castShadow = false; this.crops.receiveShadow = true; this.group.add(this.crops); this.cropKey = '';
  }
  updateCrops(engine) {
    const b = this.b, sea = engine.season;
    const grow = b.state !== 'operational' ? 0 : sea === 3 ? 0.22 : 0.3 + 0.7 * ((engine.dayOfSeason - 1 + engine.minuteOfDay / DAY) / engine.seasonDays);
    const key = sea + ':' + grow.toFixed(2); if (key === this.cropKey) return; this.cropKey = key;
    const col = C_SRGB([0x6aa040, 0x9ab040, 0xd8b048, 0x7a8a4a][sea]);
    const r = new RNG(b.id * 31);
    this.cropSpots.forEach(([x, z], k) => {
      const s = grow * (0.75 + r.next() * 0.5);
      _m4.compose(_v.set(x + (r.next() - 0.5) * 0.3, 0.12, z + (r.next() - 0.5) * 0.3), _q.setFromEuler(_e.set(0, r.next() * 6, 0)), _s.set(s, s, s));
      this.crops.setMatrixAt(k, _m4); this.crops.setColorAt(k, col);
    });
    this.crops.instanceMatrix.needsUpdate = true; if (this.crops.instanceColor) this.crops.instanceColor.needsUpdate = true;
  }
  finalize() {
    // merge static parts per material to minimise draw calls
    if (this.scaffold) { this.group.remove(this.scaffold); this.scaffold.geometry.dispose(); this.scaffold = null; for (const p of this.piles) this.group.remove(p.m); this.piles = []; }
    const groups = new Map();
    for (const p of this.parts) {
      p.mesh.visible = true; p.mesh.position.set(p.x, p.y, p.z); p.mesh.scale.set(p.sx, p.sy, p.sz);
      if (p.tag || p.stock) continue;
      p.mesh.updateMatrix();
      if (!groups.has(p.mat)) groups.set(p.mat, []); groups.get(p.mat).push([p.geo, p.mesh.matrix.clone()]);
      this.group.remove(p.mesh); p.mesh = null;
    }
    this.merged = [];
    for (const [mat, list] of groups) { const m = new THREE.Mesh(mergeParts(list), mat); m.castShadow = true; m.receiveShadow = true; this.group.add(m); this.merged.push(m); }
    this.parts = this.parts.filter(p => p.mesh);
  }
  sync(force) {
    const b = this.b;
    if (b.state !== this.state || force) {
      const prev = this.state; this.state = b.state;
      if (b.state === 'construction' && !this.scaffold) this.makeScaffold();
      if (b.state !== 'construction' && !this.merged) this.finalize();
      if (b.state === 'abandoned') { this.group.traverse(o => { if (o.isMesh && o !== this.crops) o.material = MAT.ruin; }); this.group.scale.y = 0.82; this.group.rotation.z = 0.02; }
      if (prev === 'construction' && b.state === 'operational') this.r.flash(b);
    }
  }
  update(engine, t, dt) {
    const b = this.b; this.sync(false);
    if (b.state === 'construction') {
      const p = b.progress;
      for (const part of this.parts) {
        const f = clamp((p - part.t0) / 0.1, 0, 1);
        part.mesh.visible = f > 0.001;
        if (part.mesh.visible) {
          // yerine oturma: parça biraz yukarıdan düşer, hafifçe seker; oturunca tok ses + toz (fizik açıksa)
          if (part.appear == null) part.appear = t;
          let off = 0; const tau = t - part.appear;
          if (this.r.phys > 0 && tau < 0.8) {
            off = tau < 0.22 ? 0.35 * (1 - (tau / 0.22) ** 2) : 0.06 * Math.exp(-(tau - 0.22) * 9) * Math.abs(Math.sin((tau - 0.22) * 22));
            if (!part.landed && tau >= 0.22) { part.landed = true; if (part.sx * part.sy * part.sz > 0.05 && Math.random() < 0.5) { const w = b.toWorld(part.x, part.z); this.r.pendingFx.push({ type: 'land', mat: 'wood', big: 1, v: 3.5, x: w.x, y: this.ground + part.y, z: w.z }); } }
          }
          part.mesh.scale.set(part.sx, Math.max(0.001, part.sy * f), part.sz); part.mesh.position.y = part.y - part.sy / 2 + part.sy * f / 2 + off;
        }
      }
      for (const pl of this.piles) { const fr = b.required[pl.g] ? ((b.delivered[pl.g] || 0) / b.required[pl.g]) * (1 - p) + (p < 1 ? 0.0 : 0) : 0; pl.m.visible = fr >= pl.f * 0.999 - 0.0001 && fr > 0; }
    } else {
      for (const p of this.stockParts) p.mesh.visible = b.state === 'operational' && (b.inv[p.stock.g] || 0) >= p.stock.n;
      const active = b.state === 'operational' && engine.time - (b.activity || -999) < 6;
      for (const p of this.dyn) {
        if (p.tag === 'saw' && active) p.mesh.rotation.y += dt * 14;
        if (p.tag === 'glow') p.mesh.material = active ? MAT.glow : MAT.darkStone;
      }
      this.active = active;
    }
    if (this.crops) this.updateCrops(engine);
  }
  dispose() {
    this.r.scene.remove(this.group);
    this.group.traverse(o => { if (o.isMesh && (this.merged || []).includes(o)) o.geometry.dispose(); });
    if (this.crops) { this.crops.geometry.dispose(); }
  }
}
