import './style.css';
import { CROPS, ITEMS, CROP_BY_ID, ITEM_BY_ID, MODES, LEVELS, newFarm, levelFor, nextLevel, timeNow, act, cropStatus, itemReady, timeRemaining, farmStats, sanitizeSave, formatDuration } from './game.js';
import { FarmScene } from './scene.js';
const keyFor = (mode) => `sprout-and-soil.v1.${mode}`;
let mode = 'classic';
try {
    mode = localStorage.getItem('sprout-and-soil.mode') || 'classic';
}
catch { }
if (!MODES[mode])
    mode = 'classic';
let storageOK = true;
function load(mode) { try {
    const json = localStorage.getItem(keyFor(mode));
    if (json) {
        const valid = sanitizeSave(JSON.parse(json), mode);
        if (valid)
            return valid;
    }
}
catch {
    storageOK = false;
} return newFarm(mode); }
let state = load(mode), tool = 'harvest', selection = 'strawberry', marketTab = 'seeds', hoverIndex, selectedIndex = 52, moveFrom = null, scene, sound = false, toastTimer;
const app = document.querySelector('#app');
const leaf = '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 29V14M16 20C4 20 4 10 4 6c10 0 15 6 12 14ZM16 15C16 5 24 4 29 4c0 9-6 13-13 11Z" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const icons = { harvest: '✦', plow: '⌁', plant: '✿', move: '↔', inspect: '⌕' };
app.innerHTML = `
<header class="masthead"><a class="brand" href="./" aria-label="Sprout and Soil home"><span class="brand-mark">${leaf}</span><span>Sprout <i>&</i> Soil<small>A LITTLE LAND. A LITTLE PATIENCE.</small></span></a><div class="top-stat coins"><span class="coin-symbol">●</span><div><b id="coins">200</b><small>COINS</small></div></div><div class="level-stat"><span class="level-badge" id="level">1</span><div><span>Growing together</span><small id="xp-label">0 / 20 XP</small><div class="xp-track"><i id="xp-fill"></i></div></div></div><nav><a href="https://intrepion.github.io/" class="arcade-link">↖ Kata Arcade</a><button class="quiet" id="help-button" aria-label="How to play">?</button><button class="quiet" id="sound-button" aria-pressed="false" aria-label="Enable sound">♫</button></nav></header>
<main><div class="page-heading"><div><span class="eyebrow">YOUR OWN PATCH OF GOOD</span><h1>Welcome to the slow life.</h1></div><div class="mode-control"><label for="mode-select">Farm clock</label><select id="mode-select"><option value="classic">Classic · real time</option><option value="sandbox">Sandbox · 600× faster</option></select></div></div>
<div class="farm-layout"><aside class="journal"><div class="journal-label"><span>FIELD NOTES</span><span>01 / HOME</span></div><h2>Small seeds.<br>Good things.</h2><p class="journal-copy">Turn a quiet patch of land into something of your own.</p><div class="rule"></div><span class="eyebrow">YOUR FIRST ROW</span><ol class="checklist"><li id="goal-harvest"><span>1</span><div>Bring in the harvest<small>Pick a crop with golden sparkles</small></div></li><li id="goal-plow"><span>2</span><div>Turn the soil<small>Plow harvested ground · 15 coins</small></div></li><li id="goal-plant"><span>3</span><div>Plant something new<small>Choose a seed, then a tilled plot</small></div></li></ol><div class="journal-note"><span>✺</span><p id="clock-note">Crops grow while you’re away. Come back before they wither.</p></div><button class="text-button" id="research-button">About this little farm ↗</button></aside>
<section class="farm-card" aria-label="Your farm"><div class="farm-topbar"><span><i class="live-dot"></i> <b>HOME FARM</b><em>12 × 12 plots</em></span><span id="ready-count">2 ready to harvest</span></div><div class="canvas-wrap" id="farm-canvas"><div class="scene-caption"><span class="eyebrow">A FRESH START</span><span id="scene-mode">Classic farm · progress saved here</span></div><div class="camera-tools"><button id="zoom-in" aria-label="Zoom in">＋</button><button id="zoom-out" aria-label="Zoom out">−</button><button id="list-button" aria-pressed="false" aria-label="Toggle accessible plot list">▦</button></div><div class="tile-info" id="tile-info"></div><div class="plot-list" id="plot-list" hidden></div><div class="floating-message" id="floating-message" aria-hidden="true"></div></div><div class="tool-tray" role="toolbar" aria-label="Farm tools">${Object.entries({ harvest: 'Harvest', plow: 'Plow', plant: 'Plant', move: 'Move', inspect: 'Inspect' }).map(([id, label]) => `<button class="tool ${id === tool ? 'active' : ''}" data-tool="${id}" aria-pressed="${id === tool}"><span>${icons[id]}</span>${label}<kbd>${id === 'plant' ? 'S' : id[0].toUpperCase()}</kbd></button>`).join('')}<div class="tool-hint" id="tool-hint">Pick something ripe.</div></div></section>
<aside class="ledger"><span class="eyebrow">FARM ALMANAC</span><h2>A day in the dirt</h2><div class="ledger-count"><strong id="ledger-ready">2</strong><span>ready to<br>bring home</span><span class="ledger-icon">✦</span></div><div class="ledger-row"><span>Growing quietly</span><b id="ledger-growing">2</b></div><div class="ledger-row"><span>Waiting for seeds</span><b id="ledger-plowed">2</b></div><div class="ledger-row"><span>Needs re-plowing</span><b id="ledger-withered">0</b></div><div class="rule"></div><span class="eyebrow">FROM YOUR LAND</span><div class="lifetime"><b id="total-harvests">0</b><span>harvests gathered</span></div><div class="small-note"><b>Keep the cycle going.</b><p>A harvest leaves fallow ground. Plow, plant, wait, and begin again.</p></div><div class="cash-row"><span>Farm Cash <b id="cash">5</b></span><small>Historical counter only.<br>No purchases or real money.</small></div></aside></div>
<section class="market" aria-label="Farm market"><div class="market-heading"><div><span class="eyebrow">GROW SOMETHING GOOD</span><h2>The seed & supply store</h2></div><div class="market-tabs" role="tablist" aria-label="Market category"><button id="seeds-tab" role="tab" aria-selected="true" class="active">Seeds</button><button id="farm-tab" role="tab" aria-selected="false">Trees & farm</button></div><span class="market-tip" id="market-tip">Seed price excludes the 15-coin plow.</span></div><div id="market-items" class="market-items"></div></section>
<footer><span>Made with patience · Inspired by the 2009 FarmVille crop loop</span><span id="save-status">● Saved on this device</span><button id="reset-button" class="text-button">Start this farm over</button><a href="https://github.com/intrepion/kata-inspired-by-farmville-codex-dot">Source ↗</a></footer></main><div id="toast" role="status" aria-live="polite"></div><dialog id="modal"><button class="modal-close" aria-label="Close dialog">×</button><div id="modal-body"></div></dialog>`;
const $ = (id) => document.getElementById(id);
$('mode-select').value = mode;
function save() { try {
    localStorage.setItem(keyFor(mode), JSON.stringify(state));
    localStorage.setItem('sprout-and-soil.mode', mode);
    storageOK = true;
}
catch {
    storageOK = false;
} $('save-status').textContent = storageOK ? '● Saved on this device' : '! Save unavailable · keep this tab open'; }
function chime(positive) { if (!sound)
    return; try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const now = ctx.currentTime;
    [positive ? 392 : 220, positive ? 523.25 : 196].forEach((f, i) => { const osc = ctx.createOscillator(), gain = ctx.createGain(); osc.type = 'sine'; osc.frequency.value = f; gain.gain.setValueAtTime(0, now + i * .08); gain.gain.linearRampToValueAtTime(.06, now + i * .08 + .01); gain.gain.exponentialRampToValueAtTime(.001, now + i * .08 + .24); osc.connect(gain); gain.connect(ctx.destination); osc.start(now + i * .08); osc.stop(now + i * .08 + .25); });
    setTimeout(() => ctx.close(), 600);
}
catch { } }
function toast(message, ok = true) { $('toast').textContent = message; $('toast').className = `visible ${ok ? '' : 'error'}`; clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').className = '', 4000); }
function setTool(value) { tool = value; if (value !== 'move')
    moveFrom = null; document.querySelectorAll('[data-tool]').forEach(b => { const on = b.dataset.tool === tool; b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); }); const hints = { harvest: 'Pick something ripe.', plow: '15 coins · +1 XP per plot.', plant: `${CROP_BY_ID[selection]?.name || 'Choose seeds'} · select tilled soil.`, move: moveFrom === null ? 'Pick a tree, animal, or decoration.' : 'Choose a free grass square.', inspect: 'See what’s growing.' }; $('tool-hint').textContent = hints[tool] || 'Choose an empty grass square.'; updateInfo(); }
