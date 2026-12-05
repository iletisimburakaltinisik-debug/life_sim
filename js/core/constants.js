// =====================================================================
// SABİTLER, TANIMLAR VE YARDIMCI FONKSİYONLAR
// (simülasyon çekirdeği DOM ve Three.js'den bağımsızdır — Node'da da çalışır)
// =====================================================================
export const N = 192, CELL = 2, HALF = N * CELL / 2; // ada 192×192 hücre (384×384 birim)
export const DAY = 1440;
export const WORK_START = 7 * 60, WORK_END = 18 * 60;
export const MAX_SIMS = 400; // render tarafındaki instance kapasitesi (mutlak üst sınır)
export const SEASONS = ['İlkbahar', 'Yaz', 'Sonbahar', 'Kış'];
export const SEASON_FARM = [1.0, 1.15, 1.3, 0.8];
export const SEASON_BERRY = [1.0, 1.25, 0.6, 0.4];
export const WALK_SPEED = 1.25, RUN_SPEED = 2.1; // dünya birimi / sim-dakika

export const GOODS = {
  berries:   { name: 'Böğürtlen',     base: 2,  food: 16, color: 0xb0203c },
  bread:     { name: 'Ekmek',         base: 6,  food: 34, color: 0xd59a4a },
  wheat:     { name: 'Buğday',        base: 2,  color: 0xe6cc68 },
  flour:     { name: 'Un',            base: 4,  color: 0xf1ede0 },
  wood:      { name: 'Odun',          base: 2,  color: 0x7a4e26 },
  lumber:    { name: 'Kereste',       base: 5,  color: 0xc8995a },
  stone:     { name: 'Taş',           base: 2,  color: 0x9a9a98 },
  ironOre:   { name: 'Demir Cevheri', base: 3,  color: 0x8c4a36 },
  ironIngot: { name: 'Demir Külçe',   base: 9,  color: 0x5c6270 },
  tools:     { name: 'Alet',          base: 22, color: 0x2e3440 },
};
export const GOOD_KEYS = Object.keys(GOODS);
export const FOODS = ['bread', 'berries'];
export const gname = g => GOODS[g].name.toLocaleLowerCase('tr');
export const SKILLS = ['farming', 'woodcutting', 'mining', 'smithing', 'baking', 'construction', 'trade'];
export const SKILL_TR = { farming: 'Tarım', woodcutting: 'Odunculuk', mining: 'Madencilik', smithing: 'Demircilik', baking: 'Fırıncılık', construction: 'İnşaat', trade: 'Ticaret' };
export const PERSONALITIES = ['Entrepreneurial', 'Ambitious', 'Lazy', 'Frugal', 'Risk-averse', 'Social'];
export const PERS_TR = { Entrepreneurial: 'Girişimci', Ambitious: 'Hırslı', Lazy: 'Tembel', Frugal: 'Tutumlu', 'Risk-averse': 'Temkinli', Social: 'Sosyal' };
export const ROLE_TR = { farmer: 'çiftçi', lumberjack: 'oduncu', sawyer: 'bıçkıcı', miner: 'madenci', smith: 'demirci', baker: 'fırıncı', merchant: 'tüccar', builder: 'inşaatçı', porter: 'hamal', watchman: 'bekçi', undertaker: 'cenazeci' };
export const roleTr = r => ROLE_TR[r] || r;
export const cap1 = s => s ? s[0].toLocaleUpperCase('tr') + s.slice(1) : s;

