import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

// Two distinct HTTPS origins, both backed by the local build. A cross-origin
// module worker is the main difference between Pages and an embedded editor.
const remote = 'https://converter.test/tex-to-md/';
const host = 'https://host.test/projects/tex-to-md';
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ permissions: ['clipboard-read', 'clipboard-write'] });
  const failures: string[] = [];
  let downloads = 0;
  let interrupt = false;
  page.on('pageerror', error => failures.push(error.message));
  await page.route('**/*', route => {
    const request = route.request();
    const url = request.url();
    if (url === host) return route.fulfill({ contentType: 'text/html', body: '<div id="app"></div>' });
    if (url === 'https://host.test/favicon.ico') return route.fulfill({ status: 204 });
    if (!url.startsWith(remote) || request.method() !== 'GET' || request.postData()) {
      failures.push(request.method() + ' ' + url);
      return route.abort();
    }
    if (url.endsWith('.wasm.xz')) {
      downloads++;
      if (interrupt) return route.abort();
    }
    return route.fulfill({
      path: 'dist/' + (url.slice(remote.length) || 'index.html'),
      headers: { 'Access-Control-Allow-Origin': '*' },
    });
  });

  const source = page.locator('#latex');
  const result = page.locator('#markdown');
  const ready = () => page.getByText('Markdown ready.', { exact: true }).waitFor();
  await page.goto(remote);
  await source.waitFor();
  assert.equal(await page.locator('link[rel="icon"]').getAttribute('href'), './favicon.ico');
  assert.equal(downloads, 0);
  await page.evaluate(() => navigator.clipboard.writeText('\\section{A note}\n$x^2$'));
  await source.press('Control+v');
  await ready();
  assert.equal(await result.inputValue(), '# A note\n\n$x^2$\n');
  await page.locator('#copy').click();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), await result.inputValue());
  await page.locator('#dialect').selectOption('github');
  await ready();
  assert.ok((await result.inputValue()).includes('$`x^2`$'));

  // Invalid TeX should clear stale output without requesting a new engine.
  await source.fill('Incomplete $x');
  await page.locator('#status[data-state="error"]').waitFor();
  assert.equal(await result.inputValue(), '');
  assert.equal(await page.locator('#retry').isVisible(), false);
  assert.ok(await page.locator('#copy').isDisabled());
  assert.ok(await page.locator('#download').isDisabled());

  const file = await page.evaluateHandle(() => {
    const drop = new DataTransfer();
    drop.items.add(new File(['\\section{Dropped}'], 'notes.tex'));
    return drop;
  });
  await page.locator('.drop-zone').dispatchEvent('drop', { dataTransfer: file });
  await file.dispose();
  await ready();
  const pending = page.waitForEvent('download');
  await page.locator('#download').click();
  const download = await pending;
  assert.equal(download.suggestedFilename(), 'notes.md');
  assert.equal(await readFile(await download.path(), 'utf8'), '# Dropped\n');

  await page.locator('#tex-file').setInputFiles({
    name: 'picked.TeX', mimeType: 'text/plain', buffer: Buffer.from('\\section{Résumé}'),
  });
  await ready();
  assert.equal(await result.inputValue(), '# Résumé\n');
  assert.equal(downloads, 1);

  await page.goto(host);
  const unmount = await page.evaluateHandle(async url => {
    const app = document.getElementById('app');
    if (!app) throw new Error('Missing host container.');
    const container: typeof import('../src/remoteEntry.ts') = await import(url);
    await container.init({});
    const factory = await container.get('./Converter');
    return factory().mount(app);
  }, remote + 'remoteEntry.js');
  assert.equal(downloads, 1);
  interrupt = true;
  await source.fill('First edit');
  await page.locator('#retry').waitFor();
  interrupt = false;
  await page.locator('#retry').click();
  await source.fill('\\section{Latest edit}');
  await ready();
  assert.equal(await result.inputValue(), '# Latest edit\n');
  assert.equal(downloads, 3);
  await unmount.evaluate(disconnect => disconnect());
  await unmount.dispose();
  assert.equal(await source.count(), 0);
  assert.deepEqual(failures, []);
  console.log('Standalone and cross-origin editor checks passed.');
} finally {
  await browser.close();
}
