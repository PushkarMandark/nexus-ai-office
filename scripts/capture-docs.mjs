// Docs screenshot capture: drives the built Electron app against the live Lumen demo project
// and writes curated screenshots into docs/screenshots/.
import { _electron as electron } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const shots = path.join(root, 'screenshots');
const docs = path.join(root, 'docs', 'screenshots');
fs.mkdirSync(docs, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const app = await electron.launch({ args: ['.'], cwd: root, timeout: 60000 });
const page = await app.firstWindow({ timeout: 60000 });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.waitForTimeout(7000);

// Make sure the Lumen demo project is active.
if (!(await page.locator('.project-pill__name').innerText()).includes('Lumen')) {
  const lumenCard = page.locator('.project-card', { hasText: 'Lumen — AI Habit Coach' });
  if (await lumenCard.count()) {
    await lumenCard.first().click();
    await page.waitForTimeout(5000);
  }
}
await page.waitForFunction(() => document.querySelector('.project-pill__name')?.textContent?.includes('Lumen — AI Habit Coach'), null, { timeout: 15000 }).catch(() => {});
await page.waitForTimeout(2200);

/* 01 — clean overview */
await page.evaluate(() => window.dispatchEvent(new CustomEvent('nexus:break', { detail: { clear: true } })));
await page.waitForTimeout(500);
await page.screenshot({ path: path.join(docs, '01-office-overview.png') });
console.log('captured 01-office-overview.png');

/* 12 — lights-off night mode (only monitors glow) */
await page.locator('.view-btn--night').click();
await page.waitForTimeout(1500);
await page.screenshot({ path: path.join(docs, '12-night-mode.png') });
console.log('captured 12-night-mode.png');
await page.locator('.view-btn--night').click();
await page.waitForTimeout(1000);

/* 09 — all four idle breaks at the break corner */
await page.evaluate(() => {
  const go = (detail) => window.dispatchEvent(new CustomEvent('nexus:break', { detail }));
  go({ agentId: 'qa', kind: 'water' });
  go({ agentId: 'devops', kind: 'tea' });
  go({ agentId: 'whitehat', kind: 'lunch' });
  go({ agentId: 'game-designer', kind: 'nap' });
});
await page.waitForFunction(() => document.querySelectorAll('.break-bubble.is-doing').length >= 4, null, { timeout: 26000 }).catch(() => {});
await page.waitForTimeout(800);
await page.screenshot({ path: path.join(docs, '09-idle-breaks.png') });
console.log('captured 09-idle-breaks.png');

/* 13 — kitchen snack, table tennis (2) and video games (2) */
await page.evaluate(() => {
  const go = (detail) => window.dispatchEvent(new CustomEvent('nexus:break', { detail }));
  go({ clear: true });
  go({ agentId: 'qa', kind: 'snack' });
  go({ agentId: 'devops', kind: 'tt' });
  go({ agentId: 'whitehat', kind: 'tt' });
  go({ agentId: 'game-designer', kind: 'game' });
  go({ agentId: 'composer', kind: 'game' });
});
await page.waitForFunction(() => document.querySelectorAll('.break-bubble.is-doing').length >= 5, null, { timeout: 30000 }).catch(() => {});
await page.waitForTimeout(800);
await page.screenshot({ path: path.join(docs, '13-kitchen-tt-games.png') });
console.log('captured 13-kitchen-tt-games.png');

/* 02 — agent panel (Lena Park, real relay chat + completed storyboard + 3 selects) */
await page.evaluate(() => window.dispatchEvent(new CustomEvent('nexus:break', { detail: { clear: true } })));
await sleep(400);
await page.locator('.desk-label', { hasText: 'Lena Park' }).click();
await page.waitForTimeout(3200);
await page.screenshot({ path: path.join(docs, '02-agent-panel.png') });
console.log('captured 02-agent-panel.png');
await page.locator('.panel__close').click();
await page.waitForTimeout(2300);

/* 03 — Frame Studio */
await page.locator('.tool-btn', { hasText: 'Frames' }).click();
await page.waitForTimeout(2600);
await page.screenshot({ path: path.join(docs, '03-frame-studio.png') });
console.log('captured 03-frame-studio.png');

/* 14 — 360° UI viewer (curved 3D screen) */
await page.locator('.fs-toggle--360').click();
await page.waitForTimeout(1500);
await page.screenshot({ path: path.join(docs, '14-ui-360.png') });
console.log('captured 14-ui-360.png');
await page.locator('.fs-toggle--360').click().catch(() => {});
await page.waitForTimeout(400);
await page.keyboard.press('Escape');
await page.waitForTimeout(500);

/* 04 — New employee modal with a JD template selected */
await page.locator('.add-employee-btn').click();
await page.waitForTimeout(600);
const em = page.locator('.modal--employee');
await em.locator('.jd-picker select').selectOption('jd-data-scientist');
await em.locator('input[type="text"]').nth(0).fill('Rohan Das');
await page.waitForTimeout(600);
await page.screenshot({ path: path.join(docs, '04-employee-jd-template.png') });
console.log('captured 04-employee-jd-template.png');
await em.locator('.modal__close').click();
await page.waitForTimeout(500);

/* 05 — Team task modal */
await page.locator('.tool-btn', { hasText: 'Team task' }).click();
await page.waitForTimeout(600);
await page
  .locator('.modal--team textarea')
  .fill('Plan and build the free Lumen web app: onboarding, daily ritual check-ins and mood insights. Keep it free for everyone — no pricing, no accounts, no login. The lead should split the work across design, frontend and backend.')
  .catch(() => {});
await page.waitForTimeout(450);
await page.screenshot({ path: path.join(docs, '05-team-task.png') });
console.log('captured 05-team-task.png');
await page.locator('.modal--team .modal__close').click().catch(() => {});
await page.waitForTimeout(500);

/* 10 — Custom desks wrap around the break corner (disposable showcase project) */
const tmpDir = path.join(root, 'data', 'workspaces', `docs-showcase-${Date.now()}`);
const tmpId = await page.evaluate(async (folder) => {
  const res = await fetch('/api/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Team Showcase',
      description: 'Disposable showcase floor: two custom desks wrap around the center break corner.',
      folder,
    }),
  });
  return (await res.json()).project?.id || null;
}, tmpDir);
if (tmpId) {
  await page.evaluate(async ({ pid }) => {
    const mk = (name, role, avatarId, dressColor) => ({
      name,
      age: 29,
      gender: 'Prefer not to say',
      role,
      summary: `Showcase ${role} hired from a job description to show custom desks around the break corner.`,
      jdTemplateId: null,
      avatarId,
      dressColor,
      skillsText: 'Layout, testing, communication',
      tasksText: 'Own quality and insights for the team',
      githubText: 'microsoft/playwright — end-to-end checks\nOWASP/CheatSheetSeries — security basics',
    });
    for (const args of [
      ['Nora Vale', 'QA Automation Engineer', 'analyst', '#0f766e'],
      ['Theo Marsh', 'Data Analyst', 'coder', '#1d4ed8'],
    ]) {
      await fetch(`/api/projects/${pid}/employees`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(mk(...args)),
      });
    }
  }, { pid: tmpId });
  await page.reload();
  await page.waitForFunction(() => document.querySelector('.project-pill__name')?.textContent?.includes('Team Showcase'), null, { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(4200);
  await page.evaluate(() => {
    const go = (detail) => window.dispatchEvent(new CustomEvent('nexus:break', { detail }));
    go({ clear: true });
    go({ agentId: 'qa', kind: 'water' });
    go({ agentId: 'devops', kind: 'tea' });
    go({ agentId: 'whitehat', kind: 'lunch' });
    go({ agentId: 'game-designer', kind: 'nap' });
  });
  await page.waitForFunction(() => document.querySelectorAll('.break-bubble.is-doing').length >= 4, null, { timeout: 26000 }).catch(() => {});
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(docs, '10-custom-layout.png') });
  console.log('captured 10-custom-layout.png');

  /* 06 — firing animation (crying ghost + cloud) on the current build */
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('nexus:break', { detail: { clear: true } })));
  await sleep(500);
  await page.locator('.desk-label', { hasText: 'Priya Nair' }).click();
  await page.waitForTimeout(1600);
  await page.locator('.fire-btn').click();
  await page.waitForTimeout(450);
  await page.locator('.modal--confirm .btn--danger').click();
  await page.waitForTimeout(1700);
  await page.screenshot({ path: path.join(docs, '06-firing.png') });
  console.log('captured 06-firing.png');
  await sleep(400);

  await page.evaluate(async ({ pid }) => { await fetch(`/api/projects/${pid}`, { method: 'DELETE' }); }, { pid: tmpId });
  await sleep(900);
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignored dev folder */ }
}
await app.close();

/* Copy the best visual-review and super-office E2E captures. */
const copies = [
  ['visual-03-review-marked.png', '07-visual-review.png'],
  ['visual-07-fixed-panel.png', '08-visual-feedback.png'],
  ['visual-06-annotated-screenshot.png', '11-annotated-screenshot.png'],
  ['super-03-approval-bubble.png', '15-approval-bubble.png'],
  ['super-04-secure-terminal.png', '16-secure-terminal.png'],
];
for (const [from, to] of copies) {
  const src = path.join(shots, from);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(docs, to));
    console.log('copied', from, '->', to);
  } else {
    console.log('missing source screenshot', from);
  }
}
console.log('docs screenshots:', fs.readdirSync(docs).sort().join(', '));
