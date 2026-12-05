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
    if (cfg.gfx?.backend === 'webgpu') $('#loadMsg').textContent = 'WebGPU başlatılıyor…';
    let engine, r3;
    const [model, wealthModel] = await modelP;
    try { engine = new SimulationEngine(cfg); engine.brains.loadModel(model, 'ppo'); engine.brains.loadModel(wealthModel, 'ppoWealth'); }
    catch (err) { $('#loading').innerHTML = `<div class="err">Simülasyon başlatılamadı: ${esc(err.message)}</div>`; throw err; }
    try { r3 = await Renderer3D.create(engine, $('#view'), cfg.gfx || {}); }
    catch (err) { $('#loading').innerHTML = `<div class="err">Grafik başlatılamadı: ${esc(err.message)}</div>`; throw err; }
    const app = { speed: 1 };
    const ui = new UIManager(engine, r3, app);
    window.LIVING_WORLD = { engine, r3, ui };
    if (r3.gpu) { // WebGPU çalışma anında hata verirse aynı ayarlarla WebGL'de yeniden başlat
      let done = false;
      r3.onGpuError = err => { if (done) return; done = true; const c2 = structuredClone(cfg); c2.gfx = { ...(c2.gfx || {}), backend: 'webgl' }; try { sessionStorage.setItem('lw-autostart', JSON.stringify({ cfg: c2, reason: String(err && err.message || err) })); } catch (e) { /* depolama yok */ } location.reload(); };
    }
    if (cfg._gpuFail) engine.log.log('life', `🖥️ WebGPU çalışırken hata verdi; simülasyon WebGL ile yeniden başlatıldı (${cfg._gpuFail}).`);
    $('#seed').textContent = `Tohum ${engine.seed} · ${r3.backend}`;
    if (r3.backend !== 'WebGL') engine.log.log('life', `🖥️ Çizim arka ucu: ${r3.backend}.`);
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
let auto = null; try { auto = JSON.parse(sessionStorage.getItem('lw-autostart') || 'null'); sessionStorage.removeItem('lw-autostart'); } catch (e) { /* depolama yok */ }
if (auto) { document.getElementById('setup').style.display = 'none'; start({ ...auto.cfg, _gpuFail: auto.reason }); }
else if (params.has('quick')) { // ?quick → ayar ekranını atla (test/sunum için)
  document.getElementById('setup').style.display = 'none';
  const q = params.get('quality');
  start({ seed: +(params.get('seed') || 12345), gfx: { quality: q || 'high', backend: params.get('backend') || 'webgl' } });
} else showSetup(start);
