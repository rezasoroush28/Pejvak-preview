// Start an isolated test host. No tunnel or changes to the real MVP data.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const path = require('node:path');
const { setTimeout: wait } = require('node:timers/promises');
const { chromium } = require('playwright');

async function test() {
  const admin = 'http://127.0.0.1:5196', site = 'http://127.0.0.1:5197';
  const manager = 'http://127.0.0.1:5198';
  const sharing = process.argv.includes('--manager');
  const data = path.join(require('node:os').tmpdir(), 'kilo', 'pc-test-' + randomUUID());
  const password = randomUUID();
  const server = spawn('dotnet', ['src/Pejvak.Web/bin/PcPreview/net10.0/Pejvak.Web.dll', '--environment=Development',
    '--PcPreview=true', `--ShareManager=${sharing}`, '--ConnectionStrings:Site=', `--DataRoot=${data}`, '--Editor:Password=', '--Logging:LogLevel:Default=Warning',
    '--Logging:LogLevel:Microsoft.Hosting.Lifetime=Information'], {env: {...process.env, Admin__Password: password}});
  let browser;
  try {
    let started = false;
    server.stdout.on('data', data => { if (data.toString().includes('Now listening on: ' + (sharing ? manager : site))) started = true; });
    for (let i = 0; !started && server.exitCode === null && i < 100; i++) await wait(200);
    assert(started, 'Disposable test host did not start; check that the PC preview is stopped');
    browser = await chromium.launch({channel: 'chrome'});
    let page = await browser.newPage({baseURL: admin});
    page.setDefaultTimeout(8000);
    await page.goto('/admin/login');
    await page.fill('[name=password]', password);
    await page.click('form button');
    await page.waitForSelector('#editor h1');
    const read = async url => {
      const response = await page.request.get(url);
      assert.equal(response.status(), 200, url);
      return response.text();
    };
    for (const route of ['/admin', '/admin/login', '/admin/api/state', '/admin/manager-access', '/preview/', '/health/live', '/health/ready']) {
      assert.equal((await page.request.get(site + route, {maxRedirects: 0})).status(), 404, route);
    }
    assert.equal((await page.request.post(site + '/admin/api/save')).status(), 404);
    if (sharing) {
      const temporary = (await read('/admin/manager-access')).match(/Temporary password: (\w+)/)?.[1];
      assert(temporary && temporary !== password);
      page = await browser.newPage({baseURL: manager});
      page.setDefaultTimeout(8000);
      assert.equal((await page.request.get('/admin/api/state')).status(), 401);
      assert.equal((await page.request.get('/preview/', {maxRedirects: 0})).status(), 302);
      assert.equal((await page.request.get('/health/ready')).status(), 404);
      await page.goto('/admin');
      assert.equal(await page.inputValue('[name=username]'), 'manager');
      await page.fill('[name=username]', 'admin');
      await page.fill('[name=password]', password);
      await page.click('form button');
      await page.waitForURL('**/admin/login?retry');
      await page.fill('[name=password]', temporary);
      await page.click('form button');
      await page.waitForSelector('#editor h1');
      assert.equal((await page.request.get('/admin/manager-access')).status(), 403);
      for (const path of ['media', 'lesson-video']) assert.equal((await page.request.post('/admin/api/' + path)).status(), 403);
      assert.equal((await page.request.post('/admin/api/publish', {data: {version: 1}})).status(), 400);
      const cookies = await page.context().cookies();
      assert(cookies.some(c => c.name === 'Pejvak.Staff' && c.secure && c.httpOnly && c.sameSite === 'Strict'));
    } else {
      assert.equal((await page.request.get('/admin/manager-access')).status(), 404);
    }
    const state = JSON.parse(await read('/admin/api/state'));
    assert(state.canPublish && state.canUpload === !sharing);
    const marker = 'Connected PC preview';
    state.site.brand.slogan = marker;
    const post = async (action, revision) => {
      const response = await page.request.post('/admin/api/' + action, {
        headers: {'X-CSRF': revision.token}, data: {version: revision.version, site: revision.site}
      });
      assert.equal(response.status(), 200, action);
      return response.json();
    };
    const draft = await post('save', state);
    assert((await read('/preview/')).includes(marker));
    assert(!(await read(site)).includes(marker));
    const published = await post('publish', draft);
    assert.equal(published.history[0].actor, sharing ? 'manager' : 'admin');
    assert((await read(site)).includes(marker));
    console.log('PASS: local admin, private draft, public isolation and published change on the visitor listener');
  } finally {
    server.kill();
    await browser?.close();
  }
}
test().catch(error => {console.error(error); process.exitCode = 1;});