function tileName(i, now = timeNow(state)) { const t = state.tiles[i], status = cropStatus(t, now); if (t.kind === 'crop')
    return `${CROP_BY_ID[t.crop].name} · ${status === 'ready' ? 'ready to harvest' : status === 'withered' ? 'withered' : 'growing'}`; if (t.kind === 'item')
    return `${ITEM_BY_ID[t.item].name}${itemReady(t, now) ? ' · ready to collect' : ''}`; return { grass: 'Open grass', plowed: 'Tilled soil · ready for seeds', fallow: 'Harvested ground · plow to replant' }[t.kind]; }
function updateInfo() { const i = hoverIndex ?? selectedIndex; const t = state.tiles[i], now = timeNow(state); let detail = ''; if (t.kind === 'crop') {
    const status = cropStatus(t, now);
    detail = status === 'withered' ? 'No harvest left. Plow for 15 coins.' : `${status === 'ready' ? 'Withers in' : 'Ready in'} ${formatDuration(timeRemaining(t, now) / MODES[mode].rate)}${mode === 'sandbox' ? ' real time' : ''}`;
}
else if (t.kind === 'item' && ITEM_BY_ID[t.item].hours) {
    detail = itemReady(t, now) ? `Collect ${ITEM_BY_ID[t.item].sell} coins · never withers` : `Ready in ${formatDuration(timeRemaining(t, now) / MODES[mode].rate)} · never withers`;
}
else
    detail = t.kind === 'plowed' ? 'Select seeds from the market, then click here.' : t.kind === 'grass' ? 'Plow for 15 coins, or place a shop item.' : 'Plow for 15 coins to begin again.'; $('tile-info').innerHTML = `<span class="tile-dot"></span><div><b>${tileName(i, now)}</b><small>${detail}</small></div><span class="plot-coordinate">${i % 12 + 1}:${Math.floor(i / 12) + 1}</span>`; }
