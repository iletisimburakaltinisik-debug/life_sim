// =====================================================================
// ORTAK GÖZLEM ve EYLEM UZAYI — PPO ve bandit bu vektörü kullanır
// Eylemler, mevcut karar sisteminin üst düzey anahtarlarıdır; o an
// uygulanabilir olanlar "maske" olarak verilir (kurallar ihlal edilmez).
// =====================================================================
export const ACTIONS = ['sleep', 'rest', 'eat', 'buyFood', 'forage', 'work', 'manageSite', 'ownerWork', 'buildHouse', 'findJob', 'gather', 'sell', 'found', 'invest',
  'rent', 'foundHouse', 'firewood', 'inject', 'rental', 'socialize', 'learn', 'idle', 'steal', 'rob', 'assault', 'charity', 'feed', 'volunteer', 'donate', 'sickRest'];
export const A_INDEX = Object.fromEntries(ACTIONS.map((a, i) => [a, i]));
export const OBS_NAMES = ['tokluk', 'enerji', 'barınma', 'sosyal', 'hastalık', 'can', 'para(log)', 'yiyecek', 'evi var', 'işi var', 'işletmesi var', 'ev inşaatı',
  'gece', 'mesai', 'saat sin', 'saat cos', 'ilkbahar', 'yaz', 'sonbahar', 'kış', 'yaş', 'ahlak', 'itibar', 'çocuk', 'evli', 'açık iş', 'satılık mal', 'yağış', 'baskın', 'halkın tokluğu', 'sabit'];
export const OBS_DIM = OBS_NAMES.length;

export function observe(s, e, ctx = {}) {
  const t = e.minuteOfDay, sea = e.season, ang = t / 1440 * Math.PI * 2;
  let sellable = 0; for (const g in s.inv) if (g !== 'bread' && g !== 'berries') sellable += s.inv[g];
  const kids = e.family ? e.family.minorsOf(s).length : 0;
  const raid = e.diplo && e.diplo.raid && (e.diplo.raid.tgt === s.faction || e.diplo.raid.att === s.faction) ? 1 : 0;
  const fh = e._factionHunger ? e._factionHunger[s.faction] ?? 50 : 50;
  return [
    s.hunger / 100, s.energy / 100, s.shelter / 100, s.social / 100, s.sick / 100, s.hp / 100,
    Math.min(1, Math.log1p(Math.max(0, s.money)) / Math.log1p(400)), Math.min(1, s.foodCount() / 6),
    s.homeId != null ? 1 : 0, s.employerId != null ? 1 : 0, s.owned.length ? 1 : 0, s.houseProject != null ? 1 : 0,
    (t >= 22 * 60 || t < 5.5 * 60) ? 1 : 0, (t >= 7 * 60 && t < 18 * 60) ? 1 : 0, Math.sin(ang), Math.cos(ang),
    sea === 0 ? 1 : 0, sea === 1 ? 1 : 0, sea === 2 ? 1 : 0, sea === 3 ? 1 : 0,
    Math.min(1, s.age / 80), s.morality / 100, s.reputation / 100, Math.min(1, kids / 4), s.spouseId != null ? 1 : 0,
    ctx.vac && ctx.vac.length ? 1 : 0, Math.min(1, sellable / 8), e.weather && e.weather.wet ? 1 : 0, raid, fh / 100, 1,
  ];
}

// İyilik hâli: ödül = iki karar arasındaki değişim (+ hayatta kalma bonusu)
export function wellbeing(s) {
  const money = Math.min(1, Math.log1p(Math.max(0, s.money)) / Math.log1p(300));
  return 0.34 * s.hunger / 100 + 0.16 * s.energy / 100 + 0.14 * s.shelter / 100 + 0.08 * s.social / 100 + 0.14 * money + 0.08 * s.hp / 100
    - 0.25 * s.sick / 100 + (s.employerId != null || s.owned.length ? 0.06 : 0) + (s.homeId != null ? 0.05 : 0) - (s.jailed ? 0.2 : 0);
}

// Servet: nakit + envanter + sahip olunan işletmelerin kasası/stoğu + evler
export function wealthOf(s, e) {
  let w = Math.max(0, s.money);
  for (const g in s.inv) w += s.inv[g] * e.market.refPrice(g);
  for (const id of s.owned) { const b = e.buildingById.get(id); if (b && b.state !== 'abandoned') w += (b.money + b.stockValue()) * 0.6; }
  for (const b of e.buildings) if (b.kind === 'house' && b.ownerId === s.id && b.state === 'operational') w += 35;
  return w;
}

export function maskFrom(C) {
  const mask = new Array(ACTIONS.length).fill(0);
  for (const c of C) { const i = A_INDEX[c.key]; if (i != null) mask[i] = 1; }
  return mask;
}
