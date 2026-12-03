// =====================================================================
// BAŞLATMA & ANA DÖNGÜ (sabit simülasyon adımı, kare hızından bağımsız)
// =====================================================================
import { SimulationEngine } from './sim/engine.js';
import { Renderer3D } from './render/renderer.js';
import { UIManager } from './ui/hud.js';
import { showSetup } from './ui/setup.js';

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const TICKS_PER_SEC = 4; // 1× hızda: 0,25 sn'de 1 sim-dakika → 1 sim-saati = 15 sn

// önceden eğitilmiş PPO politikası (yoksa PPO Sim'leri Utility AI'ya düşer ve bu etiketlenir)
const loadJ = u => fetch(u).then(r => r.ok ? r.json() : null).catch(() => null);
const modelP = Promise.all([loadJ('models/ppo_policy.json'), loadJ('models/ppo_wealth.json')]);

function start(cfg) {
  $('#loading').classList.remove('gone');
  // yükleme ekranının çizilmesine izin ver, sonra ağır kurulumu yap
  requestAnimationFrame(() => setTimeout(async () => {
    let engine, r3;
    const [model, wealthModel] = await modelP;
    try { engine = new SimulationEngine(cfg); engine.brains.loadModel(model, 'ppo'); engine.brains.loadModel(wealthModel, 'ppoWealth'); }
    catch (err) { $('#loading').innerHTML = `<div class="err">Simülasyon başlatılamadı: ${esc(err.message)}</div>`; throw err; }
    try { r3 = new Renderer3D(engine, $('#view'), cfg.gfx); }
    catch (err) { $('#loading').innerHTML = `<div class="err">WebGL başlatılamadı: ${esc(err.message)}</div>`; throw err; }
    const app = { speed: 1 };
    const ui = new UIManager(engine, r3, app);
    window.LIVING_WORLD = { engine, r3, ui };
    $('#seed').textContent = 'Dünya tohumu ' + engine.seed;
    let acc = 0, last = performance.now();
    function loop(now) {
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      if (app.speed > 0) {
        acc += dt * TICKS_PER_SEC * app.speed; let n = 0;
        while (acc >= 1 && n < 90) { engine.tick(); acc -= 1; n++; }
        if (acc > 3) acc = 3;
      }
      r3.frame(dt, app.speed > 0 ? Math.min(1, acc) : 1, app.speed > 0);
      ui.frame(now, dt);
      requestAnimationFrame(loop);
    }
    $('#loading').classList.add('gone');
    requestAnimationFrame(loop);
  }, 30));
}

const params = new URLSearchParams(location.search);
if (params.has('quick')) { // ?quick → ayar ekranını atla (test/sunum için)
  document.getElementById('setup').style.display = 'none';
  const q = params.get('quality');
  start({ seed: +(params.get('seed') || 12345), gfx: { quality: q || 'high' } });
} else showSetup(start);