function useTile(i) { selectedIndex = i; if (tool === 'inspect') {
    updateInfo();
    toast(tileName(i));
    return;
} if (tool === 'move' && moveFrom === null) {
    if (state.tiles[i].kind !== 'item') {
        toast('Choose a tree, animal, or decoration to move.', false);
        return;
    }
    moveFrom = i;
    setTool('move');
    toast('Now choose a free grass square.');
    return;
} const result = act(state, tool, i, tool === 'move' ? moveFrom : selection); if (result.ok) {
    if (tool === 'move') {
        moveFrom = null;
        setTool('move');
    }
    save();
    render(true);
    chime(true);
    if (result.coins || result.xp) {
        $('floating-message').textContent = `${result.coins > 0 ? '+' : ''}${result.coins} coins${result.xp ? ` · +${result.xp} XP` : ''}`;
        $('floating-message').classList.remove('show');
        void $('floating-message').offsetWidth;
        $('floating-message').classList.add('show');
    }
    toast(result.levelUp ? `Level ${levelFor(state.xp)}! New things are growing. ${result.message}` : result.message);
}
else {
    toast(result.message, false);
    chime(false);
    updateInfo();
} }
function renderMarket() { const entries = marketTab === 'seeds' ? CROPS : ITEMS; const level = levelFor(state.xp); $('market-items').innerHTML = entries.map(c => { const locked = level < c.level; const selected = selection === c.id; const real = c.hours * 3600000 / MODES[mode].rate; return `<button class="seed-card ${selected ? 'selected' : ''} ${locked ? 'locked' : ''}" data-product="${c.id}" aria-pressed="${selected}" aria-disabled="${locked}"><span class="seed-art" style="--crop:${c.color}"><span>${c.icon}</span>${locked ? `<em>LV ${c.level}</em>` : ''}</span><span class="seed-name">${c.name}</span><span class="seed-sub">${c.hours ? `${formatDuration(real)}${mode === 'sandbox' ? ' demo' : ''}` : 'Place & decorate'} · ${c.xp} XP</span><span class="seed-price"><strong><i>●</i> ${c.cost}</strong><small>${c.sell ? `Harvest ${c.sell}` : 'One-time cost'}</small></span>${selected ? '<span class="selected-mark">✓</span>' : ''}</button>`; }).join(''); document.querySelectorAll('[data-product]').forEach(b => b.addEventListener('click', () => { const id = b.dataset.product, c = CROP_BY_ID[id] || ITEM_BY_ID[id]; if (level < c.level) {
    toast(`Reach level ${c.level} to unlock ${c.name.toLowerCase()}.`, false);
    return;
} selection = id; setTool(marketTab === 'seeds' ? 'plant' : 'buy'); renderMarket(); toast(marketTab === 'seeds' ? `${c.name} selected. Click a tilled plot.` : `${c.name} selected. Click empty grass to buy for ${c.cost} coins.`); })); }
function renderPlots() { if ($('plot-list').hidden)
    return; const now = timeNow(state); $('plot-list').innerHTML = `<div class="plot-list-heading"><b>Plot list</b><span>Use your selected tool on a square</span></div><div class="plot-grid">${state.tiles.map((t, i) => `<button data-plot="${i}" class="plot-${cropStatus(t, now)}" aria-label="Row ${Math.floor(i / 12) + 1}, column ${i % 12 + 1}: ${tileName(i, now)}">${t.kind === 'crop' ? CROP_BY_ID[t.crop].icon : t.kind === 'item' ? ITEM_BY_ID[t.item].icon : t.kind === 'plowed' ? '≋' : t.kind === 'fallow' ? '·' : '+'}</button>`).join('')}</div>`; document.querySelectorAll('[data-plot]').forEach(b => b.addEventListener('click', () => { const index = Number(b.dataset.plot); useTile(index); document.querySelector(`[data-plot="${index}"]`)?.focus(); })); }
