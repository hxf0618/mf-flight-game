// Takes the game's screenshots with a headless Chromium over the DevTools protocol:
// serves game/ on a local port, opens each ?shot= pose from shots.json, waits until the
// game says the frame is drawn, and saves exactly what the browser shows (PNG, then the
// JPEG the dossier uses is encoded by the browser too).
// Usage: node tools/shoot.mjs <path to chrome> [--only name]
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { createReadStream, statSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('..', import.meta.url));
const root = resolve(join(here, 'game'));
const chrome = process.argv[2];
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;
const quality = process.argv.includes('--quality') ? Number(process.argv[process.argv.indexOf('--quality') + 1]) : 82;
const shots = JSON.parse(readFileSync(join(here, 'shots.json'), 'utf8'));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const server = createServer((req, res) => {
  let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path.endsWith('/')) path += 'index.html';
  const file = resolve(join(root, path));
  if (!file.startsWith(root + sep)) return res.writeHead(403).end();
  try {
    statSync(file);
  } catch {
    return res.writeHead(404).end();
  }
  res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;

const devPort = 9300 + Math.floor(Math.random() * 400);
const browser = spawn(chrome, [
  '--headless=new', '--no-sandbox', '--hide-scrollbars', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
  `--remote-debugging-port=${devPort}`, '--window-size=1280,720', 'about:blank',
], { stdio: 'ignore' });

let target;
for (let i = 0; i < 50 && !target; i++) {
  await sleep(200);
  try {
    const list = await (await fetch(`http://127.0.0.1:${devPort}/json/list`)).json();
    target = list.find((t) => t.type === 'page');
  } catch {}
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0;
const pending = new Map();
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
  } else if (msg.method === 'Runtime.exceptionThrown') {
    console.log('page error:', msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text);
  } else if (msg.method === 'Runtime.consoleAPICalled') {
    console.log('console:', msg.params.args.map((a) => a.value ?? a.description).join(' '));
  }
});
const send = (method, params = {}) => new Promise((r) => {
  const n = ++id;
  pending.set(n, r);
  ws.send(JSON.stringify({ id: n, method, params }));
});

await send('Runtime.enable');
await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
mkdirSync(join(here, 'screenshots'), { recursive: true });
for (const shot of shots) {
  if (only && !shot.name.includes(only)) continue;
  await send('Page.navigate', { url: `http://127.0.0.1:${port}/${shot.query}` });
  let ready = false;
  for (let i = 0; i < 300 && !ready; i++) {
    await sleep(200);
    const r = await send('Runtime.evaluate', { expression: 'window.__shotReady === true', returnByValue: true });
    ready = r.result?.result?.value === true;
  }
  await sleep(800);
  const format = shot.name.endsWith('.png') ? 'png' : 'jpeg';
  const r = await send('Page.captureScreenshot', { format, quality: format === 'jpeg' ? quality : undefined });
  const bytes = Buffer.from(r.result.data, 'base64');
  writeFileSync(join(here, 'screenshots', shot.name), bytes);
  console.log(shot.name, ready ? 'ready' : 'NOT READY', bytes.length, 'bytes');
}
ws.close();
browser.kill();
server.close();
