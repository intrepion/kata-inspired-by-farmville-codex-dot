import assert from 'node:assert/strict';
import { appendFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { HOUR, newFarm } from '../src/game.js';

let server;
let browser;
let baseURL;
const storageKey = (mode) => `sprout-and-soil.v1.${mode}`;
const startingCoins = '200';

before(async () => {
  server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } });
  await server.listen();
  baseURL = `http://127.0.0.1:${server.httpServer.address().port}/`;
  browser = await chromium.launch({
    executablePath: process.env.SPROUT_BROWSER_EXECUTABLE || undefined,
    chromiumSandbox: true,
  });
});

after(async () => {
  try {
    await browser?.close();
  } finally {
    await server?.close();
  }
});

async function recordCoverage(page) {
  const receipt = process.env.SPROUT_COVERAGE_COUNTERS;
  if (!receipt) return;
  const counters = await page.evaluate(() => globalThis.__coverage__);
  assert.ok(counters, 'Coverage run loaded no authored counters');
  appendFileSync(receipt, `${JSON.stringify(counters)}\n`);
}

async function withFarm(run) {
  const context = await browser.newContext({ locale: 'en-US' });
  try {
    await context.route('**/*', (route) =>
      route.request().url().startsWith(baseURL) ? route.continue() : route.abort());
    const page = await context.newPage();
    await page.clock.setFixedTime(new Date('2026-01-01T12:00:00Z'));
    await run(page);
    await recordCoverage(page);
  } finally {
    await context.close();
  }
}

async function usePlot(page, index) {
  const list = page.locator('#plot-list');
  if (!(await list.isVisible())) {
    await page.getByRole('button', { name: 'Toggle accessible plot list' }).click();
  }
  await list.locator(`[data-plot="${index}"]`).click();
}

async function coins(page) {
  return await page.locator('#coins').innerText();
}

async function stored(page, mode) {
  return await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey(mode));
}

test('Classic and Sandbox retain different progress across switches, reload and reset', async () => {
  await withFarm(async (page) => {
    await page.goto(baseURL);
    const mode = page.getByLabel('Farm clock');
    assert.equal(await mode.inputValue(), 'classic');
    assert.equal(await coins(page), startingCoins);
    await usePlot(page, 52);
    const classic = await stored(page, 'classic');
    assert.equal(classic.harvested, 1);
    assert.equal(await coins(page), String(classic.coins));
    assert.ok(classic.coins > Number(startingCoins));

    await mode.selectOption('sandbox');
    assert.equal(await coins(page), startingCoins);
    await page.locator('[data-tool="plow"]').click();
    await usePlot(page, 0);
    assert.equal(await coins(page), '185');
    assert.equal((await stored(page, 'sandbox')).tiles[0].kind, 'plowed');

    await recordCoverage(page);

    await page.reload();
    assert.equal(await mode.inputValue(), 'sandbox');
    assert.equal(await coins(page), '185');
    await mode.selectOption('classic');
    assert.equal(await coins(page), String(classic.coins));
    assert.equal((await stored(page, 'classic')).harvested, 1);

    await mode.selectOption('sandbox');
    await page.locator('#reset-button').click();
    await page.getByRole('button', { name: 'Start over', exact: true }).click();
    assert.equal(await coins(page), startingCoins);
    assert.equal((await stored(page, 'sandbox')).tiles[0].kind, 'grass');
    await mode.selectOption('classic');
    assert.equal(await coins(page), String(classic.coins));
    assert.equal((await stored(page, 'classic')).tiles[52].kind, 'fallow');
  });
});

test('unreadable saves fall back and unwritable saves warn without blocking play', async () => {
  for (const failure of ['read', 'write']) {
    await withFarm(async (page) => {
      await page.addInitScript((operation) => {
        const fail = () => {
          throw new DOMException('Simulated storage failure', 'SecurityError');
        };
        Storage.prototype[operation === 'read' ? 'getItem' : 'setItem'] = fail;
        if (operation === 'read') {
          localStorage.setItem('sprout-and-soil.mode', 'sandbox');
        }
      }, failure);
      const expectedStatus = failure === 'write' ? /Save unavailable/ : /Saved on this device/;
      await page.goto(baseURL);
      assert.equal(await page.getByLabel('Farm clock').inputValue(), 'classic');
      assert.equal(await coins(page), startingCoins);
      assert.match(await page.locator('#save-status').innerText(), expectedStatus);
      await usePlot(page, 52);
      assert.ok(Number(await coins(page)) > Number(startingCoins));
      assert.match(await page.locator('#save-status').innerText(), expectedStatus);
      await recordCoverage(page);
      await page.reload();
      assert.equal(await coins(page), startingCoins);
    });
  }
});

