import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { createServer } from 'vite';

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

async function withFarm(run) {
  const context = await browser.newContext({ locale: 'en-US' });
  try {
    await context.route('**/*', (route) =>
      route.request().url().startsWith(baseURL) ? route.continue() : route.abort());
    const page = await context.newPage();
    await page.clock.setFixedTime(new Date('2026-01-01T12:00:00Z'));
    await run(page);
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
