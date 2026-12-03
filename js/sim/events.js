// =====================================================================
// RASTGELE DÜNYA OLAYLARI ve ENTROPİ — yaşamı öngörülemez kılar
// - entropy(): işletim sisteminin kriptografik rastgeleliği (yoksa saat gürültüsü)
// - Her sim-saatinde simülasyonun rastgele üreteci gerçek entropiyle karıştırılır;
//   aynı tohum aynı adayı üretir ama hayat her oturumda başka türlü akar.
// - Günlük olaylar: şenlik, bereket, kuraklık, kurtlar, define, yangın, ozan, fare salgını
// =====================================================================
import { InventorySystem, clamp, r2, fmtMoney, ek, bek } from '../core/constants.js';

export function entropy32() {
  const c = globalThis.crypto;
  if (c && c.getRandomValues) { const a = new Uint32Array(1); c.getRandomValues(a); return a[0]; }
  const t = (typeof performance !== 'undefined' ? performance.now() : 0) * 1e6 + Date.now();
  return (Math.floor(t) ^ Math.floor(Math.random() * 4294967296)) >>> 0;
}

export class WorldEvents {
  constructor(engine) { this.e = engine; this.farmMul = 1; this.berryMul = 1; this.until = 0; this.history = []; }
  get cfg() { return this.e.cfg.chaos; }
  stir() { // gerçek entropiyi tüm rastgele üreteçlere karıştır
    if (!this.cfg.entropy) return;
    const e = this.e; e.rng.s = (e.rng.s ^ entropy32()) >>> 0; e.weather.rng.s = (e.weather.rng.s ^ entropy32()) >>> 0;
  }
  hourly() {
    this.stir();
    if (this.until && this.e.time >= this.until) { this.farmMul = 1; this.berryMul = 1; this.until = 0; }
  }
  daily() {
    const e = this.e, r = e.rng, F = this.cfg.events; if (F <= 0) return;
    const pool = { festival: 2.5, harvest: 2, drought: e.season === 1 || e.season === 2 ? 2 : 0.6, wolves: 2, treasure: 2, fire: 1.4, bard: 2, rats: 1, none: 9 / F };
    const k = r.weighted(pool); if (k === 'none') return;
    const fac = r.chance(0.65) ? 'human' : (e.cfg.orcs.enabled ? 'orc' : 'human');
    const ppl = e.sims.filter(s => s.faction === fac && !s.isChild);
    const log = (text, ref) => { e.log.log('life', text, { ...(ref || {}), alert: 'event' }); this.history.push({ t: e.time, k, text }); if (this.history.length > 60) this.history.shift(); };
    const who = fac === 'orc' ? 'ork obasında' : 'kasabada';
    switch (k) {
      case 'festival': for (const s of ppl) { s.social = Math.min(100, s.social + 30); if (r.chance(0.3)) s.moralEvent(1, 'Şenlikte herkes kardeş gibiydi.'); }
        log(`🎉 ${fac === 'orc' ? 'Ork obasında' : 'Kasabada'} kendiliğinden bir şenlik başladı: müzik, dans ve ortak sofralar.`); break;
      case 'harvest': this.farmMul = 1.45; this.berryMul = 1.6; this.until = e.time + 1440; log('🌾 Bereketli bir gün: tarlalar ve çalılar olağanüstü ürün veriyor.'); break;
      case 'drought': this.farmMul = 0.55; this.berryMul = 0.4; this.until = e.time + 2 * 1440; log('☀️ Kuraklık bastırdı: iki gün boyunca hasat ve böğürtlen azalacak.'); break;
      case 'wolves': {
        const far = e.sims.filter(s => !s.hidden && !s.isChild && Math.hypot(s.x - e.centerOf(s).x, s.z - e.centerOf(s).z) > 35);
        const n = Math.min(far.length, r.int(1, 3)); if (!n) return;
        for (let i = 0; i < n; i++) {
          const s = far.splice(r.int(0, far.length - 1), 1)[0]; s.hp -= r.range(30, 75); s.hurtT = e.time;
          if (s.hp <= 0) e.health.kill(s, 'kurtlar tarafından parçalandı'); else s.think('Kurtlar saldırdı, zor kurtuldum!');
        }
        log(`🐺 Ormanın kıyısında bir kurt sürüsü ${n} kişiye saldırdı.`); break;
      }
      case 'treasure': {
        const poor = ppl.filter(s => s.money < 40); const s = poor.length ? r.pick(poor) : r.pick(ppl); if (!s) return;
        const amt = r2(r.range(40, 140)); s.money = r2(s.money + amt); s.think(`Toprağın altında ${fmtMoney(amt)} değerinde eski sikkeler buldum!`);
        log(`💰 ${s.label} toprağı kazarken ${fmtMoney(amt)} değerinde eski bir define buldu.`, { sim: s.id }); break;
      }
      case 'fire': {
        const bs = e.buildings.filter(b => b.faction === fac && b.state === 'operational' && b.isBusiness); if (!bs.length) return;
        const b = r.pick(bs); for (const g in b.inv) b.inv[g] = Math.floor(b.inv[g] * 0.45); const loss = r2(b.money * 0.25); b.money = r2(b.money - loss);
        b.note('Yangın: stokun yarısı ve kasanın dörtte biri kül oldu'); e.morality.fx.push({ type: 'crime', x: b.cx, z: b.cz });
        log(`🔥 ${b.name} alev aldı! Stokun yarısı ve ${fmtMoney(loss)} kül oldu.`, { bld: b.id }); break;
      }
      case 'bard': for (const s of ppl) s.social = Math.min(100, s.social + 15);
        log(`🎻 Gezgin bir ozan ${who} türküler söyledi; herkesin keyfi yerine geldi.`); break;
      case 'rats': { const n = Math.min(ppl.length, r.int(2, 4)); for (let i = 0; i < n; i++) e.health.infect(r.pick(ppl), 15, 'fare salgını'); log(`🐀 Ambarlarda fareler türedi; ${n} kişi hastalandı.`); break; }
    }
  }
}
