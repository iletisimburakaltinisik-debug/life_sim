// =====================================================================
// BAŞLANGIÇ KOŞULLARI — varsayılanlar ve hazır senaryolar
// =====================================================================
export function defaultConfig() {
  return {
    seed: Math.floor(Math.random() * 1e6),
    names: 'mixed', // 'medieval' | 'turkish' | 'mixed'
    pop: { initial: 100, max: 300, wealthyPct: 16, wealthMin: 170, wealthMax: 440, meanWealth: 30, inequality: 0.65, skill: 1, immigration: false, startBerries: 2 },
    world: { hills: 1, forest: 1, rocks: 320, iron: 6, berries: 380, river: 1 },
    time: { startSeason: 0, seasonDays: 6, startHour: 6 },
    policy: { treasury: 1200, taxRate: 0.04, levyRate: 0.03, levyThreshold: 200, poorRelief: true, reliefThreshold: 20, settlementGrant: 15 },
    econ: { productivity: 1 },
    needs: { hunger: 1, energy: 1 },
    personality: { Entrepreneurial: 1, Ambitious: 1, Lazy: 1, Frugal: 1, 'Risk-averse': 1, Social: 1 },
    moral: { enabled: true, mean: 0, spread: 35, drift: 1, contagion: 1, crimeRate: 1, kindness: 1, justice: 1, jailHours: 6,
      traitWeights: { generous: 1, honest: 1, compassionate: 1, pragmatic: 1, greedy: 1, deceitful: 1, cruel: 1 } },
    weather: { enabled: true, rain: 1 },
    orcs: { enabled: true, initial: 50, meanWealth: 24, treasury: 600, relation: -12, aggression: 1, humanAggression: 0.5 },
    chaos: { entropy: true, individuality: 1, events: 1 },
    ai: { mix: { rules: 30, utility: 15, goap: 15, ppo: 15, ppoWealth: 10, bandit: 15 }, inherit: 0.7, freeWill: true },
    life: { daysPerYear: 1, fertility: 1, elderAge: 60, maxAge: 85 },
    health: { disease: 0.7, burialFee: 8, starveHours: 48 },
    audio: { enabled: true, master: 0.7, ambient: 0.6, sfx: 0.7, music: 0.35, musicOn: true, spatial: true, reverb: true, voices: true },
    alerts: { enabled: true, crime: true, good: true, econ: true, life: true, war: true, death: true, thresholds: true, sound: true },
    gfx: { backend: 'webgl', quality: 'high', bloom: true, weatherFx: true, clouds: true, physics: 'high', ragdoll: true, cloth: true, footIK: true, charModel: 'skinned' },
  };
}

const deep = (base, patch) => {
  for (const k in patch) {
    if (patch[k] && typeof patch[k] === 'object' && !Array.isArray(patch[k])) { base[k] = base[k] || {}; deep(base[k], patch[k]); }
    else base[k] = patch[k];
  }
  return base;
};
export const mergeConfig = deep;

export const PRESETS = {
  balanced: { name: '⚖️ Dengeli Vadi', desc: 'Orijinal başlangıç: 100 yerleşimci, ılımlı eşitsizlik, karışık ahlak.', patch: {} },
  utopia: { name: '🕊️ Ütopya', desc: 'Erdemli, cömert ve eşit bir topluluk. Bol kaynak, güçlü adalet.', patch: {
    pop: { inequality: 0.3, wealthyPct: 25, meanWealth: 55 },
    world: { forest: 1.2, berries: 460 },
    policy: { treasury: 2500, levyRate: 0.05, reliefThreshold: 30 },
    moral: { mean: 45, spread: 22, crimeRate: 0.4, kindness: 1.6, justice: 1.5, contagion: 1.3,
      traitWeights: { generous: 2, honest: 2, compassionate: 2, pragmatic: 1, greedy: 0.3, deceitful: 0.2, cruel: 0.1 } } } },
  dystopia: { name: '🌑 Distopya', desc: 'Açgözlü elitler, derin yoksulluk, zayıf adalet. Suç ve sömürü yaygın.', patch: {
    pop: { inequality: 1.1, wealthyPct: 8, wealthMin: 400, wealthMax: 900, meanWealth: 14 },
    policy: { treasury: 400, taxRate: 0.02, levyRate: 0, poorRelief: false },
    moral: { mean: -35, spread: 30, crimeRate: 1.7, kindness: 0.6, justice: 0.45, contagion: 1.4,
      traitWeights: { generous: 0.3, honest: 0.4, compassionate: 0.3, pragmatic: 1, greedy: 2, deceitful: 2, cruel: 1.5 } } } },
  famine: { name: '🥀 Kıtlık', desc: 'Kıt kaynaklar, sert kış, az para. Hayatta kalma mücadelesi.', patch: {
    pop: { initial: 80, meanWealth: 18, wealthyPct: 12, startBerries: 1 },
    world: { forest: 0.65, rocks: 200, iron: 2, berries: 230, hills: 1.3 },
    time: { startSeason: 1, seasonDays: 6 },
    policy: { treasury: 700 },
    needs: { hunger: 1.1 } } },
  golden: { name: '👑 Altın Çağ', desc: 'Büyük, zengin ve yetenekli bir nüfus; hızlı büyüme.', patch: {
    pop: { initial: 180, max: 400, meanWealth: 70, wealthyPct: 22, skill: 1.8 },
    world: { forest: 1.3, rocks: 400, iron: 6, berries: 480 },
    policy: { treasury: 4000 },
    econ: { productivity: 1.3 },
    personality: { Entrepreneurial: 2, Ambitious: 1.6, Lazy: 0.4 } } },
  crime: { name: '🗡️ Haydut Kasabası', desc: 'Hilekâr ve zalimlerle dolu küçük bir kasaba; bir avuç dürüst insan direniyor.', patch: {
    pop: { initial: 70 },
    moral: { mean: -10, spread: 55, crimeRate: 2, justice: 0.8, jailHours: 10,
      traitWeights: { generous: 0.6, honest: 1.5, compassionate: 0.5, pragmatic: 0.6, greedy: 1.4, deceitful: 2.2, cruel: 2 } } } },
};
