/** Kinds of project: the team that is seated, the stages a goal goes through, and what that costs in runs. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after, before } from 'node:test';
import { AGENT_MAP } from '../shared/catalog.js';
import { AVATAR_PRESETS } from '../shared/employees.js';
import { inferGateFamily } from '../shared/gates.js';
import { PROJECT_TYPES, hireTemplate, nextStage, projectType } from '../shared/project-types.js';
import { STUDIO_TEMPLATES } from '../shared/studio-roles.js';

const isWin = process.platform === 'win32';
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-types-'));

// A lead who follows the stages to the letter, workers who take a moment, and a checker who agrees.
const STUB = `#!/usr/bin/env node
const args = process.argv.slice(2);
if (args.includes('--version')) { console.log('opencode 9.9.9-stub'); process.exit(0); }
if (args[0] === 'auth') { console.log('ollama-cloud stored'); process.exit(0); }
if (args[0] === 'models') { console.log('ollama-cloud/deepseek-v4.1-flash:1214'); process.exit(0); }
let prompt = '';
const finish = (text) => {
  console.log(JSON.stringify({ type: 'text', sessionID: 'ses_stub_' + Math.random().toString(36).slice(2, 10), part: { type: 'text', text } }));
  process.exit(0);
};
const block = (o) => '[[nexus-goal]]\\n' + JSON.stringify(o) + '\\n[[/nexus-goal]]';
process.stdin.on('data', (d) => (prompt += d)).on('end', () => {
  if (prompt.includes('Independent check of a team goal')) {
    const criteria = prompt.split('Criteria:')[1].split('\\n\\n')[0].split('\\n').filter((l) => l.startsWith('- ')).map((l) => ({ text: l.slice(2), met: true }));
    return finish('Checked.' + block({ status: 'reached', summary: 'checked', criteria }));
  }
  if (prompt.includes('# Team goal')) {
    const stages = [...prompt.matchAll(/^\\d+\\. (\\S+) — .*? · owners: (.*?) · work: .*$/gm)].map((m) => ({ id: m[1], owners: m[2].split(', '), ask: m[0].includes('approval') }));
    const now = Number(/Stage now: \\S+ \\((\\d+) of/.exec(prompt)[1]) - 1;
    const criteria = (done) => stages.map((s, i) => ({ text: 'Proof of ' + s.id, met: i < done }));
    const plan = (i) => finish('Planned.' + block({ status: 'continue', stage: stages[i].id, summary: 'stage ' + stages[i].id, criteria: criteria(i), tasks: stages[i].owners.map((to) => ({ to, task: 'WORK on ' + stages[i].id })) }));
    if (!prompt.includes('# Results of round')) return plan(now);
    if (stages[now].ask && !prompt.includes('# From the founder')) return finish('Ready to show.' + block({ status: 'blocked', stage: stages[now].id, summary: 'look ready', question: 'Please approve the look.', criteria: criteria(now) }));
    if (now === stages.length - 1) return finish('All proven.' + block({ status: 'reached', stage: stages[now].id, summary: 'all stages proven', criteria: criteria(stages.length) }));
    return plan(now + 1);
  }
  setTimeout(() => finish('Did my part.'), 350);
});
`;

let server;
const call = async (p, body, method) => {
  const res = await fetch(`${server.url}/api${p}`, { method: method || (body ? 'POST' : 'GET'), headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  return { status: res.status, ...(await res.json().catch(() => ({}))) };
};

before(async () => {
  const bin = path.join(root, 'bin');
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, 'stub-opencode.mjs'), STUB);
  if (isWin) fs.writeFileSync(path.join(bin, 'opencode.cmd'), '@echo off\r\nnode "%~dp0stub-opencode.mjs" %*\r\n');
  else fs.writeFileSync(path.join(bin, 'opencode'), '#!/usr/bin/env sh\nexec node "$(dirname "$0")/stub-opencode.mjs" "$@"\n', { mode: 0o755 });
  process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;
  process.env.NEXUS_MAX_CONCURRENCY = '5';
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

test('every kind of project has a complete team, and every stage has owners on it', () => {
  for (const t of PROJECT_TYPES) {
    const places = new Set([...t.core, ...t.hires.map((h) => h.id)]);
    const later = new Set((t.optional || []).flatMap((h) => [h.id, h.id.replace(/^jd-/, '')]));
    for (const h of t.optional || []) assert.ok(hireTemplate(h)?.person && hireTemplate(h).experience && !places.has(h.id), `${t.id}: ${h.id} can be hired later`);
    for (const id of t.core) assert.ok(AGENT_MAP[id], `${t.id}: ${id} is a built-in specialist`);
    for (const h of t.hires) {
      const tpl = hireTemplate(h);
      assert.ok(tpl?.person && tpl.experience, `${t.id}: ${h.id} has a person with experience`);
      assert.ok(AVATAR_PRESETS.some((p) => p.id === tpl.suggestedAvatar), `${h.id} has a known avatar`);
    }
    assert.ok(places.has(t.lead) && places.has(t.checker) && t.lead !== t.checker, `${t.id}: lead and checker are two people on the team`);
    assert.equal(t.stages.reduce((n, s) => n + s.share, 0), 100, `${t.id}: the stages share the whole schedule`);
    for (const s of t.stages) for (const o of s.owners) assert.ok(places.has(o) || later.has(o), `${t.id}/${s.id}: ${o} is on the team or can be hired`);
    for (const s of t.stages) assert.ok(s.owners.some((o) => places.has(o)), `${t.id}/${s.id}: somebody of the first team owns it`);
    for (const p of places) assert.ok(p === t.lead || t.stages.some((s) => s.owners.includes(p) || s.checkers?.includes(p)), `${t.id}: ${p} owns or checks a stage`);
    for (const s of t.stages) {
      assert.ok(s.checkers?.some((c) => places.has(c)), `${t.id}/${s.id}: somebody of the first team checks it`);
      for (const c of s.checkers) assert.ok(!s.owners.includes(c), `${t.id}/${s.id}: ${c} does not check their own work`);
    }
  }
  const family = (id) => inferGateFamily({ id: 'x', custom: true, jdTemplateId: id, role: STUDIO_TEMPLATES.find((t) => t.id === id).role });
  assert.deepEqual(['jd-cto', 'jd-tech-lead', 'jd-creative-director', 'jd-creative-developer', 'jd-digital-producer', 'jd-web-3d-artist', 'jd-design-qa', 'jd-web-performance-tester'].map(family), ['engineering', 'engineering', 'design', 'frontend', 'management', 'creative3d', 'qa', 'qa']);
});

test('stages are taken in order: back is allowed, skipping is not', () => {
  const t = projectType('immersive-web');
  assert.deepEqual([nextStage(t, 'concept', 'production').stage.id, nextStage(t, 'concept', 'production').skipped], ['storyboard', true]);
  assert.deepEqual([nextStage(t, 'polish', 'production').stage.id, nextStage(t, 'polish', 'production').skipped], ['production', false]);
  assert.equal(nextStage(t, 'polish', 'nonsense').stage.id, 'polish');
});

test('a 3D website project seats the agency team in a folder that already has a site, and a goal goes through all seven stages with testers behind each', async () => {
  const folder = path.join(root, 'old-site');
  fs.mkdirSync(folder);
  fs.writeFileSync(path.join(folder, 'package.json'), '{}');
  assert.equal((await call('/projects', { name: 'Nope', description: 'x', folder: path.join(root, 'nope'), type: 'no-such-kind' })).status, 400);
  const made = await call('/projects', { name: 'Revamp', description: 'x', folder, type: 'immersive-web' });
  assert.equal(made.status, 201);
  const at = `/projects/${made.project.id}`;
  const { project } = await call(at);
  const kind = projectType('immersive-web');
  const idOf = (place) => (project.agents[place] ? place : project.customAgents.find((a) => a.jdTemplateId === place)?.id);

  assert.equal(project.type, 'immersive-web');
  assert.equal(project.cli, 'claude');
  assert.deepEqual(Object.keys(project.agents).sort(), [...kind.core, ...kind.hires.map((h) => h.id)].map(idOf).sort(), 'only this team sits on the floor');
  assert.ok(!fs.existsSync(path.join(folder, 'README.md')), 'an existing project keeps its own README');
  assert.match(project.customAgents.find((a) => a.jdTemplateId === 'jd-creative-director').charter, /Your experience: 15 years/);
  assert.match(fs.readFileSync(path.join(folder, '.nexus', 'workflow.md'), 'utf8'), /## 5\. Production · 30% of the schedule\n\n- \*\*Owners:\*\* .*Tomoko Arai/);

  await call(at, { cli: 'opencode' }, 'PATCH');
  const started = await call(`${at}/goal`, { text: 'Rebuild the site as a 3D experience.' });
  assert.equal(started.goal.leadId, idOf('jd-digital-producer'), 'the producer leads without being chosen');

  let goal;
  let peak = 0;
  let asked = 0;
  const end = Date.now() + 90000;
  while (Date.now() < end) {
    const d = await call(at);
    peak = Math.max(peak, d.activeRuns.length);
    goal = (await call(`${at}/goal`)).goal;
    if (goal.status === 'reached') break;
    if (goal.status === 'paused') {
      asked += 1;
      assert.equal(goal.stage, 'style-frames', 'the team stops for approval after the style frames');
      assert.equal(goal.pausedReason, 'Please approve the look.');
      await call(`${at}/goal`, { action: 'resume', note: 'Approved.' });
    }
    await new Promise((r) => setTimeout(r, 60));
  }
  assert.equal(goal.status, 'reached', `the goal is reached (stage ${goal.stage}, round ${goal.round})`);
  assert.equal(asked, 1);
  assert.equal(goal.checkerId, idOf('jd-creative-director'), 'the creative director checks the result');
  assert.deepEqual(goal.log.filter((l) => l.text.startsWith('Stage: ')).map((l) => l.text.slice(7)), kind.stages.map((s) => s.name));
  const people = (places) => places.map(idOf).filter(Boolean);
  kind.stages.forEach((s, i) => {
    const round = goal.tasks.filter((t) => t.round === i + 1);
    const behind = i ? people(kind.stages[i - 1].checkers) : [];
    assert.deepEqual(round.filter((t) => !t.task.startsWith('# Check of')).map((t) => t.to).sort(), people(s.owners).sort(), `${s.id}: only its owners work`);
    assert.deepEqual(round.filter((t) => t.task.startsWith('# Check of')).map((t) => t.to).sort(), behind.sort(), `${s.id}: the stage before it is checked meanwhile`);
  });
  const last = goal.tasks.filter((t) => t.round === kind.stages.length + 1);
  assert.deepEqual(last.map((t) => t.to).sort(), people(kind.stages.at(-1).checkers).sort(), 'the last stage is checked before the goal counts as reached');
  assert.ok(last.every((t) => t.task.startsWith('# Check of the stage "Optimisation"')));
  assert.equal(goal.log.filter((l) => l.text.startsWith('Check of ')).length, kind.stages.length, 'every stage is checked once');
  assert.ok(goal.tasks.every((t) => t.status === 'done'));

  const checks = goal.tasks.filter((t) => t.task.startsWith('# Check of')).length;
  const everybody = (Object.keys(project.agents).length - 1) * kind.stages.length;
  console.log(`FLOW immersive-web: ${goal.round} rounds, ${goal.tasks.length - checks} work runs and ${checks} checks (${everybody} runs if everybody got a task every round), most at once ${peak} of 5 lanes`);
  assert.equal(goal.round, kind.stages.length + 1, 'one round per stage and one for the last check, when nothing needs repair');
  assert.equal(peak, 5, 'production fills all five lanes');
});