test('a malformed saved farm falls back to a fresh playable farm', async () => {
  await withFarm(async (page) => {
    await page.addInitScript((key) => localStorage.setItem(key, '{broken'), storageKey('classic'));
    await page.goto(baseURL);
    assert.equal(await coins(page), startingCoins);
    assert.match(await page.locator('#save-status').innerText(), /Saved on this device/);
    const replacement = await stored(page, 'classic');
    assert.equal(replacement.mode, 'classic');
    assert.equal(replacement.tiles.length, 144);
  });
});

test('planting through the accessible plot list updates the farm goals', async () => {
  await withFarm(async (page) => {
    await page.goto(baseURL);
    if (process.env.SPROUT_COVERAGE_COUNTERS) {
      const canvas = page.locator('#farm-canvas canvas');
      await canvas.waitFor();
      assert.equal(await canvas.evaluate((element) => Boolean(element.getContext('webgl2'))), true);
    }
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await page.getByRole('button', { name: 'Zoom out' }).click();
    await usePlot(page, 52);
    await page.locator('[data-tool="plow"]').click();
    await usePlot(page, 52);
    await page.locator('[data-product="strawberry"]').click();
    await usePlot(page, 52);
    assert.equal((await stored(page, 'classic')).tiles[52].crop, 'strawberry');
    assert.equal(await page.locator('#goal-plant.complete').count(), 1);
  });
});

test('market prevents locked purchases, moves decorations, and supports cancelling a move', async () => {
  await withFarm(async (page) => {
    await page.goto(baseURL);
    await page.getByRole('tab', { name: 'Trees & farm' }).click();
    const product = (id) => page.locator(`[data-product="${id}"]`);
    assert.equal(await product('chicken').getAttribute('aria-disabled'), 'true');
    // The shop deliberately uses aria-disabled, with an explanatory toast on click.
    await product('chicken').click({ force: true });
    assert.match(await page.locator('#toast').innerText(), /level 4/);
    assert.equal(await coins(page), startingCoins);
    await product('hay').click();
    await usePlot(page, 0);
    assert.equal(await coins(page), '100');
    assert.equal((await stored(page, 'classic')).tiles[0].item, 'hay');

    await page.keyboard.press('m');
    await usePlot(page, 1);
    assert.match(await page.locator('#toast').innerText(), /decoration to move/);
    await usePlot(page, 0);
    assert.match(await page.locator('#tool-hint').innerText(), /free grass square/);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('[data-tool="harvest"]').getAttribute('aria-pressed'), 'true');
    await page.keyboard.press('m');
    await usePlot(page, 0);
    await usePlot(page, 1);
    const { tiles } = await stored(page, 'classic');
    assert.equal(tiles[0].kind, 'grass');
    assert.equal(tiles[1].item, 'hay');
    assert.equal(await coins(page), '100');
  });
});

