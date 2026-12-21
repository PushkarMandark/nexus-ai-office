// E2E: firing a built-in employee -> crying ghost -> cubicle removed -> archive written.
import { _electron as electron } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const out = path.join(process.cwd(), 'screenshots');
fs.mkdirSync(out, { recursive: true });
const dir = path.join(process.cwd(), 'data', 'workspaces', `base-fire-${Date.now()}`);
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const app = await electron.launch({ args: ['.'], cwd: process.cwd(), timeout: 60000 });
const page = await app.firstWindow({ timeout: 60000 });
await page.waitForTimeout(6500);
let pid = null;
try {
  // Create a disposable project through the same API the UI uses, then reload into it.
  const created = await page.evaluate(async (folder) => {
    const res = await fetch('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Base Fire Sandbox', description: 'Disposable project for verifying built-in employee firing and archive.', folder }) });
    const data = await res.json();
    return data.project?.id || null;
  }, dir);
  pid = created;
  check('Disposable project created', Boolean(pid), pid || 'failed');
  await page.reload();
  await page.waitForTimeout(6500);
  await page.waitForFunction(() => document.querySelector('.project-pill__name')?.textContent?.includes('Base Fire Sandbox'), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(3500);
  check('Fresh floor shows 10 built-in cubicles', (await page.locator('.desk-label').count()) === 10, `labels=${await page.locator('.desk-label').count()}`);

  await page.locator('.desk-label', { hasText: 'Kenji Watanabe' }).click();
  await page.waitForTimeout(1400);
  check('Built-in employee panel exposes Fire', (await page.locator('.fire-btn').count()) === 1 && (await page.locator('.panel__name-row h2').innerText()) === 'Kenji Watanabe');
  await page.locator('.fire-btn').click();
  await page.waitForTimeout(350);
  await page.locator('.modal--confirm .btn--danger').click();
  await page.waitForTimeout(1400);
  await page.screenshot({ path: path.join(out, 'base-fire-cry.png') });
  const during = await page.evaluate(async ({ pid }) => {
    const d = await (await fetch(`/api/projects/${pid}`)).json();
    return {
      firedBase: d.project.firedBaseAgents || [],
      hasState: Boolean(d.project.agents['business-po']),
      team: [...document.querySelectorAll('.desk-label__name')].map((e) => e.textContent),
      firedLabels: document.querySelectorAll('.desk-label.is-fired').length,
      cloud: [...document.querySelectorAll('.thought-cloud')].map((e) => e.innerText),
    };
  }, { pid });
  check('Built-in employee removed from active team; ghost cries with fired cloud', during.firedBase.includes('business-po') && !during.hasState && during.team.includes('Kenji Watanabe') && during.firedLabels === 1 && during.cloud.some((t) => /fired/i.test(t)), `team=${during.team.length} cloud=${during.cloud.join('|')}`);
  check('Built-in firing archived under .nexus/fired/', fs.existsSync(path.join(dir, '.nexus', 'fired', 'business-po.json')));
  await sleep(8600);
  const after = await page.evaluate(() => ({ labels: [...document.querySelectorAll('.desk-label__name')].map((e) => e.textContent), fired: document.querySelectorAll('.desk-label.is-fired').length }));
  check('After the animation the built-in cubicle disappears (9 remain, camera reframed)', after.labels.length === 9 && !after.labels.includes('Kenji Watanabe') && after.fired === 0, `labels=${after.labels.length}`);
  await page.screenshot({ path: path.join(out, 'base-fire-after.png') });

  await page.evaluate(async ({ pid }) => { await fetch(`/api/projects/${pid}`, { method: 'DELETE' }); }, { pid });
  await page.waitForTimeout(1200);
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignored dev folder */ }
} catch (err) {
  console.error('BASE FIRE E2E ERROR:', err.message);
  await page.screenshot({ path: path.join(out, 'base-fire-error.png') }).catch(() => {});
  if (pid) await page.evaluate(async ({ pid }) => { await fetch(`/api/projects/${pid}`, { method: 'DELETE' }); }, { pid }).catch(() => {});
  check('Base firing E2E completed without exception', false, err.message);
}
const failed = results.filter((r) => !r.ok);
console.log(`\nSUMMARY: ${results.length - failed.length}/${results.length} passed`);
await app.close();
process.exit(failed.length ? 1 : 0);