let lastLevel = 0;
// Preserve the original Web IDL coercion of numeric textContent assignments.
function render(full = false) { const now = timeNow(state), level = levelFor(state.xp), next = nextLevel(state.xp), stats = farmStats(state, now); $('coins').textContent = state.coins.toLocaleString(); $('cash').textContent = state.cash; $('level').textContent = level; $('xp-label').textContent = next ? `${state.xp} / ${next} XP` : `${state.xp} XP · level 10 cap`; $('xp-fill').style.width = `${next ? (state.xp - LEVELS[level - 1]) / (next - LEVELS[level - 1]) * 100 : 100}%`; $('ready-count').textContent = `${stats.ready} ready to harvest`; $('ledger-ready').textContent = stats.ready; $('ledger-growing').textContent = stats.growing; $('ledger-plowed').textContent = stats.plowed; $('ledger-withered').textContent = stats.withered; $('total-harvests').textContent = state.harvested; for (const [id, count] of [['harvest', state.harvested], ['plow', state.plowed], ['plant', state.planted]])
    $('goal-' + id).classList.toggle('complete', count > 0); $('scene-mode').textContent = `${MODES[mode].name} farm · ${MODES[mode].label}`; $('clock-note').textContent = mode === 'classic' ? 'Crops grow while you’re away. Come back before they wither.' : 'Sandbox: 1 farm hour = 6 seconds. Separate save. Crops can wither quickly!'; $('market-tip').textContent = marketTab === 'seeds' ? 'Seed price excludes the 15-coin plow.' : 'Trees & animals never wither. Dragging replaced by Move.'; updateInfo(); if (!$('plot-list').hidden) {
    document.querySelectorAll('[data-plot]').forEach(b => { const i = Number(b.dataset.plot); b.setAttribute('aria-label', `Row ${Math.floor(i / 12) + 1}, column ${i % 12 + 1}: ${tileName(i, now)}`); b.className = `plot-${cropStatus(state.tiles[i], now)}`; });
} if (scene)
    scene.update(state, now); if (full || lastLevel !== level) {
    renderMarket();
    renderPlots();
    lastLevel = level;
} }
const modal = $('modal');
function openModal(content) { $('modal-body').innerHTML = content; modal.showModal(); }
$('help-button').addEventListener('click', () => openModal(`<span class="eyebrow">WELCOME, FARMER</span><h2>A small guide to good growing.</h2><p>Your farm begins with 200 coins, two ripe crops, two growing crops, and two tilled plots. Start by harvesting the sparkling plants.</p><ol class="help-list"><li><b>Harvest [H]</b> picks a ripe crop for coins. It leaves fallow ground, not a new crop.</li><li><b>Plow [P]</b> costs 15 coins and awards 1 XP.</li><li><b>Plant [S]</b> uses the seed selected below. Seeds have their own price and planting XP.</li><li><b>Wait.</b> In Classic, strawberries take 4 real hours. Harvest within the next 4 hours or they wither.</li><li><b>Keep growing.</b> Earn XP to unlock crops. Buy trees, animals, and decorations with coins. Use Move [M] to rearrange them.</li></ol><p><b>Want to play a quick session?</b> Change the farm clock to Sandbox. Its separate farm runs 600× faster: strawberries take 24 seconds. Both modes grow while the page is closed.</p><p>Use the ▦ button for a keyboard-friendly plot list. Camera +/− adjusts zoom. Escape closes this guide or cancels a move. No water, feed, or energy is required in this original-style crop loop.</p><p class="small-note">Progress is stored in this browser only. Keep enough coins for your next seeds and plowing. If you run out entirely, Start this farm over resets only the current mode.</p>`));
$('research-button').addEventListener('click', () => openModal(`<span class="eyebrow">THE ROOTS OF THIS FARM</span><h2>An old rhythm, a new little world.</h2><p><b>Sprout & Soil</b> reconstructs a bounded slice of the original 2009 FarmVille, not FarmVille 2. The art and code are original. It is not affiliated with Zynga.</p><p>Historical rules: a 15-coin plow with 1 XP; separate seed costs and planting XP; real-time growth; one harvest leaves fallow land; unattended crops wither. Trees and animals stay ready. Day-based crops use the historical 23-hour farm day.</p><p><b>Limits, not hidden shortcuts:</b> no Facebook neighbors or gifts, expansions, premium purchases, tractors, mastery, ribbons, events, or full catalog. Levels stop at 10. Initial plot positions, camera controls, and Sandbox are original. Withering uses a deterministic 2× growth deadline; old accounts describe some variation and staggered withering. Shop objects use a small documented subset with historical prices and placement XP.</p><p>Research: <a href="https://www.gamezebo.com/walkthroughs/farmville-walkthrough/" target="_blank" rel="noreferrer">Gamezebo walkthrough</a>, <a href="https://steelowl.wordpress.com/2009/07/02/farmville-harvest-profit-margins/" target="_blank" rel="noreferrer">2009 crop economics</a>, and <a href="https://adamnash.blog/2009/08/23/the-personal-economics-of-farmville-part-2/" target="_blank" rel="noreferrer">Adam Nash’s 2009 analysis</a>.</p><p><a href="https://github.com/intrepion/kata-inspired-by-farmville-codex-dot">Read the mechanics and differences in the repository ↗</a></p>`));
$('reset-button').addEventListener('click', () => { openModal(`<span class="eyebrow">A FRESH START</span><h2>Start your ${MODES[mode].name.toLowerCase()} farm over?</h2><p>This replaces this mode’s saved crops, coins, and progress on this device. Your other farm is untouched.</p><div class="dialog-actions"><button id="cancel-reset">Keep my farm</button><button id="confirm-reset" class="danger">Start over</button></div>`); $('cancel-reset').addEventListener('click', () => modal.close()); $('confirm-reset').addEventListener('click', () => { state = newFarm(mode); selectedIndex = 52; hoverIndex = undefined; moveFrom = null; selection = 'strawberry'; setTool('harvest'); save(); render(true); modal.close(); toast('A little land. A fresh beginning.'); }); });
modal.querySelector('.modal-close').addEventListener('click', () => modal.close());
modal.addEventListener('click', e => { if (e.target === modal) {
    const r = modal.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
        modal.close();
} });
$('mode-select').addEventListener('change', e => { save(); mode = e.target.value; state = load(mode); selection = 'strawberry'; moveFrom = null; hoverIndex = undefined; setTool('harvest'); save(); render(true); toast(mode === 'sandbox' ? 'Sandbox farm: separate save, 600× faster growth.' : 'Classic farm: historical real-time growth restored.'); });
$('sound-button').addEventListener('click', () => { sound = !sound; $('sound-button').setAttribute('aria-pressed', String(sound)); $('sound-button').setAttribute('aria-label', sound ? 'Disable sound' : 'Enable sound'); chime(true); });
document.querySelectorAll('[data-tool]').forEach(b => b.addEventListener('click', () => { if (b.dataset.tool === 'plant' && !CROP_BY_ID[selection])
    selection = 'strawberry'; setTool(b.dataset.tool); renderMarket(); }));