test('a saved mature farm renders distinct crop and animal states and resizes cleanly', async () => {
  await withFarm(async (page) => {
    const time = Date.parse('2026-01-01T12:00:00Z');
    const farm = newFarm('classic', time);
    farm.xp = 1800;
    for (const [i, crop, age] of [
      [1, 'wheat', 1], [2, 'wheat', 70], [3, 'rice', 24],
      [4, 'pumpkin', 8], [5, 'soybean', 24], [6, 'strawberry', 3], [12, 'pumpkin', 16],
    ]) {
      farm.tiles[i] = { kind: 'crop', crop, planted: time - age * HOUR };
    }
    for (const [i, item, age] of [
      [7, 'apple', 72], [8, 'apple', 1], [9, 'chicken', 24],
      [10, 'chicken', 1], [11, 'fence', 1],
    ]) {
      farm.tiles[i] = { kind: 'item', item, collected: time - age * HOUR };
    }
    await page.addInitScript(({ key, farm }) => localStorage.setItem(key, JSON.stringify(farm)), {
      key: storageKey('classic'), farm,
    });
    await page.goto(baseURL);
    assert.match(await page.locator('#xp-label').innerText(), /level 10 cap/);
    await page.keyboard.press('i');
    await usePlot(page, 3);
    assert.match(await page.locator('#tile-info').innerText(), /withered[\s\S]*No harvest left/);
    await usePlot(page, 7);
    assert.match(await page.locator('#tile-info').innerText(), /ready to collect[\s\S]*Collect 28 coins/);
    await usePlot(page, 10);
    assert.match(await page.locator('#tile-info').innerText(), /Chicken[\s\S]*Ready in/);
    await page.keyboard.press('h');
    await usePlot(page, 9);
    assert.equal(await coins(page), '208');
    assert.equal((await stored(page, 'classic')).tiles[9].collected, time);
    assert.match(await page.locator('#tile-info').innerText(), /Ready in/);

    const canvas = page.locator('#farm-canvas canvas');
    if (await canvas.count()) {
      const width = await canvas.evaluate((element) => element.width);
      await page.setViewportSize({ width: 400, height: 900 });
      await page.waitForFunction((oldWidth) => {
        const element = document.querySelector('#farm-canvas canvas');
        return element.width > 0 && element.width < oldWidth &&
          element.width === Math.floor(element.clientWidth * devicePixelRatio);
      }, width);
    }
  });
});

test('WebGL unavailability leaves the accessible plot list playable', async () => {
  await withFarm(async (page) => {
    await page.addInitScript(() => {
      const real = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
        if (kind === 'webgl2' || kind === 'webgl' || kind === 'experimental-webgl') return null;
        return real.call(this, kind, ...args);
      };
    });
    await page.goto(baseURL);
    assert.equal(await page.locator('#farm-canvas canvas').count(), 0);
    assert.equal(await page.getByRole('button', { name: 'Toggle accessible plot list' }).getAttribute('aria-pressed'), 'true');
    assert.match(await page.locator('#toast').innerText(), /3D is unavailable/);
    await usePlot(page, 52);
    assert.equal(await coins(page), '235');
  });
});

test('another tab updates the active farm, without switching the local mode', async () => {
  await withFarm(async (page) => {
    await page.goto(baseURL);
    const second = await page.context().newPage();
    try {
      await second.clock.setFixedTime(new Date('2026-01-01T12:00:00Z'));
      await second.goto(baseURL);
      await usePlot(second, 52);
      await page.waitForFunction(() => document.querySelector('#coins').textContent === '235');
      assert.match(await page.locator('#toast').innerText(), /updated from another tab/);
      await second.getByLabel('Farm clock').selectOption('sandbox');
      await usePlot(second, 53);
      assert.equal(await coins(page), '235');
      assert.equal(await page.getByLabel('Farm clock').inputValue(), 'classic');
      await recordCoverage(second);
    } finally {
      await second.close();
    }
  });
});

