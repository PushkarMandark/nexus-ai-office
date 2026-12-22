/**
 * Which local app should the visual review open?
 *
 * Guessing ports is not enough: another project often sits on :3000, and an app that lives under a
 * base path answers "/" with a bare 404, which in dark mode is an all-black window. So look at what
 * really listens, prefer apps started from this project's folder, and explain instead of opening
 * something useless.
 */
import { execFile } from 'node:child_process';
import path from 'node:path';
import { HttpError, detectReviewTargets } from './projects.mjs';

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);
const PROBE_MS = 6000;

const lsof = (args) =>
  new Promise((resolve) => {
    if (process.platform === 'win32') resolve('');
    else execFile('lsof', ['-nP', ...args], { timeout: 5000, maxBuffer: 4e6 }, (_err, stdout) => resolve(stdout || ''));
  });

/** port → folder of the program that listens on it (macOS and Linux; empty where unknown). */
async function listeningApps() {
  const portsByPid = new Map();
  let pid = '';
  for (const line of (await lsof(['-iTCP', '-sTCP:LISTEN', '-Fpn'])).split('\n')) {
    if (line[0] === 'p') pid = line.slice(1);
    const port = line[0] === 'n' && line.match(/:(\d+)$/)?.[1];
    if (port) portsByPid.set(pid, [...(portsByPid.get(pid) || []), port]);
  }
  const folders = new Map();
  if (!portsByPid.size) return folders;
  for (const line of (await lsof(['-a', '-d', 'cwd', '-p', [...portsByPid.keys()].join(','), '-Fpn'])).split('\n')) {
    if (line[0] === 'p') pid = line.slice(1);
    if (line[0] === 'n') for (const port of portsByPid.get(pid) || []) folders.set(port, line.slice(1));
  }
  return folders;
}

const inside = (folder, root) => folder === root || folder.startsWith(root + path.sep);

async function probe(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(PROBE_MS), headers: { accept: 'text/html' } });
    const html = (await res.text()).slice(0, 200000);
    // Next.js and Vite put the base path in front of their asset folders.
    const base = html.match(/(?:src|href)="(\/[^"]+?)\/(?:_next|assets|@vite)\//)?.[1] || '';
    return { answers: true, page: /text\/html/i.test(res.headers.get('content-type') || ''), status: res.status, base };
  } catch (err) {
    // Slow is not the same as absent: a dev server may be compiling its first page.
    const slow = err.name === 'TimeoutError';
    return { answers: slow, page: slow, status: 0, base: '' };
  }
}

/** Suggestions for the dialog: running apps of this project first, never one that belongs to another folder. */
export async function reviewTargets(project) {
  const apps = await listeningApps();
  const own = [...apps].filter(([, folder]) => inside(folder, project.folder)).map(([port]) => `http://localhost:${port}`);
  const guesses = detectReviewTargets(project).filter((url) => {
    const folder = apps.get(new URL(url).port);
    return !own.includes(url) && (!folder || folder === '/' || inside(folder, project.folder));
  });
  const targets = await Promise.all(
    [...own, ...guesses].map(async (url) => {
      const { answers, page, status, base } = await probe(url);
      if (answers && !page) return null; // an API, not something to look at
      return { url: status === 404 && base ? url + base : url, running: answers };
    })
  );
  return targets.filter(Boolean).sort((a, b) => Number(b.running) - Number(a.running)).slice(0, 8);
}

/** Throws with a plain explanation when opening this address would show an empty or wrong page. */
export async function checkReviewUrl(project, input) {
  let url;
  try {
    url = new URL(String(input || ''));
  } catch {
    throw new HttpError(400, 'Enter a valid address, for example http://localhost:5173.');
  }
  if (!LOOPBACK.has(url.hostname)) return;
  const { answers, status, base } = await probe(url);
  if (!answers) {
    throw new HttpError(409, `Nothing is running at ${url.origin}. Start the app first, then open the review window.`);
  }
  if (status === 404 && url.pathname === '/') {
    const folder = (await listeningApps()).get(url.port);
    const other = folder && folder !== '/' && !inside(folder, project.folder) ? ` That app belongs to another project (${folder}).` : '';
    const hint = base ? ` Its pages start at ${url.origin}${base}` : ' Add the path of the page you want to review';
    throw new HttpError(409, `${url.origin} is running but has no page at “/”.${other}${hint}.`);
  }
}
