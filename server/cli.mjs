import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PROVIDERS } from '../shared/catalog.js';

const isWin = process.platform === 'win32';
const cliPathCache = new Map();

/** Quote a single argument for cmd.exe. All arguments we pass are server-controlled. */
function quoteWinArg(arg) {
  const s = String(arg);
  if (/^[A-Za-z0-9_\-=.:\\/@+]+$/.test(s)) return s;
  return `"${s.replace(/"/g, '\\"')}"`;
}

function buildWinCommand(exe, args) {
  const parts = [`"${exe}"`, ...args.map(quoteWinArg)];
  return `"${parts.join(' ')}"`;
}

/** Locate the real CLI shim/executable on this machine. */
export function findCli(cli) {
  if (cliPathCache.has(cli)) return cliPathCache.get(cli);
  let found = null;
  try {
    if (isWin) {
      const res = spawnSync('where.exe', [cli], { encoding: 'utf8', windowsHide: true, timeout: 8000 });
      const candidates = (res.stdout || '')
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter((p) => p && fs.existsSync(p));
      const score = (p) => {
        const ext = path.extname(p).toLowerCase();
        if (ext === '.exe') return 4;
        if (ext === '.cmd' || ext === '.bat') return 3;
        if (ext === '.com') return 2;
        return 1;
      };
      candidates.sort((a, b) => score(b) - score(a));
      found = candidates[0] || null;
    } else {
      const res = spawnSync('which', [cli], { encoding: 'utf8', timeout: 8000 });
      found = (res.stdout || '').split(/\r?\n/).map((s) => s.trim()).find(Boolean) || null;
    }
  } catch {
    found = null;
  }
  if (found) cliPathCache.set(cli, found); // a missing one may be installed while Nexus runs
  return found;
}

/** Build spawn parameters that work for .cmd shims on Windows and plain binaries elsewhere. */
export function spawnSpec(cli, args, options = {}) {
  const exe = findCli(cli);
  if (!exe) {
    const err = new Error(`The "${cli}" CLI was not found on your PATH. Install it and restart Nexus.`);
    err.code = 'CLI_NOT_FOUND';
    throw err;
  }
  if (isWin) {
    return {
      command: process.env.ComSpec || 'cmd.exe',
      args: ['/d', '/s', '/c', buildWinCommand(exe, args)],
      options: { windowsVerbatimArguments: true, windowsHide: true, ...options },
    };
  }
  return { command: exe, args, options: { windowsHide: true, ...options } };
}

/** Synchronous CLI call used for health/auth checks. */
export function runCliSync(cli, args, { timeout = 15000 } = {}) {
  const exe = findCli(cli);
  if (!exe) return { ok: false, status: null, stdout: '', stderr: '', missing: true };
  const spec = isWin
    ? {
        command: process.env.ComSpec || 'cmd.exe',
        args: ['/d', '/s', '/c', buildWinCommand(exe, args)],
        options: {
          windowsVerbatimArguments: true,
          windowsHide: true,
          encoding: 'utf8',
          timeout,
          cwd: os.homedir(),
          env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' },
        },
      }
    : {
        command: exe,
        args,
        options: {
          windowsHide: true,
          encoding: 'utf8',
          timeout,
          cwd: os.homedir(),
          env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' },
        },
      };
  const res = spawnSync(spec.command, spec.args, spec.options);
  return {
    ok: !res.error && res.status === 0,
    status: res.status,
    stdout: res.stdout || '',
    stderr: res.stderr || '',
    error: res.error || null,
    missing: false,
  };
}

/** Spawn a long-running headless agent CLI. Prompt is always delivered through stdin. */
export function spawnAgentCli(cli, args, options) {
  const spec = spawnSpec(cli, args, options);
  return spawn(spec.command, spec.args, spec.options);
}

let providerCache = { at: 0, data: null };

export function detectProviders(force = false) {
  const now = Date.now();
  if (!force && providerCache.data && now - providerCache.at < 30000) return providerCache.data;
  const list = [];
  for (const provider of Object.values(PROVIDERS)) {
    const exe = findCli(provider.cli);
    const base = {
      id: provider.id,
      name: provider.name,
      vendor: provider.vendor,
      cli: provider.cli,
      accent: provider.accent,
      blurb: provider.blurb,
      installed: false,
      authenticated: false,
      ready: false,
      version: null,
      note: process.env.NEXUS_INSTALLING === provider.id ? 'Installing…' : 'Not installed',
    };
    if (!exe) {
      list.push(base);
      continue;
    }
    base.installed = true;
    base.note = 'Installed';
    try {
      const ver = runCliSync(provider.cli, ['--version'], { timeout: 10000 });
      const line = (ver.stdout || ver.stderr || '').split(/\r?\n/).map((s) => s.trim()).find(Boolean) || '';
      base.version = line.replace(/\s*\(Claude Code\)\s*$/i, '').trim() || null;
    } catch {
      /* ignore */
    }
    try {
      if (provider.id === 'claude') {
        const auth = runCliSync(provider.cli, ['auth', 'status'], { timeout: 12000 });
        const raw = (auth.stdout || '').trim();
        const start = raw.indexOf('{');
        if (start >= 0) {
          const json = JSON.parse(raw.slice(start));
          base.authenticated = Boolean(json.loggedIn);
          base.note = base.authenticated ? 'Signed in' : 'Sign in required';
        } else {
          base.note = 'Sign in required';
        }
      } else if (provider.id === 'opencode') {
        const auth = runCliSync(provider.cli, ['auth', 'list'], { timeout: 12000 });
        const authText = `${auth.stdout || ''}\n${auth.stderr || ''}`;
        const hasStored = /stored|ollama|anthropic|openai|api key/i.test(authText);
        let modelsOk = false;
        try {
          const models = runCliSync(provider.cli, ['models'], { timeout: 20000 });
          modelsOk = models.ok && models.stdout.trim().length > 0;
        } catch {
          modelsOk = false;
        }
        base.authenticated = hasStored || modelsOk;
        base.note = base.authenticated ? (hasStored ? 'Signed in' : 'Models ready') : 'Sign in required';
      } else {
        const auth = runCliSync(provider.cli, ['login', 'status'], { timeout: 12000 });
        const text = `${auth.stdout || ''}\n${auth.stderr || ''}`;
        base.authenticated = /logged in/i.test(text) && !/not logged in/i.test(text);
        base.note = base.authenticated ? 'Signed in' : 'Sign in required';
      }
    } catch {
      base.note = 'Installed · auth unknown';
    }
    base.ready = base.installed && base.authenticated;
    list.push(base);
  }
  providerCache = { at: now, data: list };
  return list;
}

export function providerStatus(id) {
  return detectProviders().find((p) => p.id === id) || null;
}

/** Kill a CLI process and all of its children (cmd shim -> node -> agent). */
export function killProcessTree(child) {
  if (!child || child.exitCode !== null) return;
  const pid = child.pid;
  if (!pid) return;
  try {
    if (isWin) {
      spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    } else {
      try {
        process.kill(-pid, 'SIGTERM');
      } catch {
        child.kill('SIGTERM');
      }
      setTimeout(() => {
        try {
          process.kill(-pid, 'SIGKILL');
        } catch {
          /* already gone */
        }
      }, 2500).unref?.();
    }
  } catch {
    try {
      child.kill();
    } catch {
      /* ignore */
    }
  }
}
