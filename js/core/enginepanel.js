// Engine picker (Lite / Full) in the side bar, the full-engine download, and the "recommended" popup.
import { engine } from '../engine/engine.js';
import { detectCapabilities } from '../engine/capabilities.js';
import { isFullDownloaded, downloadFull } from '../engine/assets.js';
import { getSettings, setSetting } from '../settings/settings.js';
import { h, fill, modal, toast } from './util.js';

const HIDE_KEY = 'chessmango-hide-full-popup';
const caps = detectCapabilities();
const views = new Set();
let downloaded = false, progress = null; // progress: 0..1 while downloading, otherwise null

const redraw = () => views.forEach((v) => (v.el.isConnected ? v.draw() : views.delete(v)));
const lite = () => (caps.threads ? 'lite' : caps.wasm && caps.simd ? 'single' : 'asm');
function selected() {
  const wanted = getSettings().engine.build;
  if (wanted === 'full' || (wanted === 'auto' && downloaded && caps.threads)) return 'full';
  return wanted === 'auto' ? lite() : wanted;
}

async function download() {
  if (progress !== null) return;
  progress = 0; redraw();
  try {
    await downloadFull((p) => { progress = p; redraw(); });
    await navigator.storage?.persist?.();
    downloaded = await isFullDownloaded();
    if (!downloaded) throw new Error('This browser could not store the engine. Check free space, or leave private mode.');
    setSetting('engine', 'build', 'auto'); // the next search loads the full engine
    toast('Full NNUE engine ready. It is used from the next analysis.');
  } catch (e) { toast(e.message, 'error'); } finally { progress = null; redraw(); }
}

const bar = () => h('div', { class: 'engine-progress' }, h('progress', { max: 1, value: progress, 'aria-label': 'Engine download' }),
  h('span', { class: 'small' }, `${Math.round(progress * 100)}%`));

function panel() {
  const el = h('div', { class: 'engine-panel' });
  const view = { el, draw() {
    const now = selected(), running = engine.info()?.build;
    const choose = (id) => { setSetting('engine', 'build', id); redraw(); };
    const option = (id, label, on, disabled) => h('button', { class: `btn small ${on ? 'primary' : ''}`, 'aria-pressed': String(on), disabled, onclick: () => choose(id) }, label);
    fill(el,
      h('b', {}, `Engine: ${now === 'full' ? 'Full NNUE' : now === 'asm' ? 'Basic' : 'Lite'}`),
      h('div', { class: 'row' }, option(lite(), 'Lite', now !== 'full', false), option('full', 'Full', now === 'full', !downloaded || !caps.threads)),
      running && running !== now ? h('span', { class: 'small muted' }, 'Switches at the next analysis.') : null,
      !caps.threads ? h('span', { class: 'small muted' }, 'Full engine is not supported on this browser.')
        : progress !== null ? bar()
          : downloaded ? h('span', { class: 'small muted' }, '✓ Full engine downloaded')
            : h('button', { class: 'btn small', onclick: download }, '⬇ Download Full (~95 MB)'));
  } };
  views.add(view);
  view.draw();
  return view;
}

function popup() {
  const state = h('div');
  const view = { el: state, draw() {
    fill(state, progress !== null ? bar() : downloaded ? h('p', {}, h('b', {}, '✓ Downloaded. You are ready!')) : null);
  } };
  modal('Full NNUE is recommended', h('div', {},
    h('p', {}, 'The full Stockfish 19 engine gives much more accurate analysis and Coach feedback than the Lite one. It is a one-time download of about 95 MB, best on Wi-Fi.'), state), [
    { label: 'Do not show this again', onClick: () => { try { localStorage.setItem(HIDE_KEY, '1'); } catch { /* private mode */ } } },
    { label: 'Close' },
    { label: 'Download', class: 'primary', onClick: () => { if (downloaded) return true; download(); return false; } },
  ]);
  views.add(view);
}

export async function initEnginePanel(host) {
  downloaded = await isFullDownloaded().catch(() => false);
  // Wide screens show the panel itself; narrow rails and phones get a button that opens it.
  const full = panel();
  const toggle = h('button', { class: 'btn small engine-toggle', 'aria-label': 'Choose engine', onclick: () => modal('Engine', panel().el, [{ label: 'Close' }]) });
  const drawToggle = () => { toggle.textContent = `⚙ ${selected() === 'full' ? 'Full' : 'Lite'}`; };
  views.add({ el: toggle, draw: drawToggle });
  fill(host, full.el, toggle);
  drawToggle();
  engine.onStatus(() => redraw());
  let hidden = false;
  try { hidden = localStorage.getItem(HIDE_KEY) === '1'; } catch { /* private mode */ }
  if (!hidden && !downloaded && caps.threads && navigator.onLine) popup();
}
