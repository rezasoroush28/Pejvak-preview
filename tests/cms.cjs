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
  for (const path of ['/health/live', '/health/ready', '/assets/03-violet.svg', '/assets/Vazirmatn-Regular.woff2', '/assets/piano.jpg',
    '/families.css', '/assets/families/pluck-art.svg', '/assets/mini/6.svg']) await get(path);
  const admin = await login('admin', ADMIN_PASSWORD);
  const editor = await login('editor', EDITOR_PASSWORD);
  const state = async tab => (await get('/admin/api/state', 200, tab.request)).json();
  const original = await state(admin);
  assert.equal(original.version, 1, 'Test requires an unused database');
  assert.equal(original.site.pages.length, 21);
  assert.equal(original.site.pages.filter(p => p.kind === 'lesson').length, 4);
  assert.equal(original.site.brand.height, 78);
  assert.equal(original.site.brand.hero, 'musical');
  const courseIndex = original.site.sections.findIndex(s => s.kind === 'courses');
  const coursesPath = `sections.${courseIndex}`;
  const families = original.site.sections[courseIndex].families;
  assert.deepEqual(families, original.templateDefaults.families);
  assert.deepEqual(families.map(family => family.courses.length), [8, 1, 4, 5, 2]);
  assert.equal(original.site.brand.footerPhone, original.templateDefaults.brand.footerPhone);
  assert(original.site.sections.length >= 7 && original.site.buttons.length && original.site.menu.length);
  assert.equal(await editor.locator('[data-action=publish]').count(), 0);
  const post = async (action, data, status = 200, tab = admin, csrf = true) => {
    const headers = csrf ? { 'X-CSRF': (await state(tab)).token } : {};
    const response = await tab.request.post('/admin/api/' + action, { headers, ...(['media','lesson-video'].includes(action) ? { multipart: data } : { data }) });
    assert.equal(response.status(), status, `${action}: ${response.status()} ${response.ok() ? '' : (await response.text()).slice(0, 300)}`);
    if (response.ok()) return response.json();
  };
  await post('publish', { version: 1 }, 400, admin, false);
  await post('publish', { version: 1 }, 403, editor);
  await post('media', {}, 403, editor);
  await post('lesson-video', {}, 403, editor);
  await get('/admin/api/lesson-examples', 401);
  assert.equal((await (await get('/admin/api/lesson-examples', 200, admin.request)).json()).pages.length, 7);
  const invalid = structuredClone(original.site);
  invalid.pages.find(p => p.id === 'setar-echo').lesson.mode = 'chord';
  await post('save', { version: 1, site: invalid }, 422);
  const badPhone = structuredClone(original.site);
  badPhone.brand.footerPhone = '021abc';
  await post('save', { version: 1, site: badPhone }, 422);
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
        await admin.click('.modes a[href="#free-lessons"]');
        assert.equal(await admin.locator('#free-lessons a:visible').count(), 3);
        assert.equal(await admin.locator('#class-list:visible').count(), 0);
        await admin.click('.modes a:first-child');
        assert.equal(await admin.locator('#class-list details.family').count(), 5);
        await admin.locator('#class-list details summary').first().press('Enter');
        assert.equal(await admin.locator('#class-list .family[open] li').count(), 8);
        await admin.click('#all-families');
        assert.equal(await admin.locator('#class-list .family[open] li').count(), 20);
        assert.equal(await admin.locator('#class-list .play-link:visible').count(), 3);
        assert(await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `open families overflow at ${width}`);
        await admin.click('#all-families');
        assert.equal(await admin.locator('#class-list .family[open]').count(), 0);
      } else if (path === '/magazine/') assert.equal(await admin.locator('.story-grid li').count(), 12);
      else if (path.startsWith('/instruments/')) {
        const keys = admin.frameLocator('iframe.cms-studio').locator('button[data-note]');
        await keys.first().click();
        assert.equal(await keys.count(), path.includes('piano') ? 13 : 6);
      }
    }
    for (const path of ['/instruments/setar/', '/magazine/setar/koron/', '/lessons/guitar/jazireh/', '/lessons/piano/ghoroub/', '/lessons/setar/echo/']) {
      await admin.goto(path);
      await admin.evaluate(() => document.fonts.ready);
      assert(await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${path} overflows at ${width}`);
      assert.equal(await admin.locator('h1').count(), 1);
      if (!path.startsWith('/magazine')) await admin.waitForSelector('.pv-practice button');
      if (path === '/instruments/setar/') {
        assert.equal(await admin.locator('.pv-wire').count(), 4);
        assert.equal(await admin.locator('.pv-frets button').count(), 10);
        await admin.click('.pv-mute');
        await admin.click('.pv-guide');
        await admin.keyboard.press('1');
        await admin.keyboard.press('f');
        assert.equal(await admin.locator('.pv-past').count(), 1, 'Repeating the held note must not play the next target');
        assert.equal(await admin.locator('.pv-frets .pv-target').getAttribute('data-token'), 'D4');
        await admin.click('[data-token="D4"]');
        assert.equal(await admin.locator('.pv-past').count(), 2);
        await admin.click('.pv-reset');
        assert.equal(await admin.locator('.pv-past').count(), 0);
      }
      if (path.startsWith('/lessons')) {
        const json = JSON.parse(await admin.locator('script[type="application/ld+json"]').textContent());
        assert.equal(json['@type'], 'LearningResource');
        assert.equal(await admin.locator('.study-link').first().getAttribute('href'), `/instruments/${path.split('/')[2]}/`);
      }
    }
    await admin.goto('/admin');
  }
  assert.deepEqual(errors, []);
  console.log('PASS: roles, assets, 23 public and preview routes, responsive CMS, lessons, magazine and instruments');

  await nav(editor, 'brand');
  await editor.fill('[data-field="brand.slogan"]', 'Draft only');
  await editor.fill('[data-field="brand.footerPhone"]', '+۹۸ ۲۱ ۲۲۰۱ ۱۱۱۱');
  await nav(editor, 'home');
  await editor.click(`[data-action="expand"][data-path="${coursesPath}"]`);
  await editor.locator('.family-editor summary').first().click();
  await editor.fill(`[data-field="${coursesPath}.families.0.title"]`, 'Draft family title');
  await editor.click(`[data-action="visibility"][data-path="${coursesPath}.families.0.courses"][data-index="7"]`);
  await editor.click(`[data-action="move"][data-path="${coursesPath}.families"][data-index="0"][data-to="1"]`);
  await editor.click('[data-action=save]');
  const saved = editor.waitForResponse('**/api/save');
  await editor.click('#yes');
  assert.equal((await saved).status(), 200);
  const currentHome = await (await get('/')).text();
  assert.doesNotMatch(currentHome, /Draft only|Draft family title|tel:\+982122011111/);
  assert.equal((currentHome.match(/href="https:\/\/www\.pezhvakacademy\.com\/Fa\/ClassDetails\//g) || []).length, 20);
  const draftHome = await (await get('/preview/', 200, admin.request)).text();
  assert.match(draftHome, /Draft only/);
  assert.match(draftHome, /Draft family title/);
  assert.equal((draftHome.match(/href="https:\/\/www\.pezhvakacademy\.com\/Fa\/ClassDetails\//g) || []).length, 19);
  const editedFamilies = (await state(editor)).site.sections[courseIndex].families;
  assert.equal(editedFamilies[1].title, 'Draft family title');
  assert.equal(editedFamilies[1].courses[7].visible, false);
  assert.match(draftHome, /tel:\+982122011111/);
  assert.match(draftHome, /tel:\+982122015579/);
  assert.match(draftHome, /href="\/preview\/instruments\/setar\/"/);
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
  site.pages.find(p => p.id === 'lesson-ghoroub').visible = false;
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
  assert.match(home, /Draft family title/);
  assert.match(home, /tel:\+982122011111/);
  assert.doesNotMatch(home, /href="\/instruments\/piano\/"/);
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

  // A silent generated clip exercises real browser decoding without a binary fixture.
  const clip = require('node:child_process').execFileSync(process.env.QA_FFMPEG || 'ffmpeg', [
    '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=teal:s=320x180:d=1', '-an', '-c:v', 'libx264',
    '-movflags', 'frag_keyframe+empty_moov', '-brand', 'isom', '-f', 'mp4', 'pipe:1'
  ]);
  await post('lesson-video', { ...upload, approved: 'true' }, 422);
  const file = { name: 'study.mp4', mimeType: 'video/mp4', buffer: clip };
  await post('lesson-video', { name: 'First', file }, 422);
  const video = await post('lesson-video', { name: 'First', file, approved: 'true' });
  await get(`/media/${video.id}`, 404);
  const lessonSite = restored.site;
  const song = lessonSite.pages.find(p => p.id === 'lesson-jazireh');
  const course = structuredClone(song);
  Object.assign(course, { id: 'demo-video', slug: 'lessons/demo', title: 'QA', lesson: {
    mode: 'video', instrument: 'guitar', steps: [{title:'First',video:video.id},{title:'Second',video:video.id}]
  }});
  lessonSite.pages.push(course);
  song.lesson.course = course.id;
  await post('save', { version: 6, site: lessonSite });
  await get('/lessons/demo/', 404);
  const source = async (path, client, steps = 2) => {
    const response = await get(path, 200, client);
    assert.match(response.headers()['cache-control'], /no-store/);
    const html = await response.text();
    assert(!html.includes(video.id));
    assert.equal((html.match(/<video /g) || []).length, steps);
    return html.match(/src="(\/cms\/play\/[^" ]+)"/)[1];
  };
  const draft = await source('/preview/lessons/demo/', admin.request);
  await get(draft, 200, admin.request);
  await get(draft, 404);
  await post('publish', { version: 7 });
  const published = await source('/lessons/demo/', guest.request);
  await get(published, 404, editor.request);
  assert.deepEqual(await (await get(published)).body(), clip);
  const range = await guest.request.get(published, { headers: { Range: 'bytes=0-63' } });
  assert.equal(range.status(), 206);
  assert.deepEqual(await range.body(), clip.subarray(0,64));
  const viewer = await guest.newPage();
  await viewer.goto('/lessons/demo/');
  await viewer.locator('video').first().evaluate(v => { v.muted = true; return v.play(); });
  await viewer.click('.study-series button');
  assert.equal(await viewer.locator('details[open] summary').textContent(), 'Second');
  await post('restore', { version: 8, source: 1 });
  await get(draft, 404, admin.request);
  await get(published);
  await post('publish', { version: 9 });
  await get(published, 404);
  console.log('PASS: isolated lesson videos, private preview, browser binding, ranges, playback, steps and unpublish');

  const legacy = structuredClone(original.site);
  legacy.pages = legacy.pages.slice(0, 14);
  delete legacy.brand.footerPhone;
  for (const p of legacy.pages) delete p.lesson;
  for (const section of legacy.sections) {
    delete section.lessons;
    delete section.families;
    section.items = section.items.filter(id => id !== 'setar');
  }
  legacy.brand.slogan = 'Keep this value';
  await post('save', { version: 10, site: legacy });
  const legacyPreview = await (await get('/preview/', 200, admin.request)).text();
  assert.match(legacyPreview, /class="worlds instruments"/);
  assert.match(legacyPreview, /tel:\+982122019354/);
  assert.doesNotMatch(legacyPreview, /id="all-families"/);
  await admin.goto('/admin');
  await nav(admin, 'pages');
  await admin.click('[data-action=lesson-examples]');
  await admin.waitForSelector('[data-action=page][data-index="20"]');
  await admin.click('[data-action=lesson-examples]');
  await admin.waitForFunction(() => !document.querySelector('[data-action=lesson-examples]').disabled);
  assert.equal(await admin.locator('[data-action=page]').count(), 21);
  await admin.locator('[data-action=page]').filter({hasText:'پرسش و پاسخ روی سه‌تار'}).click();
  await admin.locator('[data-token=C5]').click();
  await admin.fill('[data-field$=".lesson.hint"]', 'QA hint');
  await admin.click('[data-action=step]');
  await admin.fill('[data-field$="steps.0.title"]', 'Step 1');
  await admin.click('[data-action=lesson-video]');
  await admin.setInputFiles('#lesson-video-form [name=file]', file);
  await admin.fill('#lesson-video-form [name=name]', 'Second upload');
  await admin.check('#lesson-video-form [name=approved]');
  await admin.click('#lesson-video-form [type=submit]');
  await admin.waitForSelector('#lesson-video-form', { state: 'hidden' });
  assert(await admin.inputValue('[data-field$="steps.0.video"]'));
  for (const width of [320,390,1440]) {
    await admin.setViewportSize({width,height:850});
    assert(await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `lesson editor overflows ${width}`);
  }
  assert.equal((await state(admin)).version, 11);
  await nav(admin, 'home');
  await admin.click(`[data-action="expand"][data-path="${coursesPath}"]`);
  await admin.click('[data-action="family-defaults"]');
  await admin.click('#yes');
  assert.equal(await admin.locator('.family-editor').count(), 5);
  await admin.locator('.family-editor summary').first().click();
  for (const width of [320, 390]) {
    await admin.setViewportSize({ width, height: 850 });
    assert(await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `family editor overflows ${width}`);
  }
  assert.equal((await state(admin)).version, 11);
  await admin.click('[data-action=save]');
  const importing = admin.waitForResponse('**/api/save');
  await admin.click('#yes');
  const imported = await (await importing).json();
  assert.equal(imported.site.brand.slogan, legacy.brand.slogan);
  assert.deepEqual(imported.site.sections[courseIndex].families, families);
  assert.equal(imported.publishedVersion, 10);
  assert.match(await (await get('/preview/', 200, admin.request)).text(), /id="all-families"/);
  const edit = imported.site.pages.find(p => p.id === 'setar-echo').lesson;
  assert.equal(edit.sequence.at(-1), 'C5');
  assert.equal(edit.hint, 'QA hint');
  assert.equal(edit.steps[0].title, 'Step 1');
  await source('/preview/lessons/setar/echo/', admin.request, 1);
  assert(imported.site.sections.find(s => s.kind === 'courses').items.includes('setar'));
  await post('restore', {version:12, source:1});
  console.log('PASS: existing site draft import, duplicate guard, edit, save and restore');
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try { await exercise(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