// Üretim tarifleri
export const RECIPES = {
  grow:    { name: 'Buğday ek & hasat et', in: {}, out: { wheat: 2 }, dur: 80, skill: 'farming', minSkill: 0, labor: 1, tool: true, anim: 'farm', seasonal: true },
  saw:     { name: 'Kereste biç', in: { wood: 3 }, out: { lumber: 2 }, dur: 45, skill: 'woodcutting', minSkill: 0, labor: 1, anim: 'build' },
  mineOre: { name: 'Demir cevheri çıkar', in: {}, out: { ironOre: 2, stone: 1 }, dur: 60, skill: 'mining', minSkill: 0, labor: 1, tool: true, anim: 'mine', reserve: true },
  smelt:   { name: 'Demir erit', in: { ironOre: 2, wood: 1 }, out: { ironIngot: 1 }, dur: 45, skill: 'smithing', minSkill: 0, labor: 1, anim: 'hammer' },
  forge:   { name: 'Alet döv', in: { ironIngot: 1, wood: 1 }, out: { tools: 1 }, dur: 60, skill: 'smithing', minSkill: 0.5, labor: 1, anim: 'hammer' },
  mill:    { name: 'Un öğüt', in: { wheat: 2 }, out: { flour: 1 }, dur: 40, skill: 'baking', minSkill: 0, labor: 1, anim: 'build' },
  bake:    { name: 'Ekmek pişir', in: { flour: 2, wood: 1 }, out: { bread: 4 }, dur: 60, skill: 'baking', minSkill: 0, labor: 1, anim: 'hammer' },
  chop:    { name: 'Ağaç kes', in: {}, out: { wood: 2 }, dur: 30, skill: 'woodcutting', minSkill: 0, labor: 1, tool: true, anim: 'chop', node: 'tree' },
};
export const GATHER = {
  tree:  { good: 'wood',    per: 2, dur: 30, anim: 'chop',  skill: 'woodcutting' },
  rock:  { good: 'stone',   per: 2, dur: 40, anim: 'mine',  skill: 'mining' },
  iron:  { good: 'ironOre', per: 1, dur: 40, anim: 'mine',  skill: 'mining' },
  berry: { good: 'berries', per: 2, dur: 14, anim: 'farm',  skill: 'farming' },
};
export const GOOD_NODE = { wood: 'tree', stone: 'rock', ironOre: 'iron', berries: 'berry' };

// poss: binanın iyelik ekli adı ("Aldric'in Çiftliği")
export const BTYPES = {
  farm: { name: 'Çiftlik', poss: 'Çiftliği', size: 6, cost: { wood: 14, stone: 4 }, labor: 520, capital: 150,
    roles: [{ role: 'farmer', n: 5, wage: 2.4 }], recipes: ['grow'], sells: ['wheat'], buys: ['tools'],
    targets: { tools: 2 }, cap: { wheat: 240 }, skill: 'farming', color: '#c9a227', icon: '🌾' },
  lumberMill: { name: 'Kereste Atölyesi', poss: 'Kereste Atölyesi', size: 4, cost: { wood: 18, stone: 6 }, labor: 520, capital: 140,
    roles: [{ role: 'lumberjack', n: 3, wage: 2.4 }, { role: 'sawyer', n: 2, wage: 2.6 }], recipes: ['chop', 'saw'],
    sells: ['lumber', 'wood'], buys: ['wood', 'tools'], targets: { wood: 24, tools: 1 }, cap: { lumber: 60, wood: 70 },
    skill: 'woodcutting', color: '#8a5a2b', icon: '🪵' },
  mine: { name: 'Maden', poss: 'Madeni', size: 4, cost: { lumber: 12, stone: 6 }, labor: 620, capital: 190,
    roles: [{ role: 'miner', n: 4, wage: 2.8 }], recipes: ['mineOre'], sells: ['ironOre', 'stone'], buys: ['tools'],
    targets: { tools: 2 }, cap: { ironOre: 60, stone: 50 }, skill: 'mining', color: '#6b6b6b', icon: '⛏️' },
  blacksmith: { name: 'Demirci', poss: 'Demircisi', size: 4, cost: { lumber: 10, stone: 14 }, labor: 620, capital: 200,
    roles: [{ role: 'smith', n: 3, wage: 3.0 }], recipes: ['smelt', 'forge'], sells: ['tools', 'ironIngot'], buys: ['ironOre', 'wood'],
    targets: { ironOre: 16, wood: 8 }, cap: { tools: 18, ironIngot: 24 }, skill: 'smithing', color: '#b5482a', icon: '⚒️' },
  bakery: { name: 'Fırın', poss: 'Fırını', size: 4, cost: { wood: 14, stone: 10 }, labor: 560, capital: 160,
    roles: [{ role: 'baker', n: 4, wage: 2.5 }], recipes: ['mill', 'bake'], sells: ['bread'], buys: ['wheat', 'wood'],
    targets: { wheat: 40, wood: 10 }, cap: { bread: 110, flour: 30 }, skill: 'baking', color: '#e0a050', icon: '🍞' },
  market: { name: 'Pazar', poss: 'Pazarı', size: 5, cost: { wood: 14, stone: 6 }, labor: 460, capital: 150,
    roles: [{ role: 'merchant', n: 2, wage: 2.4 }], recipes: [], trade: true, sells: ['bread', 'berries', 'tools'], buys: ['berries', 'bread', 'tools'],
    targets: { bread: 30, berries: 20, tools: 3 }, cap: { bread: 45, berries: 35, tools: 6 }, skill: 'trade', color: '#3a7dc2', icon: '🏪' },
  constructionWorkshop: { name: 'İnşaat Atölyesi', poss: 'İnşaat Atölyesi', size: 4, cost: { wood: 16, stone: 4 }, labor: 460, capital: 140,
    roles: [{ role: 'builder', n: 4, wage: 2.6 }], recipes: [], contractor: true, sells: [], buys: [],
    targets: {}, cap: {}, skill: 'construction', color: '#7d8b3a', icon: '🔨' },
  undertaker: { name: 'Cenaze Evi', poss: 'Cenaze Evi', size: 5, cost: { wood: 12, stone: 8 }, labor: 420, capital: 110,
    roles: [{ role: 'undertaker', n: 4, wage: 2.3 }], recipes: [], funeral: true, sells: [], buys: [],
    targets: {}, cap: {}, skill: 'construction', color: '#55506a', icon: '⚰️' },
  warehouse: { name: 'Ambar', poss: 'Ambarı', size: 5, cost: { lumber: 16, stone: 10 }, labor: 640, capital: 220,
    roles: [{ role: 'porter', n: 2, wage: 2.3 }], recipes: [], trade: true, sells: ['wood', 'stone', 'wheat', 'lumber', 'ironOre'],
    buys: ['wood', 'stone', 'wheat', 'lumber', 'ironOre'], targets: { wood: 35, stone: 35, wheat: 90, lumber: 25, ironOre: 25 },
    cap: { wood: 60, stone: 60, wheat: 150, lumber: 40, ironOre: 40 }, skill: 'trade', color: '#6e4a8a', icon: '📦' },
};
export const HOUSE = { name: 'Ev', poss: 'Evi', size: 3, cost: { wood: 10, stone: 4 }, labor: 330, capacity: 4, landFee: 12, rent: 3, roles: [], sells: [], buys: [], targets: {}, cap: {}, color: '#a0522d', icon: '🏠' };
export const KIND_DEF = k => k === 'house' ? HOUSE : BTYPES[k];

