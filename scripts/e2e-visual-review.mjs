// E2E: local app -> visual mark overlay -> annotated screenshot -> feedback to Frontend agent -> fix.
import { _electron as electron } from 'playwright-core';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const out = path.join(process.cwd(), 'screenshots');
fs.mkdirSync(out, { recursive: true });
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const demoFolder = path.join(process.cwd(), 'data', 'workspaces', `visual-review-${Date.now()}`);
const siteDir = path.join(demoFolder, 'site');
fs.mkdirSync(siteDir, { recursive: true });

const BROKEN_HTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Lumen Landing — Visual QA Demo</title>
<style>
  *{box-sizing:border-box} body{margin:0;font-family:'Segoe UI',system-ui,sans-serif;background:#f6f1e7;color:#1d2a32}
  header{display:flex;justify-content:space-between;align-items:center;padding:22px 48px;max-width:1100px;margin:auto}
  .logo{font-weight:800;letter-spacing:-.02em;font-size:20px;color:#1e5a50}.nav a{margin-left:22px;color:#425463;text-decoration:none;font-size:14px;font-weight:600}
  main{max-width:1100px;margin:24px auto 60px;padding:0 48px;display:grid;grid-template-columns:1.05fr .95fr;gap:48px;align-items:center}
  .eyebrow{color:#b85e3d;font-weight:700;font-size:12px;letter-spacing:.12em;text-transform:uppercase}
  h1{font-family:Georgia,'Times New Roman',serif;font-size:52px;line-height:1.05;letter-spacing:-.03em;margin:12px 0 16px;font-weight:500}
  .lead{font-size:17px;line-height:1.65;color:#54636e;max-width:470px}
  .trust{display:flex;gap:18px;margin-top:28px;color:#5d6e79;font-size:13px;font-weight:600}
  .plan-card{background:#fffdf8;border:1px solid #eadfce;border-radius:26px;padding:30px;box-shadow:0 24px 60px rgba(35,45,40,.12)}
  .plan-card h2{margin:0 0 6px;font-size:19px}.plan-card .sub{color:#7c8b93;font-size:13px;margin:0}
  .price{font-family:Georgia,serif;font-size:58px;line-height:1;margin:22px 0 6px;color:#1e5a50}.price span{font-size:18px;color:#7c8b93}
  .features{list-style:none;padding:0;margin:18px 0 20px;display:grid;gap:10px;font-size:14px;color:#384b57}
  .features li::before{content:'✓';color:#1e8f7a;font-weight:800;margin-right:8px}
  .cta-row{position:relative;height:76px;border-top:1px solid #eee4d4;padding-top:16px}
  /* Deliberate visual bug for the review demo: the CTA overflows and overlaps the "No sign-up" pill. */
  .broken-btn{position:absolute;left:168px;top:-14px;width:360px;padding:14px 18px;border:0;border-radius:14px;background:#c96a45;color:#fff;font-size:15px;font-weight:700;line-height:1.25;white-space:nowrap;box-shadow:0 10px 22px rgba(201,106,69,.32);cursor:pointer}
  .trial{position:absolute;left:16px;top:22px;font-size:12px;font-weight:700;color:#1e8f7a;background:#e2f4ed;border-radius:99px;padding:7px 10px}
</style></head>
<body>
  <header><div class="logo">◐ LUMEN</div><nav class="nav"><a href="#">How it works</a><a href="#">Science</a><a href="#">Rituals</a></nav></header>
  <main>
    <section>
      <div class="eyebrow">Gentle habit coaching · free for everyone</div>
      <h1>Big goals.<br>Tiny daily rituals.</h1>
      <p class="lead">Lumen turns the life you want into small, kind steps you can actually keep — with a coach that checks in without judging.</p>
      <div class="trust"><span>★ 4.9 from 2,400+ members</span><span>· Free for everyone</span><span>· Open instantly — no account</span></div>
    </section>
    <section class="plan-card">
      <h2>Lumen — free for everyone</h2>
      <p class="sub">Daily rituals, voice journal &amp; adaptive coaching. No account, no card, no paywall.</p>
      <div class="price">Free</div>
      <ul class="features"><li>Personalized 30-day ritual plan</li><li>20-second voice or text check-ins</li><li>Mood, energy &amp; streak insights</li></ul>
      <div class="cta-row">
        <span class="trial">No sign-up</span>
        <button class="broken-btn" id="cta">Start my free 30-day plan — open Lumen now</button>
      </div>
    </section>
  </main>
</body></html>`;
const pkgJson = JSON.stringify({ name: 'visual-review-demo', private: true, scripts: { dev: 'vite --port 3987' } }, null, 2);
fs.writeFileSync(path.join(siteDir, 'index.html'), BROKEN_HTML);
fs.writeFileSync(path.join(demoFolder, 'package.json'), pkgJson);
const beforeHash = fs.readFileSync(path.join(siteDir, 'index.html'), 'utf8');

const server = http.createServer((req, res) => {
  const rel = (req.url || '/').split('?')[0] === '/' ? '/index.html' : (req.url || '/').split('?')[0];
  const file = path.join(siteDir, path.normalize(rel).replace(/^(\.\.[/\\])+/, ''));
  if (!file.startsWith(siteDir) || !fs.existsSync(file)) {
    res.writeHead(404).end('not found');
    return;
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(fs.readFileSync(file));
});
await new Promise((resolve) => server.listen(3987, '127.0.0.1', resolve));

const app = await electron.launch({ args: ['.'], cwd: process.cwd(), timeout: 60000 });
app.process().stdout?.on('data', (d) => { const s = d.toString(); if (/review|error|nexus/i.test(s)) console.log('[main]', s.trim().slice(0, 300)); });
app.process().stderr?.on('data', (d) => { const s = d.toString(); if (!/Debugger|For help/.test(s)) console.log('[main:err]', s.trim().slice(0, 400)); });
const page = await app.firstWindow({ timeout: 60000 });
const logs = [];
page.on('console', (m) => { if (m.type() === 'error') logs.push(`[main console] ${m.text()}`); });
page.on('pageerror', (e) => logs.push(`[main pageerror] ${e.message}`));
await page.waitForTimeout(6500);

try {
  // Cleanup leftover project with same name.
  const leftover = await page.evaluate(async () => {
    const list = (await (await fetch('/api/projects')).json()).projects;
    const p = list.find((x) => x.name === 'Visual Review Demo');
    if (!p) return false;
    await fetch(`/api/projects/${p.id}`, { method: 'DELETE' });
    return true;
  });
  if (leftover) { await page.reload(); await page.waitForTimeout(6500); }

  // 1. Create project in the prepared workspace via the UI.
  await page.locator('.new-project-btn').click();
  await page.waitForTimeout(400);
  const pm = page.locator('.modal--project');
  await pm.locator('input[type="text"]').nth(0).fill('Visual Review Demo');
  await pm.locator('input[type="text"]').nth(1).fill(demoFolder);
  await pm.locator('textarea').fill('A landing page demo used to verify visual UI feedback: mark a broken part of my running app and send it to the Frontend developer.');
  await pm.locator('button[type="submit"]').click();
  await page.waitForFunction(() => document.querySelector('.project-pill__name')?.textContent?.includes('Visual Review Demo'), null, { timeout: 20000 });
  await page.waitForTimeout(3800);
  const pid = await page.evaluate(async () => (await (await fetch('/api/projects')).json()).projects.find((p) => p.name === 'Visual Review Demo').id);

  // 2. Configure Mia to OpenCode low for a real low-cost fix run.
  await page.evaluate(async ({ pid }) => {
    await fetch(`/api/projects/${pid}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ agent: { id: 'frontend', modelId: 'opencode:ollama-cloud/deepseek-v4.1-flash:1214', effort: 'low' } }) });
  }, { pid });
  await page.locator('.desk-label', { hasText: 'Mia Torres' }).click();
  await page.waitForTimeout(1500);
  check('Frontend panel shows Review UI visually button', (await page.locator('.visual-review-btn').count()) === 1);

  // 3. Asking Mia about a visual frontend issue opens the review modal first instead of sending a blind message.
  await page.locator('.composer textarea').fill('There is a visual issue in the free plan card button on the page — the CTA overlaps the "No sign-up" pill. Fix it.');
  await page.locator('.send-btn').click();
  await page.waitForTimeout(600);
  check('Visual issue message opens Visual UI review modal automatically', (await page.locator('.modal--review').count()) === 1);
  const targets = await page.evaluate(async ({ pid }) => (await (await fetch(`/api/projects/${pid}/review-targets`)).json()).targets, { pid });
  const targetUrls = targets.map((t) => (typeof t === 'string' ? t : t?.url)).filter(Boolean);
  check('Review targets detected from project package.json (--port 3987)', targetUrls.includes('http://localhost:3987'), targetUrls.join(', '));
  const ctxText = await page.locator('.review-context__note').innerText();
  check('Original chat note is carried as context', ctxText.includes('free plan card button'));
  await page.screenshot({ path: path.join(out, 'visual-01-modal.png') });

  // 4. Open review window with local URL.
  await page.locator('.modal--review input[type="text"]').fill('http://localhost:3987');
  const [review] = await Promise.all([
    app.waitForEvent('window', { timeout: 15000 }),
    page.locator('.modal--review .btn--primary').click(),
  ]);
  await review.waitForLoadState('domcontentloaded');
  await review.waitForSelector('#nexus-review-host', { timeout: 15000 });
  await review.waitForTimeout(900);
  const reviewTitle = await review.title();
  const hostCount = await review.locator('#nexus-review-host').count();
  check('Dedicated review window loads local app with injected marking overlay', hostCount === 1 && reviewTitle.includes('Lumen Landing'), `${reviewTitle}`);
  await review.screenshot({ path: path.join(out, 'visual-02-review-window.png') });

  // 5. Drag a box around the broken CTA button.
  const box = await review.evaluate(() => {
    const el = document.querySelector('#cta');
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height, vw: innerWidth, vh: innerHeight };
  });
  const x1 = Math.max(4, box.x - 14);
  const y1 = Math.max(4, box.y - 14);
  const x2 = Math.min(box.vw - 4, box.x + box.w + 14);
  const y2 = Math.min(box.vh - 4, box.y + box.h + 14);
  await review.mouse.move(x1, y1);
  await review.mouse.down();
  await review.mouse.move(x2, y2, { steps: 12 });
  await review.mouse.up();
  await review.waitForTimeout(450);
  const composerVisible = await review.locator('#composer').isVisible();
  const selInfo = (await review.locator('#selText').innerText().catch(() => '')) || '';
  check('Marking a region shows composer with selected element info', composerVisible && selInfo.length > 0, selInfo.replace(/\n/g, ' ').slice(0, 110));
  await review.screenshot({ path: path.join(out, 'visual-03-review-marked.png') });

  // 6. Describe and send feedback.
  await review.locator('#desc').fill('The orange CTA button overlaps the "No sign-up" pill and runs past the right edge of the card. Make it full-width below the pill, left-aligned, with no negative offset, wrapping text if needed. Keep Lumen free with no pricing, no login and no account screens.');
  await review.waitForTimeout(250);
  check('Send button enables once a description is entered', !(await review.locator('#sendBtn').isDisabled()));
  await review.locator('#sendBtn').click();
  await review.waitForTimeout(3500);
  const reviewText = await review.evaluate(() => {
    const root = document.querySelector('#nexus-review-host')?.shadowRoot;
    if (!root) return 'NO HOST';
    const parts = [];
    for (const child of Array.from(root.children)) {
      if (child.tagName === 'STYLE' || child.tagName === 'SCRIPT') continue;
      parts.push(child.textContent || '');
    }
    return parts.join(' ');
  });
  console.log('REVIEW OVERLAY TEXT AFTER SEND:', reviewText.replace(/\s+/g, ' ').slice(0, 240));
  await review.screenshot({ path: path.join(out, 'visual-04-review-sent.png') });
  const sentOk = reviewText.includes('Feedback sent to');
  check('Review window confirms feedback was delivered to Mia', sentOk);
  if (!sentOk) throw new Error('Feedback was not delivered — see overlay text above.');

  // 7. Main window: visual feedback message with annotated screenshot appears, and Mia starts working.
  await page.waitForSelector('.msg--visual', { timeout: 15000 });
  await page.waitForTimeout(1600);
  const visualUi = await page.evaluate(() => ({
    img: document.querySelector('.msg__visual-shot img')?.getAttribute('src') || '',
    desc: document.querySelector('.msg__visual-body p')?.textContent || '',
    meta: document.querySelector('.msg__visual-meta')?.textContent || '',
    working: !!document.querySelector('.send-btn--stop'),
    cloud: [...document.querySelectorAll('.thought-cloud')].map((e) => e.innerText),
  }));
  check('Main panel shows visual feedback card (screenshot + description + element metadata)', visualUi.img.includes('/asset?path=') && visualUi.desc.includes('overlaps') && visualUi.meta.length > 0, visualUi.meta.replace(/\n/g, ' ').slice(0, 90));
  check('Frontend agent starts working on the marked fix (typing cloud)', visualUi.working, visualUi.cloud.join(' | ').slice(0, 80));
  await page.screenshot({ path: path.join(out, 'visual-05-panel-working.png') });

  const fbInfo = await page.evaluate(async ({ pid }) => {
    const d = await (await fetch(`/api/projects/${pid}`)).json();
    const msgs = d.chats.frontend || [];
    const vis = msgs.find((m) => m.kind === 'visual');
    return { visual: vis?.visual || null, attachments: vis?.attachments || [], active: d.activeRuns.length };
  }, { pid });
  const shotPath = fbInfo.visual?.screenshot ? path.join(demoFolder, fbInfo.visual.screenshot) : '';
  check('Annotated screenshot saved in .nexus/feedback and attached to the visual message', shotPath && fs.existsSync(shotPath) && fs.statSync(shotPath).size > 10000, fbInfo.visual?.screenshot || 'missing');
  if (shotPath && fs.existsSync(shotPath)) fs.copyFileSync(shotPath, path.join(out, 'visual-06-annotated-screenshot.png'));

  // 8. Wait for Mia to finish the fix.
  let done = null;
  const t0 = Date.now();
  while (Date.now() - t0 < 180000) {
    await sleep(1500);
    const st = await page.evaluate(async ({ pid }) => {
      const d = await (await fetch(`/api/projects/${pid}`)).json();
      const msgs = d.chats.frontend || [];
      const last = msgs[msgs.length - 1];
      return { active: d.activeRuns.length, last };
    }, { pid });
    if (st.active === 0 && st.last?.role === 'assistant') { done = st.last; break; }
  }
  check('Frontend agent completes the fix run', done && done.status === 'done', done ? `status=${done.status} in ${Math.round((Date.now() - t0) / 1000)}s` : 'timeout');
  if (done) console.log('AGENT REPLY (first 420 chars):', String(done.content).replace(/\s+/g, ' ').slice(0, 420));
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(out, 'visual-07-fixed-panel.png') });

  const afterHtml = fs.readFileSync(path.join(siteDir, 'index.html'), 'utf8');
  const changed = afterHtml !== beforeHash;
  check('Agent edited the frontend file in the workspace', changed, changed ? 'site/index.html updated' : 'file unchanged');
  if (changed) {
    const stillBroken = /left:168px|top:-14px|white-space:nowrap/.test(afterHtml);
    check('Broken CTA CSS was corrected (no negative offset/overlap rule remains)', !stillBroken, stillBroken ? 'old rule still present' : 'CTA layout rule fixed');
  }
  // Reload review window to visually verify the fixed page if it is still open.
  if (changed) {
    await review.locator('#successReload').click().catch(() => {});
    await review.waitForTimeout(1400);
    await review.screenshot({ path: path.join(out, 'visual-08-review-fixed.png') });
    const newBox = await review.evaluate(() => {
      const el = document.querySelector('#cta');
      const card = document.querySelector('.plan-card');
      if (!el || !card) return null;
      const r = el.getBoundingClientRect();
      const c = card.getBoundingClientRect();
      return { leftGap: Math.round(r.left - c.left), rightOverflow: Math.round(r.right - c.right), overlapsTrial: false, h: Math.round(r.height) };
    });
    check('Reloaded page renders CTA without overflowing the card', newBox && newBox.rightOverflow <= 2 && newBox.leftGap >= 0, JSON.stringify(newBox));
  }

  // 9. Cleanup test project (workspace folder is disposable; ignore transient locks).
  await page.evaluate(async ({ pid }) => { await fetch(`/api/projects/${pid}`, { method: 'DELETE' }); }, { pid });
  try {
    fs.rmSync(demoFolder, { recursive: true, force: true });
  } catch {
    /* ignored dev folder */
  }
} catch (err) {
  console.error('VISUAL E2E ERROR:', err.message);
  await page.screenshot({ path: path.join(out, 'visual-e2e-error.png') }).catch(() => {});
  check('Visual review E2E completed without exception', false, err.message);
}

const failed = results.filter((r) => !r.ok);
console.log(`\nSUMMARY: ${results.length - failed.length}/${results.length} passed`);
if (logs.length) console.log('LOGS:', logs.slice(0, 10).join('\n'));
await app.close();
server.close();
process.exit(failed.length ? 1 : 0);
