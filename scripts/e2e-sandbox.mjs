// Full sandbox E2E: project create, JD template employee, dynamic CLI/model/effort, team task + relay,
// stop run, firing animation/archive, project delete. Uses the built Electron app.
import { _electron as electron } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const out = path.join(process.cwd(), 'screenshots');
fs.mkdirSync(out, { recursive: true });
const SANDBOX_DIR = path.join(process.cwd(), 'data', 'workspaces', `qa-sandbox-${Date.now()}`);
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dismissReport = async () => {
  for (let i = 0; i < 4; i++) {
    const close = page.locator('.modal--report .modal__close');
    if (!(await close.count())) return;
    await close.first().click({ timeout: 2500 }).catch(() => {});
    await sleep(450);
  }
};

const app = await electron.launch({ args: ['.'], cwd: process.cwd(), timeout: 60000 });
const page = await app.firstWindow({ timeout: 60000 });
const logs = [];
const netLog = [];
page.on('console', (m) => { if (m.type() === 'error') logs.push(`[console] ${m.text()}`); });
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
page.on('response', async (r) => {
  const u = r.url();
  if (u.includes('/api/') && r.request().method() !== 'GET') {
    netLog.push(`${r.request().method()} ${u.replace(/^https?:\/\/[^/]+/, '')} -> ${r.status()}`);
  }
});
await page.waitForTimeout(6500);

// Make the test idempotent: remove a leftover QA Sandbox from a previous aborted run.
const leftover = await page.evaluate(async () => {
  const list = (await (await fetch('/api/projects')).json()).projects;
  const p = list.find((x) => x.name === 'QA Sandbox');
  if (!p) return false;
  await fetch(`/api/projects/${p.id}`, { method: 'DELETE' });
  return true;
});
if (leftover) {
  await page.reload();
  await page.waitForTimeout(6500);
}

