// Keep the public tunnel tied to this instance, never to the Visual Studio host.
const { spawn, spawnSync, execFileSync } = require('node:child_process');
const path = require('node:path');
const { createInterface } = require('node:readline');
const { setTimeout: wait } = require('node:timers/promises');

const admin = 'http://127.0.0.1:5196';
const publicSite = 'http://127.0.0.1:5197';
const share = process.argv.includes('--manager');
const managerSite = 'http://127.0.0.1:5198';
const privateRoutes = ['/admin', '/admin/login', '/admin/api/state', '/preview/', '/health/live', '/health/ready'];
const data = path.join(process.env.LOCALAPPDATA, 'Pejvak', 'Mvp');
const project = path.join(__dirname, 'src', 'Pejvak.Web');
let web, signIn, tunnel, stopping = false;

function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  signIn?.kill();
  tunnel?.kill();
  web?.kill();
}
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
process.on('SIGHUP', () => stop(0));

async function checkVisitors(origin, signal) {
  const options = {redirect: 'manual', signal};
  const home = await fetch(origin + '/', options);
  if (home.status !== 200 || !(await home.text()).includes('/cms/public.js')) {
    throw Error(`Pejvak homepage unavailable (HTTP ${home.status})`);
  }
  for (const route of privateRoutes) {
    const response = await fetch(origin + route, options);
    if (response.status !== 404) {
      console.error(`Expected 404 for ${route}, got ${response.status}`);
      return false;
    }
  }
  return true;
}

async function checkManager(origin, signal) {
  const options = {redirect: 'manual', signal};
  const login = await fetch(origin + '/admin/login', options);
  if (login.status !== 200 || !(await login.text()).includes('value="manager"')) return false;
  for (const [route, expected] of [['/admin', 302], ['/preview/', 302], ['/admin/api/state', 401], ['/health/ready', 404]]) {
    const r = await fetch(origin + route, options);
    if (r.status !== expected || (expected === 302 && !r.headers.get('location')?.endsWith('/admin/login'))) return false;
  }
  return true;
}

async function verifyTunnel(url, managerUrl) {
  // Cloudflare can allocate a hostname before it can serve the site.
  for (let attempt = 0; attempt < 5 && !stopping && tunnel.exitCode === null; attempt++) {
    try {
      if (!await checkVisitors(url, AbortSignal.timeout(15000))) break;
      if (managerUrl && !await checkManager(managerUrl, AbortSignal.timeout(15000))) break;
      if (!stopping && tunnel.exitCode === null) {
        console.log('Public website: ' + url + '/');
        if (managerUrl) console.log(`Manager: ${managerUrl}/admin\nDrafts: ${managerUrl}/preview/\nOwner only: sign in locally, then open ${admin}/admin/manager-access for the temporary password.`);
      }
      return;
    } catch (error) {
      console.error('Public check: ' + (error.cause?.code || error.message));
    }
    await wait(5000);
  }
  if (!stopping && tunnel.exitCode === null) {
    console.error('Could not verify public access. Closing the tunnel.');
    tunnel.kill();
  }
}

async function signedIn(client) {
  const result = spawnSync(client, ['user', 'show'], { encoding: 'utf8', timeout: 10000 });
  if (result.error || result.status !== 0) {
    console.error('Cannot check Dev Tunnels sign-in. Check ' + client);
    return false;
  }
  if (/^\s*(logged in as|signed in as)\b/im.test(result.stdout + '\n' + result.stderr)) return true;
  if (!process.argv.includes('--sign-in') || !process.stdout.isTTY) return false;
  console.log('Local links are ready. Microsoft sign-in is only for remote sharing.');
  signIn = spawn(client, ['user', 'login', '--use-device-code-auth'], {stdio: 'inherit'});
  return new Promise(resolve => {
    signIn.on('error', () => resolve(false));
    signIn.on('close', code => resolve(code === 0));
  });
}

