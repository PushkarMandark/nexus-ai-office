#!/usr/bin/env node
/**
 * Nexus UI toolkit: opens a page on a phone, a tablet and a desktop screen and measures what a careful
 * designer would complain about. It uses the Chrome, Edge or Chromium that is already installed.
 *
 *   node nexus-ui.mjs check http://localhost:5173/settings --out design/checks
 *   node nexus-ui.mjs check design/home.html --out design/checks [--dark]
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const SCREENS = [['phone', 390, 844], ['tablet', 820, 1180], ['desktop', 1440, 900]];
const TYPES = { '.html': 'text/html', '.htm': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary' };
const cleanup = [];
const end = async (result) => {
  for (const fn of cleanup.reverse()) await fn();
  console.log(JSON.stringify(result, null, 1));
  process.exit(result.ok ? 0 : 1);
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function findBrowser() {
  const mac = (n) => [`/Applications/${n}.app/Contents/MacOS/${n}`, path.join(os.homedir(), `Applications/${n}.app/Contents/MacOS/${n}`)];
  const win = ['Google\\Chrome\\Application\\chrome.exe', 'Microsoft\\Edge\\Application\\msedge.exe'].flatMap((p) => ['C:\\Program Files', 'C:\\Program Files (x86)'].map((d) => path.join(d, p)));
  const linux = ['google-chrome', 'chromium', 'chromium-browser', 'microsoft-edge'].flatMap((n) => (process.env.PATH || '').split(path.delimiter).map((d) => path.join(d, n)));
  return [process.env.NEXUS_BROWSER, ...mac('Google Chrome'), ...mac('Microsoft Edge'), ...mac('Chromium'), ...(process.platform === 'win32' ? win : linux), process.env.NEXUS_BROWSER_FALLBACK].find((p) => p && fs.existsSync(p));
}

/** Pages with modules do not run from file://, so a file is served from its project on a local port. */
async function serve(file, root) {
  const base = fs.realpathSync(root);
  const server = http.createServer((req, res) => {
    let real = '';
    try {
      real = fs.realpathSync(path.join(base, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
    } catch {
      /* answered below */
    }
    if (!real.startsWith(base + path.sep) || !fs.statSync(real).isFile()) return void res.writeHead(404).end();
    res.writeHead(200, { 'content-type': TYPES[path.extname(real).toLowerCase()] || 'application/octet-stream' });
    fs.createReadStream(real).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  cleanup.push(() => server.close());
  const inside = path.relative(base, fs.realpathSync(file)).split(path.sep).map(encodeURIComponent).join('/');
  return `http://127.0.0.1:${server.address().port}/${inside}`;
}

async function openBrowser() {
  const exe = findBrowser();
  if (!exe) await end({ ok: false, error: 'No Chrome, Edge or Chromium is installed.' });
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-ui-'));
  const child = spawn(exe, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${home}`, '--no-first-run', '--no-default-browser-check', '--mute-audio', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
  let gone = false;
  child.on('exit', () => (gone = true));
  child.on('error', () => (gone = true));
  cleanup.push(async () => {
    child.kill();
    for (let i = 0; i < 40 && !gone; i++) await wait(50);
    fs.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  const portFile = path.join(home, 'DevToolsActivePort');
  for (let i = 0; i < 300 && !gone && !(fs.existsSync(portFile) && fs.readFileSync(portFile, 'utf8').includes('\n')); i++) await wait(100);
  if (gone || !fs.existsSync(portFile)) await end({ ok: false, error: 'The browser could not start here (a sandbox may forbid it).' });
  const port = fs.readFileSync(portFile, 'utf8').split('\n')[0];
  const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((ok, no) => ((socket.onopen = ok), (socket.onerror = () => no(new Error('No connection to the browser.')))));
  const waiting = new Map();
  const listeners = [];
  let next = 1;
  socket.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) {
      const { ok, no } = waiting.get(m.id);
      waiting.delete(m.id);
      m.error ? no(new Error(m.error.message)) : ok(m.result);
    } else for (const l of listeners) l(m.method, m.params);
  };
  return {
    on: (l) => listeners.push(l),
    send: (method, params = {}) => new Promise((ok, no) => {
      waiting.set(next, { ok, no });
      socket.send(JSON.stringify({ id: next++, method, params }));
    }),
  };
}

/** Runs inside the page. */
function inspectPage(screen) {
  const found = [];
  const add = (rule, text) => found.push({ rule, text });
  const name = (el) => {
    const own = (el.getAttribute('aria-label') || el.innerText || el.getAttribute('placeholder') || el.getAttribute('alt') || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    return `<${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : el.classList[0] ? `.${el.classList[0]}` : ''}>${own ? ` “${own}”` : ''}`;
  };
  const seen = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  };
  const all = [...document.body.querySelectorAll('*')].filter(seen).slice(0, 6000);
  const vw = document.documentElement.clientWidth;

  if (!document.body.innerText.trim() && !document.querySelector('canvas,img,svg,video')) add('empty', 'The page is empty.');
  if (document.documentElement.scrollWidth > vw + 1) {
    const wide = all.filter((el) => el.getBoundingClientRect().right > vw + 1 && ![...el.children].some((c) => c.getBoundingClientRect().right > vw + 1));
    add('overflow', `The page is ${document.documentElement.scrollWidth - vw}px wider than the screen${wide[0] ? `, because of ${name(wide[0])}` : ''}.`);
  }

  const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgba = (c) => {
    canvas.clearRect(0, 0, 1, 1);
    canvas.fillStyle = c;
    canvas.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  };
  const light = ([r, g, b]) => [r, g, b].map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  /** The plain colour behind an element, or null when a picture, gradient or see-through layer makes it unknowable. */
  const behind = (el) => {
    for (let e = el; e; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.backgroundImage !== 'none' || Number(s.opacity) < 1 || s.backdropFilter !== 'none' || s.mixBlendMode !== 'normal') return null;
      const c = rgba(s.backgroundColor);
      if (c[3] > 0.98) return c;
      if (c[3] > 0.02 || ['absolute', 'fixed'].includes(s.position)) return null;
    }
    return [255, 255, 255, 1];
  };
  for (const el of all) {
    const text = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join('').trim();
    if (!text || el.closest('[aria-hidden=true],[disabled],[aria-disabled=true]')) continue;
    const s = getComputedStyle(el);
    const px = parseFloat(s.fontSize);
    if (px < 11) add('small text', `${name(el)} is only ${px.toFixed(1)}px high.`);
    const back = behind(el);
    const ink = rgba(s.color);
    if (back && ink[3] > 0.98) {
      const [a, b] = [light(ink), light(back)].sort((p, q) => q - p);
      const ratio = (a + 0.05) / (b + 0.05);
      const need = px >= 24 || (px >= 18.66 && Number(s.fontWeight) >= 700) ? 3 : 4.5;
      if (ratio < need - 0.05) add('contrast', `${name(el)} has a contrast of ${ratio.toFixed(1)}, ${need} is needed.`);
    }
    if (['hidden', 'clip'].includes(s.overflowX) && s.textOverflow !== 'ellipsis' && el.scrollWidth > el.clientWidth + 2) add('cut text', `${name(el)} is cut off at the side.`);
    if (['hidden', 'clip'].includes(s.overflowY) && s.webkitLineClamp === 'none' && el.scrollHeight > el.clientHeight + px * 0.6) add('cut text', `${name(el)} is cut off at the bottom.`);
  }

  for (const el of all.filter((e) => e.matches('button,a[href],input:not([type=hidden]),select,textarea,[role=button],[role=link],[role=tab],[role=checkbox],[role=switch]'))) {
    const r = el.getBoundingClientRect();
    const label = el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.getAttribute('title') || el.innerText?.trim() || el.labels?.length || el.querySelector('img[alt]:not([alt=""]),svg title') || (el.matches('input[type=submit],input[type=button]') && el.value);
    if (!label) add('no name', `${name(el)} has no name for screen readers.`);
    const inText = getComputedStyle(el).display === 'inline' && el.matches('a');
    if (screen === 'phone' && !inText && !el.labels?.length && (r.width < 24 || r.height < 24)) add('small target', `${name(el)} is ${Math.round(r.width)}×${Math.round(r.height)}px, too small for a finger.`);
    const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
    if (x > 0 && y > 0 && x < innerWidth && y < innerHeight) {
      const top = document.elementFromPoint(x, y);
      if (top && !el.contains(top) && !top.contains(el) && ![...(el.labels || [])].some((l) => l.contains(top))) add('covered', `${name(el)} is covered by ${name(top)}.`);
    }
  }
  for (const img of document.images) {
    if (img.complete && !img.naturalWidth && img.currentSrc) add('broken picture', `${img.getAttribute('src').slice(0, 80)} does not load.`);
    else if (!img.hasAttribute('alt')) add('no alt text', `${name(img)} has no alt text.`);
  }
  if (!document.title.trim()) add('page', 'The page has no title.');
  if (!document.documentElement.lang) add('page', 'The page does not say its language (html lang).');
  if (!document.querySelector('meta[name=viewport]')) add('page', 'The viewport meta tag is missing, so phones show a shrunken desktop page.');
  return found;
}

async function check(target, out, root, dark) {
  const isUrl = /^https?:/i.test(target);
  // Local pages only: this is for the team's own work.
  if (isUrl && !['localhost', '127.0.0.1', '[::1]'].includes(new URL(target).hostname)) await end({ ok: false, error: 'Only pages on this computer can be checked.' });
  if (!isUrl && !fs.existsSync(target)) await end({ ok: false, error: `File not found: ${target}` });
  if (!isUrl && path.relative(root, target).startsWith('..')) root = path.dirname(path.resolve(target));
  const url = isUrl ? target : await serve(target, root);
  const tab = await openBrowser();
  const errors = new Set();
  let loaded = null;
  tab.on((method, p) => {
    if (method === 'Page.loadEventFired') loaded?.();
    if (method === 'Runtime.exceptionThrown') errors.add(`Script error: ${(p.exceptionDetails.exception?.description || p.exceptionDetails.text).split('\n')[0].slice(0, 200)}`);
    if (method === 'Runtime.consoleAPICalled' && p.type === 'error') errors.add(`Console error: ${p.args.map((a) => a.value ?? a.description ?? '').join(' ').split('\n')[0].slice(0, 200)}`);
    if (method === 'Network.responseReceived' && p.response.status >= 400 && !/favicon/.test(p.response.url)) errors.add(`${p.response.status} for ${p.response.url.slice(0, 140)}`);
  });
  for (const d of ['Page', 'Runtime', 'Network']) await tab.send(`${d}.enable`);
  await tab.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }, { name: 'prefers-reduced-motion', value: 'reduce' }] });
  const screens = [];
  const byText = new Map();
  if (out) fs.mkdirSync(out, { recursive: true });
  for (const [name, width, height] of SCREENS) {
    await tab.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: name === 'phone' });
    const done = new Promise((r) => (loaded = r));
    const { errorText } = await tab.send('Page.navigate', { url });
    if (errorText) await end({ ok: false, error: `The page does not open: ${errorText}. Is the app running?` });
    await Promise.race([done, wait(20000)]);
    await wait(900); // fonts, first data and entrance animations
    const { result, exceptionDetails } = await tab.send('Runtime.evaluate', { expression: `(${inspectPage})(${JSON.stringify(name)})`, returnByValue: true });
    if (exceptionDetails) await end({ ok: false, error: `The page could not be measured: ${exceptionDetails.exception?.description?.split('\n')[0]}` });
    for (const f of result.value) {
      const key = `${f.rule}: ${f.text}`;
      byText.set(key, { ...f, on: [...(byText.get(key)?.on || []), name] });
    }
    if (out) {
      const { cssContentSize } = await tab.send('Page.getLayoutMetrics');
      const { data } = await tab.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width, height: Math.min(6000, Math.max(height, Math.ceil(cssContentSize.height))), scale: 1 } });
      const file = path.join(out, `${name}.png`);
      fs.writeFileSync(file, Buffer.from(data, 'base64'));
      screens.push(file);
    }
  }
  // A mistake in one component repeats all over the page: show a few of each kind and count the rest.
  const problems = [...errors];
  for (const rule of new Set([...byText.values()].map((f) => f.rule))) {
    const same = [...byText.values()].filter((f) => f.rule === rule);
    for (const f of same.slice(0, 4)) problems.push(`${f.text}${f.on.length < SCREENS.length ? ` (${f.on.join(', ')})` : ''}`);
    if (same.length > 4) problems.push(`… and ${same.length - 4} more of this kind: ${rule}.`);
  }
  await end({ ok: true, page: target, screens, problems });
}

const [command, target, ...rest] = process.argv.slice(2);
const option = (n) => (rest.includes(n) ? rest[rest.indexOf(n) + 1] : undefined);
if (command !== 'check' || !target) await end({ ok: false, error: 'Use: nexus-ui.mjs check <http://localhost:… | page.html> [--out folder] [--root project] [--dark]' });
setTimeout(() => void end({ ok: false, error: 'The page took longer than 150 seconds.' }), 150000).unref();
await check(target, option('--out'), path.resolve(option('--root') || '.'), rest.includes('--dark')).catch((e) => end({ ok: false, error: e.message }));
