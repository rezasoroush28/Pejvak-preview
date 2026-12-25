// Run only against a disposable, freshly seeded loopback instance. This test publishes content.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { ADMIN_PASSWORD, EDITOR_PASSWORD, QA_PORT, QA_SCREENSHOTS } = process.env;
assert(ADMIN_PASSWORD && EDITOR_PASSWORD && /^\d+$/.test(QA_PORT), 'Supply both test passwords and QA_PORT');
const baseURL = `http://127.0.0.1:${QA_PORT}`;

async function exercise(browser) {
  const errors = [];
  async function login(username, password) {
    const tab = await browser.newPage({ baseURL, viewport: { width: 1440, height: 950 } });
    tab.setDefaultTimeout(8000);
    tab.on('pageerror', e => errors.push(e.message));
    tab.on('console', m => { if (m.type() === 'error') errors.push(`${m.location().url}: ${m.text()}`); });
    tab.on('response', r => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
    await tab.goto('/admin');
    await tab.fill('[name=username]', username);
    await tab.fill('[name=password]', password);
    await tab.click('form button');
    await tab.waitForSelector('#editor h1');
    return tab;
  }
  const guest = await browser.newContext({ baseURL });
  const get = async (path, status = 200, client = guest.request) => {
    const r = await client.get(path, { maxRedirects: 0 });
    assert.equal(r.status(), status, `${path}: ${r.status()}`);
    return r;
  };
  await get('/admin/api/state', 401);
  await get('/preview/', 302);
  for (const path of ['/health/live', '/health/ready', '/assets/03-violet.svg', '/assets/Vazirmatn-Regular.woff2', '/assets/piano.jpg']) await get(path);
  const admin = await login('admin', ADMIN_PASSWORD);
  const editor = await login('editor', EDITOR_PASSWORD);
  const state = async tab => (await get('/admin/api/state', 200, tab.request)).json();
  const original = await state(admin);
  assert.equal(original.version, 1, 'Test requires an unused database');
  assert.equal(original.site.pages.length, 14);
  assert.equal(original.site.brand.height, 78);
  assert.equal(original.site.brand.hero, 'musical');
  assert(original.site.sections.length >= 7 && original.site.buttons.length && original.site.menu.length);
  assert.equal(await editor.locator('[data-action=publish]').count(), 0);
  const post = async (action, data, status = 200, tab = admin, csrf = true) => {
    const headers = csrf ? { 'X-CSRF': (await state(tab)).token } : {};
    const response = await tab.request.post('/admin/api/' + action, { headers, ...(action === 'media' ? { multipart: data } : { data }) });
    assert.equal(response.status(), status, `${action}: ${response.status()} ${response.ok() ? '' : (await response.text()).slice(0, 300)}`);
    if (response.ok()) return response.json();
  };
  await post('publish', { version: 1 }, 400, admin, false);
  await post('publish', { version: 1 }, 403, editor);
  await post('media', {}, 403, editor);
  await post('save', { version: 1, site: { pages: [null] } }, 422);
  for (const path of ['/', '/magazine/', ...original.site.pages.map(p => `/${p.slug}/`)]) {
    await get(path);
    const preview = await get('/preview' + path, 200, editor.request);
    assert.match(preview.headers()['x-robots-tag'], /noindex/);
  }
  const nav = (tab, view) => tab.click(`#navigation [data-path="${view}"]`);
  for (const width of [1440, 390, 320]) {
    await admin.setViewportSize({ width, height: width === 1440 ? 950 : 844 });
    for (const view of ['home', 'brand', 'pages', 'links', 'media', 'history']) {
      await nav(admin, view);
      await admin.evaluate(() => document.fonts.ready);
      assert(await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${view} overflows at ${width}`);
      if (QA_SCREENSHOTS && width !== 320) await admin.screenshot({ path: `${QA_SCREENSHOTS}/${view}-${width}.jpg`, quality: 90 });
    }
    for (const path of ['/', '/magazine/', '/magazine/piano/start/', '/instruments/guitar/', '/instruments/piano/']) {
      await admin.goto(path);
      assert(await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${path} overflows at ${width}`);
      if (path === '/') {
        const links = await admin.locator('#latest a').evaluateAll(nodes => nodes.map(a => a.getAttribute('href')));
        assert.deepEqual(links, original.site.pages.filter(p => p.kind === 'article').slice(0, 5).map(p => `/${p.slug}/`));
        await admin.click('#open-menu');
        await admin.keyboard.press('Escape');
        await admin.click('#next-story');
        await admin.waitForFunction(() => document.querySelector('#latest').scrollLeft < 0);
      } else if (path === '/magazine/') assert.equal(await admin.locator('.story-grid li').count(), 10);
      else if (path.startsWith('/instruments/')) {
        const keys = admin.frameLocator('iframe.cms-studio').locator('button[data-note]');
        await keys.first().click();
        assert.equal(await keys.count(), path.includes('piano') ? 13 : 6);
      }
    }
    await admin.goto('/admin');
  }
  assert.deepEqual(errors, []);
  console.log('PASS: roles, assets, 16 public and preview routes, responsive CMS, magazine and instruments');

  await nav(editor, 'brand');
  await editor.fill('[data-field="brand.slogan"]', 'Draft only');
  await editor.click('[data-action=save]');
  const saved = editor.waitForResponse('**/api/save');
  await editor.click('#yes');
  assert.equal((await saved).status(), 200);
  assert.doesNotMatch(await (await get('/')).text(), /Draft only/);
  assert.match(await (await get('/preview/', 200, admin.request)).text(), /Draft only/);
  await post('save', { version: 1, site: original.site }, 409);
  const image = await (await get('/assets/piano.jpg')).body();
  const upload = { name: 'Test image', alt: 'Piano', tags: 'qa', file: { name: 'piano.jpg', mimeType: 'image/jpeg', buffer: image } };
  await post('media', upload, 422);
  const library = await post('media', { ...upload, approved: 'true' });
  const url = library.media.find(m => m.name === upload.name).url;
  assert.deepEqual(await (await get(url)).body(), image);
  assert.equal((await guest.request.head(url)).status(), 200);
  assert.equal((await guest.request.get(url, { headers: { Range: 'bytes=0-9' } })).status(), 206);
  const updated = await post('media', { url, name: 'Updated', alt: 'Piano', tags: 'qa' });
  assert(updated.media.some(m => m.url === url && m.name === 'Updated'));

  const site = updated.site;
  site.pages.find(p => p.id === 'piano').visible = false;
  site.pages.push({ id: 'sample', title: 'Sample', slug: 'qa/sample', blocks: [{ kind: 'tool', tool: 'guitar', media: url }] });
  site.menu.unshift({ label: 'Sample', target: 'page:sample' });
  site.brand.hero = 'piano';
  site.sections.reverse();
  await post('save', { site, version: 2 });
  await get('/qa/sample/', 404);
  await post('publish', { version: 3 });
  await get('/instruments/piano/', 404);
  await get('/instruments/piano/index.html', 404);
  const home = await (await get('/index.html')).text();
  assert(home.includes('/qa/sample/') && home.includes('/tools/piano'));
  const detail = await (await get('/qa/sample/')).text();
  assert(detail.includes('/tools/guitar') && detail.includes(url));
  await post('restore', { version: 4, source: 1 });
  await get('/qa/sample/');
  await get('/preview/qa/sample/', 404, admin.request);
  const restored = await post('publish', { version: 5 });
  assert.deepEqual(restored.site, original.site);
  await get('/qa/sample/', 404);
  await get('/instruments/piano/index.html');
  console.log('PASS: draft isolation, conflict, media, publication, visibility, restore and republish');
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try { await exercise(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