// Bina içi istasyon yerleşimleri (+z kapıya bakar)
export const STATIONS = {
  house: [[0, 0]],
  farm: [[1, -4], [3, -2], [5, -4], [1, 0], [3, 3], [5, 1], [-3, -4], [-5, -2]],
  lumberMill: [[-1.5, 0.5], [1.5, 0.5], [0, -1.5]],
  mine: [[-1, 1.5], [1, 1.5], [0, 0.5], [0, 2.5]],
  blacksmith: [[-1.6, -0.6], [1.2, 0.8], [0, 1.6]],
  bakery: [[-1.4, 0], [1.4, -0.4], [0, 1.4], [1, 1.6]],
  market: [[-3, -2.8], [3, -2.8], [-3, 2.4], [3, 2.4]],
  constructionWorkshop: [[-1.5, 1], [1.5, 1], [0, -1]],
  warehouse: [[-2.5, 2], [2.5, 2], [0, 2.5]],
  undertaker: [[0.8, 2.6], [2.4, 2.6], [-1, 2.8]],
};

export const FIRST_NAMES = ['Aldric', 'Bertha', 'Cedric', 'Dunstan', 'Edith', 'Godric', 'Hilda', 'Isolde', 'Jocelyn', 'Kenric', 'Leofric', 'Matilda',
  'Nesta', 'Osric', 'Philippa', 'Quentin', 'Rowena', 'Sigrid', 'Tristan', 'Ulric', 'Wilfred', 'Ysolde', 'Agnes', 'Baldwin', 'Cuthbert',
  'Elinor', 'Florian', 'Gisela', 'Hugh', 'Ivo', 'Joan', 'Leoba', 'Mabel', 'Odo', 'Petronella', 'Ranulf', 'Sibyl', 'Thurstan', 'Walter',
  'Alys', 'Bran', 'Cecily', 'Drogo', 'Emma', 'Fulk', 'Gunnora', 'Hamo', 'Ida', 'Juliana', 'Lambert', 'Margery', 'Nicholas', 'Orderic',
  'Rosamund', 'Simon', 'Theobald', 'Ursula', 'Warin', 'Avice', 'Bennet', 'Clement', 'Denise', 'Eustace', 'Gervase', 'Helewise', 'Ingram',
  'Lettice', 'Maud', 'Norman', 'Oswin', 'Piers', 'Reynard', 'Swein', 'Tiffany', 'Wymond', 'Amice', 'Botolf', 'Constance', 'Elias', 'Godiva'];