function switchMarket(value) { marketTab = value; for (const id of ['seeds', 'farm']) {
    $(id + '-tab').classList.toggle('active', id === value);
    $(id + '-tab').setAttribute('aria-selected', String(id === value));
} renderMarket(); render(); }
$('seeds-tab').addEventListener('click', () => switchMarket('seeds'));
$('farm-tab').addEventListener('click', () => switchMarket('farm'));
$('list-button').addEventListener('click', () => { $('plot-list').hidden = !$('plot-list').hidden; $('list-button').setAttribute('aria-pressed', String(!$('plot-list').hidden)); renderPlots(); });
$('zoom-in').addEventListener('click', () => scene?.setZoom(.15));
$('zoom-out').addEventListener('click', () => scene?.setZoom(-.15));
document.addEventListener('keydown', e => { if (modal.open)
    return; if (e.target.closest('input,select,textarea'))
    return; if (e.key === 'Escape') {
    moveFrom = null;
    setTool('harvest');
    return;
} const tools = { h: 'harvest', p: 'plow', s: 'plant', m: 'move', i: 'inspect' }; if (tools[e.key.toLowerCase()]) {
    if (e.key.toLowerCase() === 's' && !CROP_BY_ID[selection])
        selection = 'strawberry';
    setTool(tools[e.key.toLowerCase()]);
} });
try {
    scene = new FarmScene($('farm-canvas'), useTile, i => { hoverIndex = i; updateInfo(); });
}
catch (error) {
    console.error('3D renderer unavailable', error);
    $('plot-list').hidden = false;
    $('list-button').setAttribute('aria-pressed', 'true');
    toast('3D is unavailable. Your farm works in the accessible plot list.', false);
}
window.addEventListener('storage', e => { if (e.key === keyFor(mode)) {
    const fresh = load(mode);
    if (fresh) {
        state = fresh;
        render(true);
        toast('Farm updated from another tab.');
    }
} });
window.addEventListener('pagehide', save);
document.addEventListener('visibilitychange', () => { if (document.hidden)
    save();
else
    render(true); });
render(true);
save();
setInterval(() => render(), 500);
