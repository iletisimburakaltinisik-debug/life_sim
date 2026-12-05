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
    // F9: hata ayıklama katmanı (fizik gövdeleri, ses havuzu, kare süresi)
    const dbg = document.createElement('div'); dbg.id = 'dbg'; dbg.style.cssText = 'position:fixed;left:50%;top:76px;transform:translateX(-50%);z-index:60;background:rgba(20,14,8,.88);color:#f0e0c0;font:12px/1.5 ui-monospace,monospace;padding:8px 12px;border:1px solid #6a5030;border-radius:6px;white-space:pre;display:none;pointer-events:none';
    document.body.appendChild(dbg); const ft = []; let dbgT = 0;
    window.addEventListener('keydown', ev => { if (ev.code === 'F9') { ev.preventDefault(); dbg.style.display = dbg.style.display === 'none' ? 'block' : 'none'; } });
    let acc = 0, last = performance.now();
    function loop(now) {
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      if (app.speed > 0) {
        acc += dt * TICKS_PER_SEC * app.speed; let n = 0;
        while (acc >= 1 && n < 90) { engine.tick(); acc -= 1; n++; }
        if (acc > 3) acc = 3;
      }
      const f0 = performance.now();
      r3.frame(dt, app.speed > 0 ? Math.min(1, acc) : 1, app.speed > 0);
      ui.frame(now, dt);
      if (dbg.style.display !== 'none') {
        ft.push(performance.now() - f0); if (ft.length > 120) ft.shift();
        if ((dbgT -= dt) <= 0) {
          dbgT = 0.5; const so = [...ft].sort((a, b) => a - b), avg = so.reduce((a, b) => a + b, 0) / so.length, p95 = so[Math.floor(so.length * 0.95)] || 0;
          const cs = r3.chars.stats || {}, au = ui.audio.stats || {};
          dbg.textContent = `FPS ${(1 / Math.max(dt, 1e-3)).toFixed(0)} · kare (render+arayüz) ort ${avg.toFixed(1)} ms · p95 ${p95.toFixed(1)} ms\n` +
            `CPU: karakter+olay ${(r3.perf?.chars || 0).toFixed(2)} ms · parça+kumaş ${(r3.perf?.fx || 0).toFixed(2)} ms\n` +
            `Fizik: ${['kapalı', 'düşük', 'yüksek'][r3.phys]} · parça ${r3.debris ? r3.debris.active : 0} · bayrak ${r3.cloth ? r3.cloth.flags.length : 0} · ragdoll ${cs.rag || 0}\n` +
            `Karakter: yakın ${cs.near || 0} · ayak IK ${cs.ik || 0} · kararsız ${cs.hes || 0} · olay/kare ${r3.lastImpacts.length}\n` +
            `Sim modeli: ${cs.gpu ? cs.gpu.model + (cs.gpu.lod ? ' · LOD0/1/2 ' + cs.gpu.lod.join('/') : '') + ' · çizim çağrısı ~' + cs.gpu.calls + ' · üçgen ' + (cs.gpu.tris / 1000).toFixed(0) + 'k' : '-'}\n` +
            `Ses: ${ui.audio.ctx ? 'aktif ses ' + (au.voices || 0) + ' · düşürülen ' + (au.dropped || 0) + ' · müzik ' + (au.music || '-') + ' · yankı ' + (au.env || '-') : 'kapalı (bir tuşa/tıklamaya basın)'}`;
        }
      }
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
  const cfg = { seed: +(params.get('seed') || 12345), gfx: { quality: q || 'high', backend: params.get('backend') || 'webgl', physics: params.get('physics') || 'high', charModel: params.get('chars') || 'skinned' } };
  if (params.has('pop')) cfg.pop = { initial: +params.get('pop') }; // test/sunum: ?quick&pop=250
  start(cfg);
} else showSetup(start);