export const FIRST_NAMES_TR = ['Alp', 'Aybike', 'Batu', 'Bilge', 'Cemre', 'Doğan', 'Elif', 'Erkin', 'Gökçe', 'Ilgaz', 'Kaya', 'Kutlu', 'Mete', 'Nilüfer',
  'Oğuz', 'Orkun', 'Pınar', 'Selin', 'Tarkan', 'Tuna', 'Umay', 'Yağmur', 'Yiğit', 'Zeynep', 'Ayaz', 'Bengü', 'Çağan', 'Defne', 'Ece', 'Emre',
  'Feride', 'Gülay', 'Hakan', 'İlkay', 'Kerem', 'Lale', 'Melis', 'Nazlı', 'Ozan', 'Rüzgar', 'Serra', 'Tolga', 'Ufuk', 'Yaren', 'Atilla', 'Aslı',
  'Burak', 'Duru', 'Esra', 'Gürkan', 'Işıl', 'Koray', 'Mert', 'Nehir', 'Sinan', 'Tülin', 'Volkan', 'Yasemin', 'Berk', 'Damla'];
export const SURNAMES = ['Miller', 'Smith', 'Thatcher', 'Fletcher', 'Cooper', 'Mason', 'Baker', 'Fowler', 'Carter', 'Wright', 'Tanner', 'Ward',
  'Hayward', 'Shepherd', 'Brewer', 'Archer', 'Woodman', 'Fisher', 'Chandler', 'Turner', 'Webb', 'Reeve', 'Stone', 'Ash', 'Brook', 'Hill'];
export const SURNAMES_TR = ['Demirci', 'Değirmenci', 'Ekmekçi', 'Oduncu', 'Taşçı', 'Çiftçi', 'Kılıç', 'Arslan', 'Yılmaz', 'Kaya', 'Çelik', 'Ormancı',
  'Balcı', 'Bakırcı', 'Dülger', 'Çoban', 'Avcı', 'Bozkurt', 'Yıldız', 'Toprak', 'Kurt', 'Şahin', 'Akın', 'Tekin', 'Ateş', 'Pınarlı'];

export const FIRST_NAMES_ORC = ['Grukk', 'Mazoga', 'Thrak', 'Urzog', 'Gorbag', 'Shagra', 'Bolg', 'Ugluk', 'Durza', 'Narzug', 'Ghorza', 'Krag', 'Yazga', 'Murbol',
  'Grisha', 'Lurtz', 'Azgul', 'Brakka', 'Snaga', 'Ograsha', 'Zugrim', 'Hruk', 'Mogra', 'Gashna', 'Rokhar', 'Vorza', 'Drakh', 'Ulgra', 'Burzum', 'Kharga', 'Torvak', 'Shelur'];
