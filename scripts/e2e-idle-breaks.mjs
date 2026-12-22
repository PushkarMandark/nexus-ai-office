// Idle breaks E2E: agents walk from their desks to the center-front break corner for
// water, tea from the vending machine, lunch or a nap — then walk back. Pure UI, zero tokens.
// Also verifies breaks cancel when work arrives and custom desks wrap around the break corner.
import { _electron as electron } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const out = path.join(process.cwd(), 'screenshots');
fs.mkdirSync(out, { recursive: true });
const dir = path.join(process.cwd(), 'data', 'workspaces', `idle-breaks-${Date.now()}`);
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
await page.waitForTimeout(6500);
let pid = null;

try {
  /* ---------- 1. Disposable fresh floor ---------- */
  pid = await page.evaluate(async (folder) => {
    const res = await fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Idle Break Sandbox',
        description: 'Disposable project for verifying idle-agent breaks: water, tea from the vending machine, lunch and a nap.',
        folder,
      }),
    });
    return (await res.json()).project?.id || null;
  }, dir);
  check('Disposable project created', Boolean(pid), pid || 'failed');
  await page.reload();
  await page
    .waitForFunction(() => document.querySelector('.project-pill__name')?.textContent?.includes('Idle Break Sandbox'), null, { timeout: 20000 })
    .catch(() => {});
  await page.waitForTimeout(3000);
  const fresh = await page.evaluate(() => ({
    labels: document.querySelectorAll('.desk-label').length,
    extras: Boolean(document.querySelector('.office-scene.has-extras')),
  }));
  check('Fresh 10-agent floor loaded with all desk boxes', fresh.labels === 10 && !fresh.extras, JSON.stringify(fresh));

  /* ---------- 2. Autonomous idle breaks (no forcing) ---------- */
  const walkInfo = await (async () => {
    const start = Date.now();
    let boxA = null;
    let agentId = null;
    while (Date.now() - start < 34000) {
      const handle = await page.evaluate(() => {
        const el = document.querySelector('.break-bubble[data-phase="walk"]');
        if (!el) return null;
        const r = el.querySelector('.break-bubble__badge')?.getBoundingClientRect();
        return r
          ? {
              id: el.getAttribute('data-agent'),
              aria: el.getAttribute('aria-label'),
              x: r.x + r.width / 2,
              y: r.y + r.height / 2,
            }
          : null;
      });
      if (handle) {
        boxA = handle;
        agentId = handle.id;
        break;
      }
      await sleep(250);
    }
    if (!boxA) return null;
    await sleep(900);
    const boxB = await page.evaluate((id) => {
      const el = [...document.querySelectorAll('.break-bubble')].find((e) => e.getAttribute('data-agent') === id);
      if (!el) return null;
      const r = el.querySelector('.break-bubble__badge')?.getBoundingClientRect();
      return r
        ? {
            phase: el.getAttribute('data-phase'),
            aria: el.getAttribute('aria-label'),
            x: r.x + r.width / 2,
            y: r.y + r.height / 2,
          }
        : null;
    }, agentId);
    return { boxA, boxB, elapsedMs: Date.now() - start };
  })();
  const moved = walkInfo?.boxB ? Math.hypot(walkInfo.boxB.x - walkInfo.boxA.x, walkInfo.boxB.y - walkInfo.boxA.y) : 0;
  check(
    'Idle agents autonomously leave their desks for the break corner',
    Boolean(walkInfo),
    walkInfo ? `"${walkInfo.boxA.aria}" after ${(walkInfo.elapsedMs / 1000).toFixed(1)}s` : 'no break bubble within 34s'
  );
  check(
    'Walker badge moves across the floor while walking',
    Boolean(walkInfo?.boxB) && (moved > 4 || walkInfo.boxB.phase === 'doing'),
    `moved=${moved.toFixed(1)}px in 0.9s · phase=${walkInfo?.boxB?.phase}`
  );
  const awayTexts = await page.evaluate(() =>
    [...document.querySelectorAll('.desk-label.is-away')].map((e) => ({
      name: e.querySelector('.desk-label__name')?.textContent,
      status: e.querySelector('.desk-label__status')?.textContent,
    }))
  );
  check(
    'Desk box of an away agent shows the break status',
    awayTexts.length >= 1 &&
      awayTexts.every((t) =>
        /^Away · (water cooler|tea from the vending machine|eating lunch|power nap|cooking a snack in the kitchen|playing table tennis|playing video games|playing arcade games)$/.test(
          t.status || ''
        )
      ),
    awayTexts.map((t) => `${t.name}: ${t.status}`).join(' | ') || 'none'
  );
  const detail = await page.evaluate(async ({ pid }) => (await (await fetch(`/api/projects/${pid}`)).json()), { pid });
  const chatCount = Object.values(detail.chats || {}).reduce((n, l) => n + (Array.isArray(l) ? l.length : 0), 0);
  check(
    'Breaks are local UI only — zero chat messages / model runs',
    chatCount === 0 && (detail.activeRuns || []).length === 0,
    `messages=${chatCount} activeRuns=${(detail.activeRuns || []).length}`
  );
  await page.screenshot({ path: path.join(out, 'idle-00-autonomous.png') });

  /* ---------- 3. All four activities together ---------- */
  await page.evaluate(() => {
    const go = (detail) => window.dispatchEvent(new CustomEvent('nexus:break', { detail }));
    go({ clear: true });
    go({ agentId: 'qa', kind: 'water' });
    go({ agentId: 'devops', kind: 'tea' });
    go({ agentId: 'whitehat', kind: 'lunch' });
    go({ agentId: 'game-designer', kind: 'nap' });
  });
  let fourOk = true;
  try {
    await page.waitForFunction(
      () => new Set([...document.querySelectorAll('.break-bubble.is-doing')].map((e) => e.getAttribute('data-kind'))).size >= 4,
      null,
      { timeout: 26000 }
    );
  } catch {
    fourOk = false;
  }
  await page.waitForTimeout(700);
  const doing = await page.evaluate(() => {
    const stage = document.querySelector('.stage')?.getBoundingClientRect();
    const badges = [...document.querySelectorAll('.break-bubble.is-doing')].map((el) => {
      const r = el.querySelector('.break-bubble__badge')?.getBoundingClientRect();
      return {
        kind: el.getAttribute('data-kind'),
        aria: el.getAttribute('aria-label'),
        x: r ? r.x + r.width / 2 : 0,
        y: r ? r.y + r.height / 2 : 0,
      };
    });
    const away = [...document.querySelectorAll('.desk-label.is-away')].map((e) => ({
      name: e.querySelector('.desk-label__name')?.textContent,
      status: e.querySelector('.desk-label__status')?.textContent,
    }));
    return {
      stage: stage ? { x: stage.x, y: stage.y, w: stage.width, h: stage.height } : null,
      badges,
      away,
      labels: document.querySelectorAll('.desk-label').length,
      breakBubbles: document.querySelectorAll('.break-bubble').length,
    };
  });
  const kinds = doing.badges.map((b) => b.kind).sort().join(',');
  check('All four break activities run together at the break corner', fourOk && kinds === 'lunch,nap,tea,water' && doing.badges.length === 4, kinds || 'none');
  const expectedAria = {
    water: /Sipping cold water/,
    tea: /Tea from the vending machine/,
    lunch: /Eating lunch/,
    nap: /Taking a power nap/,
  };
  check(
    'Each activity shows its own bubble label',
    doing.badges.every((b) => expectedAria[b.kind]?.test(b.aria || '')),
    doing.badges.map((b) => b.aria).join(' | ')
  );
  check(
    'Away status on desk boxes names the activity',
    doing.away.some((a) => a.name === 'Priya Nair' && a.status === 'Away · water cooler') &&
      doing.away.some((a) => a.name === 'Sofia Lindqvist' && a.status === 'Away · tea from the vending machine') &&
      doing.away.some((a) => a.name === 'Zara Hassan' && a.status === 'Away · eating lunch') &&
      doing.away.some((a) => a.name === 'Leo Martins' && a.status === 'Away · power nap'),
    doing.away.map((a) => `${a.name}: ${a.status}`).join(' | ')
  );
  check('All 10 desk boxes remain on the floor while agents are away', doing.labels === 10 && doing.breakBubbles === 4, `labels=${doing.labels} bubbles=${doing.breakBubbles}`);
  const inCorner =
    doing.stage &&
    doing.badges.every(
      (b) =>
        b.x > doing.stage.x + doing.stage.w * 0.15 &&
        b.x < doing.stage.x + doing.stage.w * 0.75 &&
        b.y > doing.stage.y + doing.stage.h * 0.5 &&
        b.y < doing.stage.y + doing.stage.h * 0.98
    );
  check(
    'Break badges cluster at the center-front break corner',
    Boolean(inCorner),
    doing.badges.map((b) => `${b.kind}@${Math.round(b.x)},${Math.round(b.y)}`).join(' ')
  );
  await page.screenshot({ path: path.join(out, 'idle-01-all-four.png') });

  /* ---------- 4. Quick round trip: desk → activity → desk ---------- */
  await page.evaluate(() => {
    const go = (detail) => window.dispatchEvent(new CustomEvent('nexus:break', { detail }));
    go({ clear: true });
    go({ agentId: 'whitehat', kind: 'water', stayMs: 1500, speed: 6 });
  });
  let cycleOk = true;
  try {
    await page.waitForFunction(
      () => document.querySelector('.break-bubble[data-agent="whitehat"][data-kind="water"][data-phase="doing"]'),
      null,
      { timeout: 8000 }
    );
  } catch {
    cycleOk = false;
  }
  const awayMid = await page.evaluate(() => {
    const el = [...document.querySelectorAll('.desk-label')].find((e) => e.querySelector('.desk-label__name')?.textContent === 'Zara Hassan');
    return { away: el?.classList.contains('is-away'), status: el?.querySelector('.desk-label__status')?.textContent };
  });
  check('Agent walks out, reaches the water cooler and is marked away', cycleOk && awayMid.away === true && awayMid.status === 'Away · water cooler', JSON.stringify(awayMid));
  await page.screenshot({ path: path.join(out, 'idle-02-quick-return.png') });
  let returned = true;
  try {
    await page.waitForFunction(() => !document.querySelector('.break-bubble[data-agent="whitehat"]'), null, { timeout: 9000 });
  } catch {
    returned = false;
  }
  await page.waitForTimeout(350);
  const afterMid = await page.evaluate(() => {
    const el = [...document.querySelectorAll('.desk-label')].find((e) => e.querySelector('.desk-label__name')?.textContent === 'Zara Hassan');
    return { away: el?.classList.contains('is-away'), status: el?.querySelector('.desk-label__status')?.textContent };
  });
  check('Agent walks back and sits down at the desk after the break', returned && afterMid.away === false && !/^Away/.test(afterMid.status || ''), JSON.stringify(afterMid));
  const detail2 = await page.evaluate(async ({ pid }) => (await (await fetch(`/api/projects/${pid}`)).json()), { pid });
  const chatCount2 = Object.values(detail2.chats || {}).reduce((n, l) => n + (Array.isArray(l) ? l.length : 0), 0);
  check('Full break cycle produced no chat messages / CLI runs', chatCount2 === 0 && (detail2.activeRuns || []).length === 0, `messages=${chatCount2}`);

  /* ---------- 5. Starting work cancels a break ---------- */
  await page.evaluate(async ({ pid }) => {
    await fetch(`/api/projects/${pid}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ agent: { id: 'frontend', modelId: 'opencode:ollama-cloud/deepseek-v4.1-flash:1214', effort: 'low' } }),
    });
  }, { pid });
  await page.evaluate(() => {
    const go = (detail) => window.dispatchEvent(new CustomEvent('nexus:break', { detail }));
    go({ clear: true });
    go({ agentId: 'frontend', kind: 'tea', stayMs: 60000, speed: 6 });
  });
  await page.waitForSelector('.break-bubble[data-agent="frontend"]', { timeout: 5000 }).catch(() => {});
  const runRes = await page.evaluate(async ({ pid }) => {
    const res = await fetch(`/api/projects/${pid}/agents/frontend/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'Reply with the single word: pong' }),
    });
    return { status: res.status, body: await res.json().catch(() => ({})) };
  }, { pid });
  let cancelled = true;
  try {
    await page.waitForFunction(
      () => !document.querySelector('.break-bubble[data-agent="frontend"]') && document.querySelectorAll('.desk-label.is-working').length >= 1,
      null,
      { timeout: 8000 }
    );
  } catch {
    cancelled = false;
  }
  const workingMid = await page.evaluate(() => ({
    away: [...document.querySelectorAll('.desk-label.is-away')].map((e) => e.querySelector('.desk-label__name')?.textContent),
    working: [...document.querySelectorAll('.desk-label.is-working')].map((e) => e.querySelector('.desk-label__name')?.textContent),
  }));
  check(
    'Giving work to an agent on break brings them straight back to work',
    runRes.status === 202 && cancelled && workingMid.working.includes('Mia Torres') && !workingMid.away.includes('Mia Torres'),
    `run=${runRes.status} working=${workingMid.working.join(',')} away=${workingMid.away.join(',')}`
  );
  await page.evaluate(async ({ pid }) => {
    await fetch(`/api/projects/${pid}/agents/frontend/stop`, { method: 'POST' });
  }, { pid }).catch(() => {});
  await page.waitForFunction(() => document.querySelectorAll('.desk-label.is-working').length === 0, null, { timeout: 10000 }).catch(() => {});
  await page.screenshot({ path: path.join(out, 'idle-03-after-work.png') });

  /* ---------- 6. Custom desks wrap around the break corner ---------- */
  const hired = await page.evaluate(async ({ pid }) => {
    const mk = (name, role) => ({
      name,
      age: 29,
      gender: 'Prefer not to say',
      role,
      summary: `Verifies the break-corner seating layout as ${role}.`,
      jdTemplateId: null,
      avatarId: 'analyst',
      dressColor: '#0f766e',
      skillsText: 'Layout, testing',
      tasksText: 'Verify wrap-around desks',
      githubText: '',
    });
    const out = [];
    for (const [name, role] of [
      ['Nora Vale', 'QA Automation Engineer'],
      ['Theo Marsh', 'Data Analyst'],
    ]) {
      const res = await fetch(`/api/projects/${pid}/employees`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(mk(name, role)),
      });
      const data = await res.json();
      out.push(data.agent ? { id: data.agent.id, name: data.agent.name, row: data.agent.row, col: data.agent.col } : { error: data.error, status: res.status });
    }
    return out;
  }, { pid });
  check(
    'Custom desks wrap around the center break corner (row 2: seat 2 then seat 4)',
    hired.length === 2 && hired[0].row === 2 && hired[0].col === 1 && hired[1].row === 2 && hired[1].col === 3,
    hired.map((h) => `${h.name}: r${h.row}c${h.col}`).join(' | ')
  );
  await page.reload();
  await page.waitForFunction(() => document.querySelector('.project-pill__name')?.textContent?.includes('Idle Break Sandbox'), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(4500);
  const customCount = await page.evaluate(() => ({
    labels: document.querySelectorAll('.desk-label').length,
    extras: Boolean(document.querySelector('.office-scene.has-extras')),
  }));
  check('Floor grows an extra row around the break corner for custom hires', customCount.labels === 12 && customCount.extras, JSON.stringify(customCount));
  if (hired[0]?.id) {
    await page.evaluate((id) => {
      const go = (detail) => window.dispatchEvent(new CustomEvent('nexus:break', { detail }));
      go({ clear: true });
      go({ agentId: id, kind: 'lunch', stayMs: 2600, speed: 6 });
    }, hired[0].id);
    let customOk = true;
    try {
      await page.waitForFunction((id) => document.querySelector(`.break-bubble[data-agent="${id}"][data-kind="lunch"][data-phase="doing"]`), hired[0].id, { timeout: 10000 });
    } catch {
      customOk = false;
    }
    const customAway = await page.evaluate((id) => {
      const b = document.querySelector(`.break-bubble[data-agent="${id}"]`);
      const l = [...document.querySelectorAll('.desk-label')].find((e) => e.querySelector('.desk-label__name')?.textContent === 'Nora Vale');
      return { phase: b?.getAttribute('data-phase'), aria: b?.getAttribute('aria-label'), status: l?.querySelector('.desk-label__status')?.textContent };
    }, hired[0].id);
    check(
      'Custom employee beside the break corner walks over for lunch',
      customOk && customAway.phase === 'doing' && /Eating lunch/.test(customAway.aria || '') && customAway.status === 'Away · eating lunch',
      JSON.stringify(customAway)
    );
    await page.screenshot({ path: path.join(out, 'idle-04-custom-lunch.png') });
  }

  await page.evaluate(async ({ pid }) => {
    await fetch(`/api/projects/${pid}`, { method: 'DELETE' });
  }, { pid });
  await sleep(1000);
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    /* disposable folder under ignored data/workspaces */
  }
} catch (err) {
  console.error('IDLE BREAKS E2E ERROR:', err.message);
  await page.screenshot({ path: path.join(out, 'idle-error.png') }).catch(() => {});
  if (pid) {
    await page.evaluate(async ({ pid }) => {
      await fetch(`/api/projects/${pid}`, { method: 'DELETE' });
    }, { pid }).catch(() => {});
  }
  check('Idle breaks E2E completed without exception', false, err.message);
}

const failed = results.filter((r) => !r.ok);
console.log(`\nSUMMARY: ${results.length - failed.length}/${results.length} passed`);
if (logs.length) console.log('BROWSER LOGS:', logs.slice(0, 6).join(' | '));
await app.close();
process.exit(failed.length ? 1 : 0);
