/** Puts the packaged Mac app in a disk image, next to a link to the Applications folder. Checks the app's seal first. */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const { version, build } = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const name = `${build.productName}.app`;
const out = path.join(ROOT, build.directories.output);
const app = path.join(out, 'mac-arm64', name);
const dmg = path.join(out, `Nexus-AI-Office-${version}-arm64.dmg`);
const run = (cmd, ...args) => {
  const r = spawnSync(cmd, args, { stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`${cmd} failed`);
};

run('codesign', '--verify', '--deep', '--strict', app);
const stage = fs.mkdtempSync(path.join(out, '.dmg-'));
try {
  run('cp', '-cR', app, path.join(stage, name)); // a clone: takes no extra disk space
  fs.symlinkSync('/Applications', path.join(stage, 'Applications'));
  run('hdiutil', 'create', '-volname', `${build.productName} ${version}`, '-srcfolder', stage, '-fs', 'APFS', '-format', 'ULFO', '-ov', dmg);
  run('hdiutil', 'verify', '-quiet', dmg);
} finally {
  fs.rmSync(stage, { recursive: true, force: true });
}
console.log(`${dmg}\n${(fs.statSync(dmg).size / 1e6).toFixed(0)} MB`);