try {
  /* ---------------- 1. Create project via UI ---------------- */
  await page.locator('.new-project-btn').click();
  await page.waitForTimeout(400);
  const pmodal = page.locator('.modal--project');
  await pmodal.locator('input[type="text"]').nth(0).fill('QA Sandbox');
  await pmodal.locator('input[type="text"]').nth(1).fill(SANDBOX_DIR);
  await pmodal.locator('textarea').fill('A disposable workspace used to verify every Nexus feature end to end: hiring, team relay, stop, fire and cleanup.');
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(out, '01-new-project.png') });
  await pmodal.locator('button[type="submit"]').click();
  let ok = true;
  try { await page.waitForFunction(() => document.querySelector('.project-pill__name')?.textContent?.includes('QA Sandbox'), null, { timeout: 20000 }); } catch { ok = false; }
  check('Create project from UI', ok);
  await page.waitForTimeout(4500);
  const proj = await page.evaluate(async () => (await (await fetch('/api/projects')).json()).projects.map((p) => ({ id: p.id, name: p.name, folder: p.folder })));
  check('Sidebar lists both projects', (await page.locator('.project-card').count()) === 2, `count=${await page.locator('.project-card').count()}`);
  const sandbox = proj.find((p) => p.name === 'QA Sandbox');
  check('Project folder + metadata + playbooks written', sandbox && fs.existsSync(path.join(sandbox.folder, '.nexus', 'project.json')) && fs.existsSync(path.join(sandbox.folder, 'README.md')) && fs.readdirSync(path.join(sandbox.folder, '.nexus', 'playbooks')).length === 10, sandbox?.folder);
  const pid = sandbox.id;
  const labels10 = await page.locator('.desk-label').count();
  check('New floor opens with 10 cubicles / text boxes', labels10 === 10, `labels=${labels10}`);

  /* ---------------- 2. Dynamic CLI / model / effort selects ---------------- */
  const catalogInfo = await page.evaluate(async () => {
    const c = await (await fetch('/api/catalog')).json();
    const by = (p) => c.models.filter((m) => m.provider === p);
    return {
      total: c.models.length,
      codex: by('codex').map((m) => ({ id: m.id, efforts: m.efforts })),
      claude: by('claude').map((m) => m.modelArg),
      opencodeCount: by('opencode').length,
      deepseek: by('opencode').find((m) => m.modelArg === 'ollama-cloud/deepseek-v4.1-flash:1214'),
      bigPickle: by('opencode').find((m) => m.modelArg === 'opencode/big-pickle'),
    };
  });
  check('Live catalog discovers models from all 3 CLIs', catalogInfo.total >= 50 && catalogInfo.codex.length >= 4 && catalogInfo.claude.length >= 8 && catalogInfo.opencodeCount >= 30, JSON.stringify({ total: catalogInfo.total, codex: catalogInfo.codex.length, claude: catalogInfo.claude.length, opencode: catalogInfo.opencodeCount }));
  check('Codex efforts include ultra for GPT-5.6 Terra', catalogInfo.codex.find((m) => m.id === 'codex:gpt-5.6-terra')?.efforts.includes('ultra'));
  check('OpenCode efforts follow models.dev (DeepSeek low/high/max, Big Pickle default-only)', JSON.stringify(catalogInfo.deepseek.efforts) === JSON.stringify(['default', 'low', 'high', 'max']) && JSON.stringify(catalogInfo.bigPickle.efforts) === JSON.stringify(['default']), `deepseek=${catalogInfo.deepseek.efforts.join('/')} pickle=${catalogInfo.bigPickle.efforts.join('/')}`);

  /* ---------------- 3. Add employee from JD template ---------------- */
  await page.locator('.add-employee-btn').click();
  await page.waitForTimeout(500);
  const em = page.locator('.modal--employee');
  const tplSelect = em.locator('.jd-picker select');
  const tplCount = await tplSelect.locator('option').count();
  check('JD template picker lists all 89 role templates (core + extras + studio + game studio)', tplCount === 90, `options=${tplCount}`);
  await tplSelect.selectOption('jd-data-scientist');
  await page.waitForTimeout(300);
  const prefilled = await em.evaluate((el) => {
    const inputs = [...el.querySelectorAll('input[type="text"]')];
    const areas = [...el.querySelectorAll('textarea')];
    return { role: inputs[1]?.value, summary: inputs[2]?.value, skills: areas[0]?.value, tasks: areas[1]?.value.slice(0, 80), github: areas[2]?.value.slice(0, 80) };
  });
  check('Selecting JD template prefills role, summary, skills, responsibilities & GitHub sources', prefilled.role === 'Data Scientist' && prefilled.skills.includes('Python') && prefilled.tasks.includes('Frame product') && prefilled.github.includes('scikit-learn/scikit-learn'), JSON.stringify(prefilled).slice(0, 160));
  await em.locator('input[type="text"]').nth(0).fill('Rohan Das');
  await em.locator('input[type="number"]').fill('31');
  await em.locator('.form-row--equal select').selectOption('Male');
  await em.locator('.avatar-option', { hasText: 'Analyst' }).click();
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(out, '02-employee-jd-template.png') });
  await em.locator('.employee-foot .btn--primary').click();
  await page.waitForFunction(() => document.querySelector('.panel__name-row h2')?.textContent === 'Rohan Das', null, { timeout: 15000 });
  await page.waitForTimeout(1500);
  check('Employee created & panel opens with JD-based agent', ((await page.locator('.panel__role').textContent()) || '').trim().toLowerCase() === 'data scientist');
  const playbookInfo = await page.locator('.playbook summary em').innerText();
  check('Custom playbook generated from JD', playbookInfo.includes('steps') && playbookInfo.includes('sources'), playbookInfo);
  await page.screenshot({ path: path.join(out, '03-employee-created.png') });
  await page.locator('.panel__close').click();
  await page.waitForTimeout(2600);

  const detailAfterHire = await page.evaluate(async ({ pid }) => (await (await fetch(`/api/projects/${pid}`)).json()), { pid });
  const rohan = detailAfterHire.project.customAgents[0];
  check('Custom employee stored with JD fields, row 2 col 1, docs + playbook', rohan?.name === 'Rohan Das' && rohan?.row === 2 && rohan?.col === 1 && rohan?.summary.length > 10 && fs.existsSync(path.join(sandbox.folder, 'docs', 'team', `${rohan.id}.md`)) && fs.existsSync(path.join(sandbox.folder, '.nexus', 'playbooks', `${rohan.id}.md`)), rohan?.id);
  check('Overview shows 11 cubicles + extended floor', (await page.locator('.desk-label').count()) === 11, `labels=${await page.locator('.desk-label').count()}`);
  await page.screenshot({ path: path.join(out, '04-overview-11.png') });

  /* ---------------- 4. Configure CLIs/models/efforts via UI ---------------- */
  await page.locator('.desk-label', { hasText: 'Rohan Das' }).click();
  await page.waitForTimeout(1400);
  await page.locator('.panel .config-grid select').nth(0).selectOption('opencode');
  await page.waitForTimeout(600);
  const selState = await page.evaluate(() => {
    const sels = [...document.querySelectorAll('.panel .config-grid select')];
    return {
      cli: sels[0]?.value,
      model: sels[1]?.value,
      modelOpts: sels[1]?.options.length,
      effort: sels[2]?.value,
      effortOpts: [...(sels[2]?.options || [])].map((o) => o.value),
      preview: document.querySelector('.cli-preview code')?.textContent,
    };
  });
  check('CLI switch prefills OpenCode DeepSeek with valid default effort (high)', selState.cli === 'opencode' && selState.model === 'opencode:ollama-cloud/deepseek-v4.1-flash:1214' && selState.effort === 'high' && selState.preview.includes('#high') && selState.modelOpts === 41, JSON.stringify(selState));
  await page.locator('.panel .config-grid select').nth(2).selectOption('low');
  await page.waitForTimeout(500);
  check('Effort change updates CLI preview', (await page.locator('.cli-preview code').innerText()).endsWith('#low'));
  // Configure backend (Arjun) to OpenCode low for the relay target.
  await page.evaluate(async ({ pid }) => {
    await fetch(`/api/projects/${pid}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ agent: { id: 'backend', modelId: 'opencode:ollama-cloud/deepseek-v4.1-flash:1214', effort: 'low' } }) });
  }, { pid });

  /* ---------------- 5. Team task modal -> custom lead -> relay to Arjun ---------------- */
  await page.locator('.tool-btn', { hasText: 'Team task' }).click();
  await page.waitForTimeout(500);
  const tm = page.locator('.modal--team');
  await tm.locator('.team-lead__pick select').selectOption(rohan.id);
  const teamPrompt = `Create docs/team/team-kickoff.md with a 3-line plan for QA Sandbox (max 45 words total). Then end your answer with EXACTLY this relay block:
[[nexus-relay]]
{"to":"backend","task":"Read docs/team/team-kickoff.md and create docs/backend/kickoff-ack.md with a two-line backend acknowledgement. Keep it tiny.","needsReply":false}
[[/nexus-relay]]`;
  await tm.locator('textarea').fill(teamPrompt);
  await page.screenshot({ path: path.join(out, '05-team-task-modal.png') });
  await tm.locator('.btn--mint').click();
  await page.waitForFunction(() => document.querySelector('.panel__name-row h2')?.textContent === 'Rohan Das', null, { timeout: 10000 });
  await page.waitForTimeout(1600);
  await page.screenshot({ path: path.join(out, '06-team-cloud.png') });
  const cloudMid = await page.locator('.thought-cloud').allInnerTexts();
  check('Thought cloud pops while custom employee works', cloudMid.length > 0, cloudMid.join(' | ').slice(0, 100));

  // Wait until team lead + relayed backend run complete.
  let settled = false;
  let relayOk = false;
  const startWait = Date.now();
  while (Date.now() - startWait < 180000) {
    const st = await page.evaluate(async ({ pid }) => {
      const d = await (await fetch(`/api/projects/${pid}`)).json();
      const lead = d.chats[Object.keys(d.project.customAgents ? { [d.project.customAgents[0].id]: 1 } : {})[0]] || [];
      const backend = d.chats.backend || [];
      return {
        active: d.activeRuns.length,
        leadDone: lead.some((m) => m.role === 'assistant' && m.status === 'done'),
        backendUser: backend.some((m) => m.role === 'user' && m.kind === 'relay'),
        backendDone: backend.some((m) => m.role === 'assistant' && m.status === 'done'),
        leadMsg: lead.filter((m) => m.role === 'assistant').slice(-1)[0] || null,
        backendMsg: backend.filter((m) => m.role === 'assistant').slice(-1)[0] || null,
      };
    }, { pid });
    if (st.leadDone && st.backendUser && st.backendDone && st.active === 0) { settled = true; relayOk = true; break; }
    if (Date.now() - startWait > 15000 && st.leadDone && !st.backendUser && st.active === 0) { settled = true; relayOk = false; break; }
    await page.waitForTimeout(1500);
  }
  check('Team task: lead finishes, relays to backend, backend finishes (no extra tokens for routing)', relayOk, `settled=${settled} waited=${Math.round((Date.now() - startWait) / 1000)}s`);
  const teamResult = await page.evaluate(async ({ pid }) => {
    const d = await (await fetch(`/api/projects/${pid}`)).json();
    const lead = d.chats[d.project.customAgents[0].id] || [];
    return {
      leadUserKind: lead.find((m) => m.role === 'user')?.kind,
      leadRelays: (lead.filter((m) => m.role === 'assistant').slice(-1)[0] || {}).relays || null,
      backendUserKind: (d.chats.backend || []).find((m) => m.role === 'user')?.kind,
    };
  }, { pid }).catch(() => ({}));
  check('Team task stored lead user kind=team and relay metadata', teamResult.leadUserKind === 'team' && Array.isArray(teamResult.leadRelays) && teamResult.leadRelays[0]?.to === 'backend', JSON.stringify(teamResult).slice(0, 220));
  const kickoff = fs.existsSync(path.join(sandbox.folder, 'docs', 'team', 'team-kickoff.md'));
  const ack = fs.existsSync(path.join(sandbox.folder, 'docs', 'backend', 'kickoff-ack.md'));
  check('Lead + relayed backend both wrote real workspace files', kickoff && ack, `kickoff=${kickoff} ack=${ack}`);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(out, '07-team-done.png') });
  await dismissReport(); // the finished team task opens the report dialog; put it off to continue testing
  await page.locator('.panel__close').click();
  await page.waitForTimeout(2600);

  /* ---------------- 6. Stop a run ---------------- */
  await page.locator('.desk-label', { hasText: 'Rohan Das' }).click();
  await page.waitForTimeout(1300);
  await page.locator('.composer textarea').fill('Write a very long 3500-word fictional story about a robot office. Do not use any tools; just write.');
  await page.locator('.send-btn').click();
  await page.waitForSelector('.send-btn--stop', { timeout: 10000 });
  await page.waitForTimeout(700);
  await page.locator('.send-btn--stop').click();
  let stoppedOk = false;
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(700);
    const st = await page.evaluate(async ({ pid, id }) => { const d = await (await fetch(`/api/projects/${pid}`)).json(); const list = d.chats[id] || []; return { active: d.activeRuns.length, last: list[list.length - 1] }; }, { pid, id: rohan.id });
    if (st.active === 0 && st.last?.role === 'assistant' && st.last?.status === 'stopped') { stoppedOk = true; break; }
    if (st.active === 0 && st.last?.role === 'assistant' && st.last?.status === 'done') break;
  }
  const stoppedMsg = await page.evaluate(async ({ pid, id }) => { const d = await (await fetch(`/api/projects/${pid}`)).json(); const list = d.chats[id] || []; return list[list.length - 1]; }, { pid, id: rohan.id });
  check('Stop button halts a running agent and records stopped status', stoppedOk, `status=${stoppedMsg?.status} · net: ${netLog.filter((l) => /stop|run/.test(l)).slice(-4).join(' ; ')}`);
  if (!stoppedOk) console.log('STOP DEBUG MESSAGE:', JSON.stringify({ status: stoppedMsg?.status, len: (stoppedMsg?.content || '').length, head: (stoppedMsg?.content || '').slice(0, 160) }));
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(out, '08-stopped.png') });

  /* ---------------- 7. Fire employee: confirm -> crying ghost -> archive -> removal ---------------- */
  await page.locator('.fire-btn').click();
  await page.waitForTimeout(400);
  check('Fire confirmation explains archival and keeps workspace files', (await page.locator('.modal--confirm').innerText()).includes('archived'));
  await page.locator('.modal--confirm .btn--danger').click();
  await page.waitForTimeout(1400);
  await page.screenshot({ path: path.join(out, '09-firing-cry.png') });
  const firedState = await page.evaluate(async ({ pid }) => {
    const d = await (await fetch(`/api/projects/${pid}`)).json();
    return {
      customCount: (d.project.customAgents || []).length,
      archived: (d.project.firedCustomAgents || []).map((f) => f.agent.name),
      activeState: d.project.agents['custom-rohan-das-data-scientist'] || null,
    };
  }, { pid });
  const ghostCloud = await page.locator('.thought-cloud').allInnerTexts();
  const firedLabel = await page.locator('.desk-label.is-fired').count();
  check('Fired employee leaves active team but appears as crying ghost with cloud', firedState.customCount === 0 && firedState.archived.includes('Rohan Das') && firedState.activeState === null && firedLabel === 1 && ghostCloud.some((t) => /fired/i.test(t)), `labels=${firedLabel} cloud=${ghostCloud.join('|')}`);
  const archivedFile = path.join(sandbox.folder, '.nexus', 'fired', `${rohan.id}.json`);
  check('Fired employee profile, state and chat archived in .nexus/fired/', fs.existsSync(archivedFile), archivedFile);
  await page.waitForTimeout(8000);
  const afterGhost = await page.evaluate(() => ({ labels: [...document.querySelectorAll('.desk-label__name')].map((e) => e.textContent), firedLabels: document.querySelectorAll('.desk-label.is-fired').length }));
  check('Crying employee and cubicle disappear after the animation', !afterGhost.labels.includes('Rohan Das') && afterGhost.firedLabels === 0 && afterGhost.labels.length === 10, `labels=${afterGhost.labels.length}`);
  await page.screenshot({ path: path.join(out, '10-after-fired-overview.png') });

  /* ---------------- 8. Delete project via sidebar (files kept) ---------------- */
  const sandboxCard = page.locator('.project-card', { hasText: 'QA Sandbox' });
  await sandboxCard.hover();
  await sandboxCard.locator('.project-card__delete').click();
  await page.waitForTimeout(400);
  await page.locator('.modal--confirm .btn--danger').click();
  await page.waitForTimeout(2400);
  const remaining = await page.evaluate(async () => (await (await fetch('/api/projects')).json()).projects.map((p) => p.name));
  check('Remove project from Nexus keeps folder/files and switches active project', !remaining.includes('QA Sandbox') && remaining.includes('Lumen — AI Habit Coach') && fs.existsSync(path.join(sandbox.folder, '.nexus', 'fired', `${rohan.id}.json`)), `remaining=${remaining.join(', ')}`);
  try {
    fs.rmSync(SANDBOX_DIR, { recursive: true, force: true });
  } catch {
    /* the disposable test folder stays ignored under data/workspaces */
  }
} catch (err) {
  console.error('E2E ERROR:', err.message);
  await page.screenshot({ path: path.join(out, 'e2e-error.png') }).catch(() => {});
  check('E2E completed without exception', false, err.message);
}

const failed = results.filter((r) => !r.ok);
console.log(`\nSUMMARY: ${results.length - failed.length}/${results.length} passed`);
if (logs.length) console.log('BROWSER LOGS:', logs.join('\n'));
await app.close();
process.exit(failed.length ? 1 : 0);