export const SURNAMES_ORC = ['Kanlıdiş', 'Kemikkıran', 'Karapençe', 'Demirçene', 'Taşyumruk', 'Kurtbiçen', 'Kafatası', 'Kızılgöz', 'Yarıkkulak', 'Kara Balta', 'Küllüdağ', 'Sisgözcü'];
export const FEMALE = new Set(['Bertha', 'Edith', 'Hilda', 'Isolde', 'Jocelyn', 'Matilda', 'Nesta', 'Philippa', 'Rowena', 'Sigrid', 'Ysolde', 'Agnes', 'Elinor', 'Gisela', 'Joan', 'Leoba', 'Mabel',
  'Petronella', 'Sibyl', 'Alys', 'Cecily', 'Emma', 'Gunnora', 'Ida', 'Juliana', 'Margery', 'Rosamund', 'Ursula', 'Avice', 'Denise', 'Helewise', 'Lettice', 'Maud', 'Tiffany', 'Amice', 'Constance', 'Godiva',
  'Aybike', 'Bilge', 'Cemre', 'Elif', 'Gökçe', 'Nilüfer', 'Pınar', 'Selin', 'Umay', 'Yağmur', 'Zeynep', 'Bengü', 'Defne', 'Ece', 'Feride', 'Gülay', 'Lale', 'Melis', 'Nazlı', 'Serra', 'Yaren', 'Aslı',
  'Duru', 'Esra', 'Işıl', 'Nehir', 'Tülin', 'Yasemin', 'Damla', 'Mazoga', 'Shagra', 'Durza', 'Ghorza', 'Yazga', 'Ograsha', 'Mogra', 'Gashna', 'Vorza', 'Ulgra', 'Kharga', 'Shelur']);
export const lifeStage = a => a < 3 ? 'Bebek' : a < 13 ? 'Çocuk' : a < 16 ? 'Genç' : a < 60 ? 'Yetişkin' : 'Yaşlı';
export const FACTION = { human: { name: 'İnsanlar', short: 'İnsan', icon: '🛡️', label: 'Sim', treasury: 'Kasaba Hazinesi' }, orc: { name: 'Orklar', short: 'Ork', icon: '🪓', label: 'Ork', treasury: 'Klan Hazinesi' } };