test('farm shortcuts stay scoped to the board; dialogs and chimes follow player actions', async () => {
  await withFarm(async (page) => {
    await page.addInitScript(() => {
      localStorage.setItem('sprout-and-soil.mode', 'old-clock-name');
      window.notesPlayed = [];
      window.closedAudio = 0;
      window.AudioContext = class {
        currentTime = 1;
        destination = {};
        createOscillator() {
          return { frequency: {}, connect() {}, start() { window.notesPlayed.push(this.frequency.value); }, stop() {} };
        }
        createGain() {
          return { gain: { setValueAtTime(){}, linearRampToValueAtTime(){}, exponentialRampToValueAtTime(){} }, connect(){} };
        }
        close() { window.closedAudio++; }
      };
    });
    await page.goto(baseURL);
    assert.equal(await page.getByLabel('Farm clock').inputValue(), 'classic');
    const modal = page.getByRole('dialog');
    await page.getByRole('button', { name: 'How to play' }).click();
    assert.match(await modal.innerText(), /A small guide/);
    const guideRect = await modal.boundingBox();
    await modal.dispatchEvent('click', {
      clientX: guideRect.x + guideRect.width / 2,
      clientY: guideRect.y + guideRect.height / 2,
    });
    assert.equal(await modal.isVisible(), true);
    await page.keyboard.press('p');
    assert.equal(await page.locator('[data-tool="harvest"]').getAttribute('aria-pressed'), 'true');
    await page.mouse.click(3, 3);
    assert.equal(await modal.isVisible(), false);
    await page.locator('#research-button').click();
    assert.match(await modal.innerText(), /Historical rules/);
    await page.getByRole('button', { name: 'Close dialog' }).click();
    await page.locator('#reset-button').click();
    await page.getByRole('button', { name: 'Keep my farm' }).click();
    await page.getByLabel('Farm clock').focus();
    await page.keyboard.press('p');
    assert.equal(await page.locator('[data-tool="harvest"]').getAttribute('aria-pressed'), 'true');
    await page.getByRole('button', { name: 'Enable sound' }).click();
    await usePlot(page, 0);
    await usePlot(page, 52);
    assert.deepEqual(await page.evaluate(() => window.notesPlayed), [392,523.25,220,196,392,523.25]);
    await page.waitForFunction(() => window.closedAudio === 3);
    await page.getByRole('button', { name: 'Disable sound' }).click();
    assert.equal(await page.getByRole('button', { name: 'Enable sound' }).getAttribute('aria-pressed'), 'false');
    assert.match(await page.locator('#tile-info').innerText(), /Harvested ground/);
    await page.getByRole('tab', {name:'Trees & farm'}).click();
    await page.locator('[data-product="hay"]').click();
    await page.locator('[data-tool="plant"]').click();
    assert.match(await page.locator('#tool-hint').innerText(), /Strawberries/);
    await page.locator('[data-product="hay"]').click();
    await page.keyboard.press('s');
    assert.match(await page.locator('#tool-hint').innerText(), /Strawberries/);
    await page.keyboard.press('m');
    await usePlot(page, 0);
    assert.match(await page.locator('#toast').innerText(), /Choose a tree, animal, or decoration/);
    await page.locator('#zoom-in').click();
    await page.locator('#zoom-out').click();
    const canvas = page.locator('#farm-canvas canvas');
    const surface = await canvas.boundingBox();
    await page.mouse.move(surface.x + surface.width / 2, surface.y + surface.height / 2);
    await page.mouse.move(surface.x + 4, surface.y + 4);
    await page.mouse.move(3, 3);
  });
});

test('the WebGL canvas distinguishes clicks from drags and renders when shown again', async () => {
  await withFarm(async (page) => {
    await page.goto(baseURL);
    const result = await page.evaluate(async () => {
      const { FarmScene } = await import('./src/scene.js');
      const container = document.createElement('section');
      Object.assign(container.style, { position: 'fixed', top: '0', left: '0', width:'480px', height:'360px' });
      document.body.append(container);
      const selections = [], hover = [];
      const view = new FarmScene(container, i => selections.push(i), i => hover.push(i));
      const canvas = container.querySelector('canvas');
      try {
        const fire = (type, x, y) => canvas.dispatchEvent(new PointerEvent(type, { clientX:x, clientY:y, bubbles:true }));
        fire('pointermove', 240, 180);
        fire('pointermove', 240, 180);
        fire('pointerup', 240, 180); // no preceding press
        fire('pointerdown', 240, 180);
        fire('pointerup', 290, 180); // deliberate drag
        fire('pointerdown', 0, 0);
        fire('pointerup', 0, 0); // empty corner
        fire('pointerdown', 240, 180);
        fire('pointerup', 240, 180);
        fire('pointermove', 0, 0);
        fire('pointerleave', 0, 0);
        container.style.display = 'none';
        const original = canvas.width;
        view.resize();
        const whileHidden = canvas.width;
        container.style.display = 'block';
        container.style.width = '300px';
        view.resize();
        return { selections, hover, original, whileHidden, shown: canvas.width };
      } finally {
        view.destroy();
        container.remove();
      }
    });
    assert.equal(result.selections.length, 1);
    assert.ok(Number.isInteger(result.selections[0]));
    assert.deepEqual(result.hover, [result.selections[0], undefined, undefined]);
    assert.equal(result.original, result.whileHidden);
    assert.ok(result.shown < result.original && result.shown > 0);
  });
});
