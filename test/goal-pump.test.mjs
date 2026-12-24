/**
 * Goal queueing regression test on Windows:
 * with only one desk lane, a running founder task blocks the goal lead at first — the goal must start
 * planning by itself as soon as that lane frees (no unrelated run/event needed), then finish the round.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after, before } from 'node:test';

const isWin = process.platform === 'win32';
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-goal-pump-'));

const STUB = `#!/usr/bin/env node
const args = process.argv.slice(2);
if (args.includes('--version')) { console.log('opencode 9.9.9-stub'); process.exit(0); }
if (args[0] === 'auth') { console.log('ollama-cloud stored'); process.exit(0); }
if (args[0] === 'models') { console.log('ollama-cloud/deepseek-v4.1-flash:1214'); process.exit(0); }
let prompt = '';
const finish = (text) => {
  console.log(JSON.stringify({ type: 'text', sessionID: 'ses_stub_goal_' + Math.random().toString(36).slice(2, 10), part: { type: 'text', text } }));
  process.exit(0);
};
process.stdin.on('data', (d) => (prompt += d)).on('end', () => {
  const block = (o) => '[[nexus-goal]]\\n' + JSON.stringify(o) + '\\n[[/nexus-goal]]';
  if (prompt.includes('HOLD-LANE')) {
    setTimeout(() => finish('Held the only lane briefly.'), 1200);
    return;
  }
  if (prompt.includes('Independent check of a team goal')) {
    finish('Checked the workspace.' + block({ status: 'reached', summary: 'checked', criteria: [{ text: 'Task one is done', met: true }] }));
    return;
  }
  if (prompt.includes('Results of round')) {
    finish('Reviewed.' + block({ status: 'reached', summary: 'all done', criteria: [{ text: 'Task one is done', met: true }] }));
    return;
  }
  if (prompt.includes('# Team goal')) {
    finish('Planned.' + block({ status: 'continue', summary: 'planned round one', criteria: [{ text: 'Task one is done', met: false }], tasks: [{ to: 'backend', task: 'TASK-ONE write proof' }] }));
    return;
  }
  if (prompt.includes('Your part of the team goal')) finish('Did TASK-ONE.');
  finish('ok');
});
`;

let server;
const call = async (p, body, method) => {
  const res = await fetch(`${server.url}/api${p}`, {
    method: method || (body ? 'POST' : 'GET'),
    headers: { 'content-type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* ignore */
  }
  return { status: res.status, body: json };
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

before(async () => {
  const bin = path.join(root, 'bin');
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, 'stub-opencode.mjs'), STUB);
  if (isWin) {
    fs.writeFileSync(path.join(bin, 'opencode.cmd'), '@echo off\r\nnode "%~dp0stub-opencode.mjs" %*\r\n');
  } else {
    const sh = path.join(bin, 'opencode');
    fs.writeFileSync(sh, '#!/usr/bin/env sh\nexec node "$(dirname "$0")/stub-opencode.mjs" "$@"\n', { mode: 0o755 });
  }
  process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;
  process.env.NEXUS_MAX_CONCURRENCY = '1';
  process.env.NEXUS_GOAL_RETRY_MS = '100,100';
  const { startNexusServer } = await import('../server/app.mjs');
  server = await startNexusServer({ storageDir: path.join(root, 'store'), port: 0 });
});

after(async () => {
  await server?.close();
  try {
    fs.rmSync(root, { recursive: true, force: true });
  } catch {
    /* Windows may briefly hold a handle */
  }
});

test('a goal waiting for the only free desk lane starts planning by itself when the lane frees', async () => {
  const folder = path.join(root, 'office');
  fs.mkdirSync(folder, { recursive: true });
  const { project } = (await call('/projects', { name: 'Goal Pump Office', description: 'x', folder })).body;
  const pid = project.id;
  await call(`/projects/${pid}`, { cli: 'opencode' }, 'PATCH');
  await call(`/projects/${pid}`, { agent: { id: 'qa', modelId: 'opencode:ollama-cloud/deepseek-v4.1-flash:1214', effort: 'low' } }, 'PATCH');
  await call(`/projects/${pid}`, { agent: { id: 'pm', modelId: 'opencode:ollama-cloud/deepseek-v4.1-flash:1214', effort: 'low' } }, 'PATCH');
  await call(`/projects/${pid}`, { agent: { id: 'backend', modelId: 'opencode:ollama-cloud/deepseek-v4.1-flash:1214', effort: 'low' } }, 'PATCH');

  // Occupy the single lane with a founder task.
  const hold = await call(`/projects/${pid}/agents/qa/run`, { message: 'HOLD-LANE please' });
  assert.equal(hold.status, 202);

  const started = await call(`/projects/${pid}/goal`, { text: 'Finish TASK-ONE and check it', leadAgentId: 'pm' });
  assert.equal(started.status, 200);
  await sleep(350);
  const waiting = (await call(`/projects/${pid}/goal`)).body.goal;
  assert.equal(waiting.status, 'active');
  assert.equal(waiting.phase, 'lead');
  assert.equal(waiting.leadRunId, null, 'the lead waits while the only lane is busy');
  assert.equal(waiting.tasks.length, 0);

  // The slow founder task finishes; the goal must now proceed through plan → task → review → check.
  let goal = waiting;
  const end = Date.now() + 25000;
  while (Date.now() < end && goal.status !== 'reached') {
    await sleep(250);
    goal = (await call(`/projects/${pid}/goal`)).body.goal;
  }
  assert.equal(goal.status, 'reached', JSON.stringify({ status: goal.status, phase: goal.phase, log: goal.log }));
  assert.ok(goal.round >= 1);
  assert.ok(goal.tasks.some((t) => t.to === 'backend' && t.status === 'done'));
  assert.ok(goal.log.some((l) => /Goal reached/.test(l.text)));
  const detail = (await call(`/projects/${pid}`)).body;
  assert.equal(detail.activeRuns.length, 0);
  assert.ok(detail.chats.qa.some((m) => m.role === 'assistant' && /Held the only lane briefly/.test(m.content)));
});
