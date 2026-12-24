/**
 * Collects the programs that ship inside the Mac app, so nobody has to install them: Node.js with npm,
 * Codex, OpenCode, FFmpeg and Blender. Versions are fixed and downloads are checked.
 *
 *   node scripts/fetch-vendor.mjs            fills vendor/mac-arm64 (skips what is already there)
 *
 * Claude Code is not included: its licence does not allow passing it on. The app installs it from
 * Anthropic's own package the first time it opens (electron/tools.cjs).
 */
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'vendor', 'mac-arm64');
const TMP = path.join(ROOT, 'vendor', '.download');

const TOOLS = [
  {
    name: 'node', version: '24.24.0', license: 'MIT', source: 'https://github.com/nodejs/node',
    url: 'https://nodejs.org/dist/v24.24.0/node-v24.24.0-darwin-arm64.tar.xz',
    sha256: 'b44dda7ea8b483f634fc68905757ce3f75f20a52467d748a12dfc364eb605960',
    strip: 1, drop: ['include', 'share', 'CHANGELOG.md', 'README.md'],
    bin: { node: 'bin/node', npm: 'bin/npm', npx: 'bin/npx' },
  },
  {
    name: 'codex', version: '0.180.0', license: 'Apache-2.0', source: 'https://github.com/openai/codex',
    text: 'https://raw.githubusercontent.com/openai/codex/rust-v0.180.0/LICENSE',
    url: 'https://registry.npmjs.org/@openai/codex/-/codex-0.180.0-darwin-arm64.tgz',
    sha512: '19IG8fNGmwNPqdkP9EusfDJKCP1iexr+WqpgUMSBD5fSstK25p4G+g4w43G1Mlu286PI+nFEDWyA1bjVSTxAJA==',
    strip: 1, find: { codex: /\/codex$/ },
  },
  {
    name: 'opencode', version: '1.19.6', license: 'MIT', source: 'https://github.com/sst/opencode',
    text: 'https://raw.githubusercontent.com/sst/opencode/v1.19.6/LICENSE',
    url: 'https://registry.npmjs.org/opencode-darwin-arm64/-/opencode-darwin-arm64-1.19.6.tgz',
    sha512: 'GZjEsOTlr/e8fUF+lsFtTJGNIyHfUZcN9+iN6uXAbsH6t1PJABZrWE+5Lu2raX7g/EUXXCCB9NJ9L0AyMcWkKA==',
    strip: 1, find: { opencode: /\/opencode$/ },
  },
  ...[
    ['ffmpeg', '8923876afa8db5585022d7860ec7e589af192f441c56793971276d450ed3bbfa'],
    ['ffprobe', 'd986a8ec7b030899fe66a8a288ed809a3543338705a3ce178cfb85869c5d80be'],
  ].map(([name, sha256]) => ({
    name, sha256, version: '6.0', license: 'GPL-3.0-or-later', source: 'https://ffmpeg.org/releases/ffmpeg-6.0.tar.xz',
    text: 'https://raw.githubusercontent.com/FFmpeg/FFmpeg/n6.0/COPYING.GPLv3',
    url: `https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1/${name}-darwin-arm64.gz`,
    gunzip: name, bin: { [name]: name },
  })),
  {
    name: 'blender', version: '5.3.1', license: 'GPL-3.0-or-later', source: 'https://download.blender.org/source/',
    url: 'https://download.blender.org/release/Blender5.3/blender-5.3.1-macos-arm64.dmg',
    sha256: '06033f8b57a87dc29cd93ad0046cb9b8aabfdcc7f03414bf31d652670da7288f',
    bin: { blender: 'Blender.app/Contents/MacOS/Blender' },
  },
];

const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')}: ${r.stderr || r.error?.message}`);
  return r.stdout;
};
const files = (dir) => fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.join(e.parentPath, e.name));

/** Starts a program by its place in the bundle, wherever the app is installed. */
function wrapper(name, target) {
  const file = path.join(OUT, 'bin', name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `#!/bin/sh\nexec "$(cd "$(dirname "$0")/.." && pwd)/${target}" "$@"\n`, { mode: 0o755 });
}

async function fetchTool(tool) {
  const dir = path.join(OUT, tool.name);
  const stamp = path.join(dir, '.version');
  if (fs.existsSync(stamp) && fs.readFileSync(stamp, 'utf8') === tool.version) return console.log(`${tool.name} ${tool.version}: already there`);
  const file = path.join(TMP, path.basename(tool.url));
  const res = await fetch(tool.url);
  if (!res.ok) throw new Error(`${tool.url}: ${res.status}`);
  await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(file));
  const bytes = fs.readFileSync(file);
  for (const [algo, enc] of [['sha256', 'hex'], ['sha512', 'base64']]) {
    if (tool[algo] && crypto.createHash(algo).update(bytes).digest(enc) !== tool[algo]) throw new Error(`${tool.name}: the download does not match its checksum`);
  }
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  if (tool.gunzip) {
    run('/bin/sh', ['-c', 'gunzip -c "$1" > "$2" && chmod 755 "$2"', 'sh', file, path.join(dir, tool.gunzip)]);
  } else if (file.endsWith('.dmg')) {
    const mount = `${file}.mount`;
    run('hdiutil', ['attach', file, '-nobrowse', '-readonly', '-noautoopen', '-mountpoint', mount]);
    try {
      const name = fs.readdirSync(mount).find((n) => n.endsWith('.app'));
      run('ditto', [path.join(mount, name), path.join(dir, name)]);
      run('codesign', ['--verify', '--deep', '--strict', path.join(dir, name)]);
    } finally {
      run('hdiutil', ['detach', mount, '-force']);
    }
  }
  else run('tar', ['-xf', file, '-C', dir, `--strip-components=${tool.strip || 0}`]);
  for (const d of tool.drop || []) fs.rmSync(path.join(dir, d), { recursive: true, force: true });
  const bins = { ...tool.bin };
  for (const [name, pattern] of Object.entries(tool.find || {})) {
    const hit = files(dir).find((f) => pattern.test(f) && fs.statSync(f).size > 1e6);
    if (!hit) throw new Error(`${tool.name}: no program found in the download`);
    bins[name] = path.relative(dir, hit);
  }
  for (const [name, target] of Object.entries(bins)) {
    fs.chmodSync(path.join(dir, target), 0o755);
    wrapper(name, `${tool.name}/${target}`);
  }
  if (tool.text) {
    const text = await fetch(tool.text);
    if (!text.ok) throw new Error(`${tool.text}: ${text.status}`);
    fs.writeFileSync(path.join(dir, 'LICENSE'), await text.text());
  }
  fs.writeFileSync(stamp, tool.version);
  fs.rmSync(file);
  console.log(`${tool.name} ${tool.version}: ready`);
}

fs.mkdirSync(TMP, { recursive: true });
await Promise.all(TOOLS.map(fetchTool));
fs.writeFileSync(path.join(OUT, 'THIRD-PARTY.md'), `# Programs included in this app\n\nThey are unchanged copies and run as separate programs. Each keeps its own licence; the source code is at the address given.\n\n| Program | Version | Licence | Source code |\n| --- | --- | --- | --- |\n${TOOLS.map((t) => `| ${t.name} | ${t.version} | ${t.license} | ${t.source} |`).join('\n')}\n`);
fs.rmSync(TMP, { recursive: true, force: true });
