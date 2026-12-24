/**
 * The packaged Mac app brings its own programs (see scripts/fetch-vendor.mjs), and an app opened from
 * Finder does not get the terminal's PATH. This puts both in order: whatever the user installed comes
 * first, the included copies fill the gaps. Claude Code may not be passed on, so it is installed from
 * Anthropic's own package when it is missing.
 */
const { app, shell } = require('electron');
const { execFile, spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const active = () => app.isPackaged && process.platform === 'darwin';
const vendor = () => path.join(process.resourcesPath, 'vendor');
const ownTools = () => path.join(app.getPath('userData'), 'tools');

const SIGN_IN = {
  codex: ['codex', 'login'],
  claude: ['claude', 'auth', 'login'],
  opencode: ['opencode', 'auth', 'login'],
};

function onPath(name) {
  for (const dir of (process.env.PATH || '').split(':')) {
    const file = path.join(dir, name);
    try {
      fs.accessSync(file, fs.constants.X_OK);
      if (fs.statSync(file).isFile()) return file;
    } catch {
      /* not here */
    }
  }
  return null;
}

/** The PATH the user's own terminal has. Their start-up files can print anything, hence the markers. */
function terminalPath() {
  return new Promise((resolve) => {
    const child = execFile(process.env.SHELL || '/bin/zsh', ['-ilc', 'printf "<nexus>%s</nexus>" "$PATH"'], { timeout: 6000, killSignal: 'SIGKILL' }, (_err, stdout) => {
      resolve(/<nexus>([^<]*)<\/nexus>/.exec(stdout || '')?.[1] || '');
    });
    child.stdin?.end();
  });
}

async function prepareTools() {
  if (!active()) return;
  const usual = [path.join(os.homedir(), '.local', 'bin'), '/opt/homebrew/bin', '/usr/local/bin'];
  const dirs = [...(await terminalPath()).split(':'), ...(process.env.PATH || '').split(':'), ...usual, path.join(ownTools(), 'bin'), path.join(vendor(), 'bin')];
  process.env.PATH = [...new Set(dirs.filter(Boolean))].join(':');
  process.env.NEXUS_BROWSER_FALLBACK = path.join(__dirname, 'nexus-browser');
  // Global packages must not land inside the app: that would be lost with the next update.
  if (onPath('npm')?.startsWith(vendor()) && !process.env.npm_config_prefix) process.env.npm_config_prefix = ownTools();
  // Company networks often check traffic with their own certificate, which macOS knows and Node does not.
  if (!process.env.NODE_USE_SYSTEM_CA) process.env.NODE_USE_SYSTEM_CA = '1';
}

/** Installs Claude Code when it is missing. Runs behind the open window; without a network it tries again next time. */
function installMissing(onChange) {
  if (!active() || onPath('claude')) return;
  const npm = path.join(vendor(), 'node', 'bin', 'npm');
  if (!fs.existsSync(npm)) return;
  const env = { ...process.env, PATH: `${path.join(vendor(), 'node', 'bin')}:${process.env.PATH}` };
  process.env.NEXUS_INSTALLING = 'claude';
  onChange();
  const child = spawn(npm, ['install', '--global', '--prefix', ownTools(), '--no-fund', '--no-audit', '@anthropic-ai/claude-code'], { env, stdio: ['ignore', 'ignore', 'pipe'] });
  let problem = '';
  child.stderr.on('data', (c) => (problem = (problem + c).slice(-2000)));
  const done = (failed) => {
    if (process.env.NEXUS_INSTALLING !== 'claude') return;
    delete process.env.NEXUS_INSTALLING;
    if (failed) console.warn('[nexus] Claude Code could not be installed:', failed);
    onChange();
  };
  child.on('error', (err) => done(err.message));
  child.on('close', (code) => done(code === 0 ? '' : problem || `npm stopped with ${code}`));
  app.on('will-quit', () => child.kill());
}

const quote = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;

/** Signing in is a conversation with the tool itself, so it happens in a Terminal window. */
async function signIn(id) {
  const [cli, ...args] = SIGN_IN[id] || [];
  const exe = cli && onPath(cli);
  if (!exe) return { ok: false, error: 'This tool is not installed yet.' };
  if (process.platform !== 'darwin') return { ok: false, error: `Run "${SIGN_IN[id].join(' ')}" in a terminal.` };
  const file = path.join(app.getPath('userData'), `sign-in-${id}.command`);
  fs.writeFileSync(file, `#!/bin/sh\nexport PATH=${quote(process.env.PATH)}\nclear\n${quote(exe)} ${args.join(' ')}\nprintf '\\nYou can close this window and go back to Nexus.\\n'\n`, { mode: 0o755 });
  fs.chmodSync(file, 0o755);
  const error = await shell.openPath(file);
  return { ok: !error, error: error || null };
}

module.exports = { prepareTools, installMissing, signIn };
