// Super Office E2E: gated pipelines in catalog, lights-off night mode, kitchen / TT / video-game
// idle activities, 360° UI viewer in Frame Studio, and the secure-terminal approval flow
// (password bubble -> masked terminal -> one-time secret -> continuation, plus deny).
import { _electron as electron } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const out = path.join(process.cwd(), 'screenshots');
fs.mkdirSync(out, { recursive: true });
const dir = path.join(process.cwd(), 'data', 'workspaces', `super-office-${Date.now()}`);
const SECRET = 'St4ging-QA-Secret!';
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const app = await electron.launch({ args: ['.'], cwd: process.cwd(), timeout: 60000 });
const page = await app.firstWindow({ timeout: 60000 });
const logs = [];
page.on('console', (m) => {
  if (m.type() === 'error') logs.push(`[console] ${m.text()}`);
});
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
await page.waitForTimeout(7000);
let pid = null;

const selectProjectCard = async (name) => {
  const card = page.locator('.project-card', { hasText: name }).first();
  await card.click();
  await page.waitForFunction((n) => document.querySelector('.project-pill__name')?.textContent?.includes(n), name, { timeout: 15000 });
  await page.waitForTimeout(4200);
};

try {
  /* ---------- 1. Disposable fresh project ---------- */
  pid = await page.evaluate(async (folder) => {
    const res = await fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Super Office QA',
        description: 'Disposable floor for the super-office E2E: gated pipelines, night mode, kitchen, TT, video games, 360 UI and approvals.',
        folder,
      }),
    });
    return (await res.json()).project?.id || null;
  }, dir);
  check('Disposable project created', Boolean(pid), pid || 'failed');
  await page.reload();
  await page.waitForFunction(() => document.querySelector('.project-pill__name')?.textContent?.includes('Super Office QA'), null, { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(3200);

  /* ---------- 2. Gated pipelines exposed in the live catalog ---------- */
  const catalog = await page.evaluate(async () => {
    const c = await (await fetch('/api/catalog')).json();
    return (c.agents || []).map((a) => ({ id: a.id, gates: (a.gates || []).length, names: (a.gates || []).map((g) => g.name), steps: (a.pipeline || []).length, skills: (a.skills || []).length, github: (a.github || []).length }));
  });
  const minGates = Math.min(...catalog.map((a) => a.gates));
  const gameAgent = catalog.find((a) => a.id === 'game-designer');
  check(
    'All 10 built-in agents expose gated pipelines (≥7 gates each)',
    catalog.length === 10 && minGates >= 7 && catalog.every((a) => a.steps >= 7 && a.steps === a.gates),
    `${catalog.map((a) => `${a.id}:${a.gates}`).join(' ')}`
  );
  check(
    'Mesh-development gate + 360° turntable gate embedded for Game Designer',
    Boolean(gameAgent && gameAgent.names.some((n) => /Mesh gate/i.test(n)) && gameAgent.github >= 8),
    gameAgent ? `${gameAgent.gates} gates · ${gameAgent.skills} skills · ${gameAgent.github} sources` : 'missing'
  );

  /* ---------- 3. Lights-off night mode ---------- */
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('nexus:break', { detail: { clear: true } })));
  await page.waitForTimeout(500);
  await page.locator('.view-btn--night').click();
  await page.waitForTimeout(1500);
  const night = await page.evaluate(() => ({
    scene: document.querySelector('.office-scene')?.classList.contains('is-night'),
    stage: document.querySelector('.stage')?.classList.contains('is-night'),
    pressed: document.querySelector('.view-btn--night')?.getAttribute('aria-pressed'),
  }));
  check('Lights-off mode darkens the office (only monitors glow)', night.scene && night.stage && night.pressed === 'true', JSON.stringify(night));
  await page.screenshot({ path: path.join(out, 'super-00-night.png') });
  await page.locator('.view-btn--night').click();
  await page.waitForTimeout(900);
  check('Lights come back on', await page.evaluate(() => !document.querySelector('.office-scene')?.classList.contains('is-night')));

  /* ---------- 4. Kitchen snack, table tennis and video games ---------- */
  await page.evaluate(() => {
    const go = (detail) => window.dispatchEvent(new CustomEvent('nexus:break', { detail }));
    go({ clear: true });
    go({ agentId: 'qa', kind: 'snack' });
    go({ agentId: 'devops', kind: 'tt' });
    go({ agentId: 'whitehat', kind: 'tt' });
    go({ agentId: 'game-designer', kind: 'game' });
    go({ agentId: 'composer', kind: 'game' });
  });
  let fiveOk = true;
  try {
    await page.waitForFunction(() => document.querySelectorAll('.break-bubble.is-doing').length >= 5, null, { timeout: 30000 });
  } catch {
    fiveOk = false;
  }
  await page.waitForTimeout(700);
  const acts = await page.evaluate(() => ({
    bubbles: [...document.querySelectorAll('.break-bubble.is-doing')].map((e) => ({ kind: e.getAttribute('data-kind'), aria: e.getAttribute('aria-label') })),
    away: [...document.querySelectorAll('.desk-label.is-away')].map((e) => e.querySelector('.desk-label__name')?.textContent + ': ' + e.querySelector('.desk-label__status')?.textContent),
  }));
  const kinds = acts.bubbles.map((b) => b.kind).sort().join(',');
  check('Free agents cook a snack, play table tennis (2) and play video games (2)', fiveOk && kinds === 'game,game,snack,tt,tt', kinds || 'none');
  check(
    'New activities show named statuses and bubbles',
    acts.away.some((t) => /cooking a snack in the kitchen/.test(t)) &&
      acts.away.some((t) => /playing table tennis/.test(t)) &&
      acts.away.some((t) => /playing video games|playing arcade games/.test(t)) &&
      acts.bubbles.some((b) => /Cooking a snack/.test(b.aria)) &&
      acts.bubbles.some((b) => /Playing table tennis/.test(b.aria)) &&
      acts.bubbles.some((b) => /Playing video games|Playing the arcade/.test(b.aria)),
    acts.away.join(' | ').slice(0, 180)
  );
  await page.screenshot({ path: path.join(out, 'super-01-activities.png') });
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('nexus:break', { detail: { clear: true } })));

  /* ---------- 5. 360° UI viewer in Frame Studio (on the Lumen demo) ---------- */
  await selectProjectCard('Lumen — AI Habit Coach');
  await page.locator('.tool-btn', { hasText: 'Frames' }).click();
  await page.waitForTimeout(2200);
  await page.locator('.fs-toggle--360').click();
  await page.waitForTimeout(1200);
  const u360 = await page.evaluate(() => ({
    exists: Boolean(document.querySelector('.ui360')),
    slices: document.querySelectorAll('.ui360__slice').length,
    yaw: Number(document.querySelector('.ui360')?.getAttribute('data-yaw') || 0),
    badge: document.querySelector('.ui360__badge')?.textContent || '',
  }));
  const box = await page.locator('.ui360').boundingBox();
  if (box) {
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.45);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.5 + 170, box.y + box.height * 0.45 + 20, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(450);
  }
  const yawAfter = await page.evaluate(() => Number(document.querySelector('.ui360')?.getAttribute('data-yaw') || 0));
  check('360° UI viewer wraps the frame on a curved 3D screen (13 slices)', u360.exists && u360.slices === 13 && /360° UI/.test(u360.badge), JSON.stringify(u360));
  check('Dragging orbits the UI in real time (yaw changes)', Math.abs(yawAfter - u360.yaw) > 20, `${u360.yaw}° → ${yawAfter}°`);
  await page.screenshot({ path: path.join(out, 'super-02-ui360.png') });
  await page.locator('.ui360__btn', { hasText: 'Reset' }).click().catch(() => {});
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);

  /* ---------- 6. Approval flow: ask -> bubble -> secure terminal -> secret -> continuation ---------- */
  await selectProjectCard('Super Office QA');
  await page.evaluate(async ({ pid }) => {
    await fetch(`/api/projects/${pid}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ agent: { id: 'frontend', modelId: 'opencode:ollama-cloud/deepseek-v4.1-flash:1214', effort: 'low' } }),
    });
  }, { pid });

  const askPrompt = (title, prompt, why, kind = 'password') =>
    `Use the Nexus user-approval protocol. Ask me for this approval. Reply with ONLY one [[nexus-approval]] block and nothing else, exactly like this:\n[[nexus-approval]]\n${JSON.stringify({ kind, title, prompt, why })}\n[[/nexus-approval]]`;

  const waitApproval = async (timeoutMs = 90000) => {
    const t0 = Date.now();
    let last = null;
    while (Date.now() - t0 < timeoutMs) {
      last = await page.evaluate(async ({ pid }) => {
        const d = await (await fetch(`/api/projects/${pid}`)).json();
        const msgs = d.chats.frontend || [];
        return { active: d.activeRuns.length, approval: d.project.agents.frontend?.approval || null, lastMsg: msgs[msgs.length - 1] || null };
      }, { pid });
      if (last.approval?.status === 'pending' && last.lastMsg?.role === 'assistant') return last;
      await sleep(1300);
    }
    return last;
  };
  // The completed continuation opens the usual task report dialog; put it off before the next flow.
  const dismissReport = async () => {
    for (let i = 0; i < 4; i++) {
      const close = page.locator('.modal--report .modal__close');
      if (!(await close.count())) return;
      await close.first().click({ timeout: 2500 }).catch(() => {});
      await sleep(500);
    }
  };
  const waitRunQuiet = async (timeoutMs = 45000) => {
    const t0 = Date.now();
    let last = null;
    while (Date.now() - t0 < timeoutMs) {
      last = await page.evaluate(async ({ pid }) => {
        const d = await (await fetch(`/api/projects/${pid}`)).json();
        const msgs = d.chats.frontend || [];
        return { active: d.activeRuns.filter((r) => r.agentId === 'frontend').length, lastMsg: msgs[msgs.length - 1] || null, msgs: msgs.slice(-3) };
      }, { pid });
      if (last.active === 0 && last.lastMsg?.role === 'assistant') return last;
      await sleep(1400);
    }
    return last;
  };

  await page.evaluate(async ({ pid, message }) => {
    await fetch(`/api/projects/${pid}/agents/frontend/run`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message }) });
  }, { pid, message: askPrompt('Staging DB password', 'Enter the staging database password so I can apply migrations.', 'Needed to connect to staging.', 'password') });
  const askState = await waitApproval();
  check(
    'Agent asks for a password via the Nexus approval protocol (block hidden from chat)',
    askState?.approval?.kind === 'password' && askState?.approval?.title === 'Staging DB password' && !String(askState?.lastMsg?.content || '').includes('nexus-approval'),
    askState?.approval ? `${askState.approval.kind}: ${askState.approval.title}` : 'no approval'
  );

  let bubbleOk = true;
  try {
    await page.waitForSelector('.approval-cloud[data-agent="frontend"]', { timeout: 12000 });
  } catch {
    bubbleOk = false;
  }
  const bubble = await page.evaluate(() => ({
    cloud: document.querySelector('.approval-cloud[data-agent="frontend"]')?.textContent?.replace(/\s+/g, ' ').trim() || '',
    btn: document.querySelector('.approval-cloud[data-agent="frontend"] .approval-cloud__btn')?.textContent?.trim() || '',
    label: document.querySelectorAll('.desk-label.is-approval').length,
    chip: document.querySelector('.tool-btn--approval')?.textContent?.replace(/\s+/g, ' ').trim() || '',
  }));
  check('A message bubble with an Open terminal button appears over the agent', bubbleOk && /Open terminal/.test(bubble.btn) && /needs a secret/i.test(bubble.cloud), JSON.stringify(bubble).slice(0, 200));
  check('Desk box + top bar highlight the pending approval', bubble.label === 1 && /1 approval/.test(bubble.chip), `label=${bubble.label} chip="${bubble.chip}"`);
  await page.screenshot({ path: path.join(out, 'super-03-approval-bubble.png') });

  await page.locator('.approval-cloud[data-agent="frontend"] .approval-cloud__btn').click();
  await page.waitForSelector('.modal--terminal', { timeout: 6000 });
  const term = await page.evaluate(() => ({
    type: document.querySelector('.modal--terminal input')?.getAttribute('type'),
    text: document.querySelector('.modal--terminal')?.textContent?.replace(/\s+/g, ' ').slice(0, 260),
    hasDeny: Boolean(document.querySelector('.terminal__deny')),
    hasApprove: Boolean(document.querySelector('.terminal__approve')),
  }));
  check('Open terminal opens the masked secure terminal with the request details', term.type === 'password' && /Staging DB password/.test(term.text || '') && term.hasDeny && term.hasApprove, `type=${term.type}`);
  await page.locator('.modal--terminal input').fill(SECRET);
  await page.screenshot({ path: path.join(out, 'super-04-secure-terminal.png') });
  await page.locator('.terminal__approve').click();
  let modalClosed = true;
  try {
    await page.waitForFunction(() => !document.querySelector('.modal--terminal'), null, { timeout: 8000 });
  } catch {
    modalClosed = false;
  }
  await sleep(1200);
  const afterApprove = await page.evaluate(async ({ pid }) => {
    const d = await (await fetch(`/api/projects/${pid}`)).json();
    const msgs = d.chats.frontend || [];
    return {
      approval: d.project.agents.frontend?.approval || null,
      approvalMsg: msgs.filter((m) => m.kind === 'approval').slice(-2),
      active: d.activeRuns.length,
      msgs: msgs.slice(-3),
    };
  }, { pid });
  const approvalMsg = afterApprove.approvalMsg[afterApprove.approvalMsg.length - 1];
  check(
    'Secret is submitted securely and the continuation run starts with approval',
    modalClosed && afterApprove.approval === null && approvalMsg?.role === 'user' && /secret provided privately/i.test(approvalMsg?.content || '') && !String(approvalMsg?.content || '').includes(SECRET),
    `active=${afterApprove.active} msg="${String(approvalMsg?.content || '').slice(0, 70)}"`
  );
  const contFinished = await waitRunQuiet(60000);
  const secretLeak = (() => {
    const files = [];
    const walk = (d) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const f = path.join(d, e.name);
        if (e.isDirectory()) walk(f);
        else if (/\.(json|md|txt|log)$/i.test(e.name) && fs.statSync(f).size < 4_000_000 && fs.readFileSync(f, 'utf8').includes(SECRET)) files.push(f);
      }
    };
    walk(path.join(dir, '.nexus'));
    if (fs.existsSync(path.join(dir, 'docs'))) walk(path.join(dir, 'docs'));
    return files;
  })();
  check('Continuation run completes after approval', contFinished?.lastMsg?.role === 'assistant' && contFinished?.lastMsg?.status === 'done', `${contFinished?.lastMsg?.status} · ${String(contFinished?.lastMsg?.content || '').slice(0, 60).replace(/\s+/g, ' ')}`);
  check('Secret never touches project files, chat history or logs', secretLeak.length === 0, secretLeak.length ? secretLeak.join(', ') : 'not found on disk');
  await page.screenshot({ path: path.join(out, 'super-05-after-approval.png') });
  await dismissReport();

  /* ---------- 7. Deny flow ---------- */
  await page.evaluate(async ({ pid, message }) => {
    await fetch(`/api/projects/${pid}/agents/frontend/run`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message }) });
  }, { pid, message: askPrompt('Deploy to production', 'Allow me to run the production deploy command now.', 'Publishes the new release.', 'approval') });
  const askDeny = await waitApproval(90000);
  let denyBubble = true;
  try {
    await page.waitForSelector('.approval-cloud[data-agent="frontend"]', { timeout: 12000 });
  } catch {
    denyBubble = false;
  }
  await page.locator('.approval-cloud[data-agent="frontend"] .approval-cloud__btn').click();
  await page.waitForSelector('.modal--terminal', { timeout: 6000 });
  const denyInputs = await page.locator('.modal--terminal input').count();
  await page.locator('.terminal__deny').click();
  let denyClosed = true;
  try {
    await page.waitForFunction(() => !document.querySelector('.modal--terminal'), null, { timeout: 8000 });
  } catch {
    denyClosed = false;
  }
  await sleep(1200);
  const afterDeny = await page.evaluate(async ({ pid }) => {
    const d = await (await fetch(`/api/projects/${pid}`)).json();
    const msgs = d.chats.frontend || [];
    return { approval: d.project.agents.frontend?.approval || null, lastApprovalMsg: msgs.filter((m) => m.kind === 'approval').slice(-1)[0] || null, active: d.activeRuns.length };
  }, { pid });
  const denyCont = await waitRunQuiet(60000);
  const denyReply = String(denyCont?.lastMsg?.content || '');
  check(
    'Deny works without a password field and tells the agent to use a safe alternative',
    askDeny?.approval?.kind === 'approval' && denyBubble && denyInputs === 0 && denyClosed && afterDeny.approval === null && /Denied: Deploy to production/.test(afterDeny.lastApprovalMsg?.content || '') && denyCont?.lastMsg?.role === 'assistant' && denyCont?.lastMsg?.status === 'done' && /denied|alternative|blocked|not able|cannot|can't|won't/i.test(denyReply),
    `denyMsg="${String(afterDeny.lastApprovalMsg?.content || '').slice(0, 40)}" reply="${denyReply.slice(0, 60).replace(/\s+/g, ' ')}"`
  );

  /* ---------- Cleanup ---------- */
  await page.evaluate(async ({ pid }) => {
    await fetch(`/api/projects/${pid}/agents/frontend/stop`, { method: 'POST' }).catch(() => {});
    await fetch(`/api/projects/${pid}`, { method: 'DELETE' });
  }, { pid });
  await sleep(1200);
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    /* disposable folder under ignored data/workspaces */
  }
} catch (err) {
  console.error('SUPER OFFICE E2E ERROR:', err.message);
  await page.screenshot({ path: path.join(out, 'super-error.png') }).catch(() => {});
  if (pid) {
    await page.evaluate(async ({ pid }) => {
      await fetch(`/api/projects/${pid}`, { method: 'DELETE' });
    }, { pid }).catch(() => {});
  }
  check('Super office E2E completed without exception', false, err.message);
}

const failed = results.filter((r) => !r.ok);
console.log(`\nSUMMARY: ${results.length - failed.length}/${results.length} passed`);
if (logs.length) console.log('PAGE LOGS:', logs.slice(0, 6).join(' | '));
await app.close();
process.exit(failed.length ? 1 : 0);