async function start() {
  for (const url of share ? [admin, publicSite, managerSite] : [admin, publicSite]) {
    if (await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(1500) }).then(() => true, () => false)) {
      throw Error(`${url} is already in use. Stop the existing PC preview before starting another.`);
    }
  }
  execFileSync('dotnet', ['build', project, '-c', 'PcPreview', '-p:Optimize=true', '--no-restore'], {cwd: __dirname, stdio: 'inherit'});
  web = spawn('dotnet', ['bin/PcPreview/net10.0/Pejvak.Web.dll', '--environment=Development', '--PcPreview=true',
    `--ShareManager=${share}`, `--DataRoot=${data}`, '--ConnectionStrings:Site=', '--TrustedProxy=', '--Logging:LogLevel:Default=Warning',
    '--Logging:LogLevel:Microsoft.Hosting.Lifetime=Information'], {cwd: project, stdio: ['ignore', 'pipe', 'inherit']});
  web.on('exit', () => { if (!stopping) { console.error('Pejvak stopped.'); stop(1); } });
  let listening = false;
  createInterface({input: web.stdout}).on('line', line => {
    if (line.includes('Now listening on: ' + (share ? managerSite : publicSite))) listening = true;
  });
  for (let i = 0; !listening && !stopping && i < 120; i++) await wait(250);
  if (stopping) return;
  if (!listening || !(await fetch(admin + '/health/ready')).ok || !(await checkVisitors(publicSite, AbortSignal.timeout(10000)))) {
    throw Error('Site not ready. No tunnel opened.');
  }
  console.log(`\nWebsite on this PC: ${admin}/\nAdmin on this PC: ${admin}/admin\nDrafts on this PC: ${admin}/preview/`);
  const login = await fetch(admin + '/admin/login');
  if (!login.ok || (await login.text()).includes('Manage User Secrets')) throw Error('Set Admin:Password in Pejvak.Web user secrets and restart.');
  if (share && !await checkManager(managerSite, AbortSignal.timeout(10000))) throw Error('Manager checks failed. No tunnel opened.');
  console.log('Keep this window open. Press Ctrl+C to stop.');
  const client = path.join(process.env.LOCALAPPDATA, 'Pejvak', share ? 'devtunnel.exe' : 'cloudflared.exe');
  if (share && !await signedIn(client)) {
    if (!stopping) console.error('Local site is running. Remote sharing is off. To retry, press Ctrl+C and reopen Share-Pejvak.cmd.');
    return;
  }
  if (stopping) return;
  const args = share ? ['host', '-p', '5197', '-p', '5198', '--protocol', 'http', '--allow-anonymous', '--expiration', '8h']
    : ['tunnel', '--no-autoupdate', '--protocol', 'http2', '--url', publicSite];
  tunnel = spawn(client, args, {stdio: ['ignore', 'pipe', 'pipe']});
  let url, managerUrl, checking = false;
  const registration = setTimeout(() => {
    console.error('Tunnel did not connect within 90 seconds.' + (share ? ' Check your Microsoft Dev Tunnels sign-in.' : ''));
    tunnel.kill();
  }, 90000);
  for (const input of [tunnel.stdout, tunnel.stderr]) {
    createInterface({input}).on('line', line => {
      if (share) {
        for (const [address, port] of line.matchAll(/https:\/\/[a-z0-9-]+-(519[78])(?:\.[a-z0-9-]+)?\.devtunnels\.ms(?=\/|\s|$)/gi)) {
          if (port === '5197') url = address;
          else managerUrl = address;
        }
      } else {
        url ||= line.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com(?=\s|$)/)?.[0];
        if (line.includes('Connection terminated')) console.warn('Cloudflare disconnected. Waiting for reconnection...');
      }
      if (url && !checking && (share ? managerUrl : line.includes('Registered tunnel connection'))) {
        clearTimeout(registration);
        checking = true;
        verifyTunnel(url, managerUrl).finally(() => { if (!share) checking = false; });
      }
    });
  }
  tunnel.on('error', () => console.error('Cannot start tunnel. Check ' + client));
  tunnel.on('close', () => {
    clearTimeout(registration);
    if (!stopping) console.error('Public tunnel offline. Local site remains available. Press Ctrl+C before retrying.');
  });
}
start().catch(error => { console.error(error.message); stop(1); });