export class RNG {
  constructor(seed) { this.s = (seed >>> 0) || 1; }
  next() { let t = this.s += 0x6D2B79F5; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }
  range(a, b) { return a + (b - a) * this.next(); }
  int(a, b) { return Math.floor(this.range(a, b + 1)); }
  pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
  chance(p) { return this.next() < p; }
  normal() { let u = 0, v = 0; while (u === 0) u = this.next(); while (v === 0) v = this.next(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  weighted(weights) { // {key: weight}
    let tot = 0; for (const k in weights) tot += Math.max(0, weights[k]);
    if (tot <= 0) return Object.keys(weights)[0];
    let r = this.next() * tot; for (const k in weights) { r -= Math.max(0, weights[k]); if (r <= 0) return k; }
    return Object.keys(weights).pop();
  }
}
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const r2 = v => Math.round(v * 100) / 100;
export const pad3 = n => String(n).padStart(3, '0');
export const fmtTime = m => { m = Math.floor(((m % DAY) + DAY) % DAY); return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
export const fmtMoney = v => (Math.round(v * 10) / 10).toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' ak';
export const dist2 = (ax, az, bx, bz) => { const dx = ax - bx, dz = az - bz; return dx * dx + dz * dz; };
export const cellX = i => (i + 0.5) * CELL - HALF;
export const toCell = x => clamp(Math.floor((x + HALF) / CELL), 0, N - 1);
export const idx = (i, j) => j * N + i;

// ---------------------------------------------------------------------
// Türkçe ek yardımcısı (ünlü uyumu): ek("Aldric", 'gen') → "Aldric'in"
// poss=true: kelime 3. tekil iyelik ekiyle bitiyor (ör. "Çiftliği") → kaynaştırma "n"
// ---------------------------------------------------------------------
const VOWELS = 'aıoueiöü';
const lowerTr = s => s.toLocaleLowerCase('tr');
function lastVowel(w) { const l = lowerTr(w); for (let i = l.length - 1; i >= 0; i--) if (VOWELS.includes(l[i])) return l[i]; return 'e'; }
export function ek(w, kind, poss = false) {
  w = String(w); if (!w) return w;
  const l = lowerTr(w), last = l[l.length - 1], v = lastVowel(w);
  const V = VOWELS.includes(last) || (last === 'y' && !VOWELS.includes(l[l.length - 2] || 'a'));
  const back = 'aıou'.includes(v), hard = 'fstkçşhp'.includes(last);
  const i4 = 'aı'.includes(v) ? 'ı' : 'ei'.includes(v) ? 'i' : 'ou'.includes(v) ? 'u' : 'ü';
  const e2 = back ? 'a' : 'e', buf = poss ? 'n' : 'y';
  let s;
  switch (kind) {
    case 'gen': s = (V ? 'n' : '') + i4 + 'n'; break;
    case 'acc': s = (V ? buf : '') + i4; break;
    case 'dat': s = (V ? buf : '') + e2; break;
    case 'loc': s = (V && poss ? 'n' : '') + (hard && !V ? 't' : 'd') + e2; break;
    case 'abl': s = (V && poss ? 'n' : '') + (hard && !V ? 't' : 'd') + e2 + 'n'; break;
    case 'ins': s = (V ? 'y' : '') + 'l' + e2; break;
    default: return w;
  }
  return w + "'" + s;
}
// Bina adları her zaman iyelik ekiyle biter
export const bek = (name, kind) => ek(name, kind, true);

export class Noise {
  constructor(rng) {
    this.p = new Uint8Array(512); const perm = [...Array(256).keys()];
    for (let i = 255; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
    for (let i = 0; i < 512; i++) this.p[i] = perm[i & 255];
    this.v = new Float32Array(256); for (let i = 0; i < 256; i++) this.v[i] = rng.next();
  }
  h(x, y) { return this.v[this.p[(x & 255) + this.p[y & 255]]]; }
  n(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    return lerp(lerp(this.h(xi, yi), this.h(xi + 1, yi), u), lerp(this.h(xi, yi + 1), this.h(xi + 1, yi + 1), u), v);
  }
  fbm(x, y, o = 4) { let s = 0, a = 0.5, f = 1, t = 0; for (let i = 0; i < o; i++) { s += a * this.n(x * f, y * f); t += a; a *= 0.5; f *= 2; } return s / t; }
}

export const InventorySystem = {
  add(inv, g, q) { inv[g] = (inv[g] || 0) + q; },
  take(inv, g, q) { const h = inv[g] || 0; if (h < q) return false; inv[g] = h - q; if (inv[g] === 0) delete inv[g]; return true; },
  count(inv) { let c = 0; for (const k in inv) c += inv[k]; return c; },
  value(inv, market) { let v = 0; for (const k in inv) v += inv[k] * market.refPrice(k); return v; },
  has(inv, req, mult = 1) { for (const g in req) if ((inv[g] || 0) < req[g] * mult) return false; return true; },
};

// ---------------------------------------------------------------------
// AHLAK: hizalama etiketleri ve ahlaki özellikler
// ---------------------------------------------------------------------
export const ALIGN = [
  { key: 'villain', name: 'Zalim',  min: -101, color: '#f07474' },
  { key: 'evil',    name: 'Kötü',   min: -60,  color: '#b83a3a' },
  { key: 'neutral', name: 'Nötr',   min: -20,  color: '#8f8778' },
  { key: 'good',    name: 'İyi',    min: 20,   color: '#2370cd' },
  { key: 'saint',   name: 'Erdemli', min: 60,  color: '#6aabf1' },
];
export function alignOf(m) { let a = ALIGN[0]; for (const x of ALIGN) if (m >= x.min) a = x; return a; }
export const MORAL_TRAITS = {
  generous:      { name: 'Cömert',      bias: 35,  icon: '🤲', desc: 'Fakirlere bağış yapmaya meyillidir.' },
  honest:        { name: 'Dürüst',      bias: 25,  icon: '⚖️', desc: 'Hırsızlıktan kaçınır, suçları ihbar eder.' },
  compassionate: { name: 'Merhametli',  bias: 30,  icon: '💗', desc: 'Açları doyurur, inşaatlarda gönüllü çalışır.' },
  pragmatic:     { name: 'Pragmatik',   bias: 0,   icon: '🧭', desc: 'Koşullara göre iyi ya da kötü davranabilir.' },
  greedy:        { name: 'Açgözlü',     bias: -25, icon: '💰', desc: 'Fiyatları şişirir, işçi ücretlerini kısar.' },
  deceitful:     { name: 'Hilekâr',     bias: -30, icon: '🎭', desc: 'Fırsat buldukça çalar ve dolandırır.' },
  cruel:         { name: 'Zalim',       bias: -40, icon: '🗡️', desc: 'Kavga çıkarır, zayıflara saldırır.' },
};
export const MORAL_KEYS = Object.keys(MORAL_TRAITS);
