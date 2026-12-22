/** Task queues against a real Nexus server with a stand-in Codex CLI, and the hiring templates. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after, before } from 'node:test';
import { AVATAR_PRESETS, buildCustomAgent } from '../shared/employees.js';
import { JD_CATEGORIES, JD_TEMPLATES } from '../shared/jd-templates.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-queue-'));
// Works until a file named "go" exists; a task containing BOOM fails.
const STUB = `#!/usr/bin/env node
const fs=require('fs');const a=process.argv.slice(2);const out=o=>console.log(JSON.stringify(o));
if(a[0]==='--version'){console.log('codex 0');process.exit()} if(a[0]==='login'){console.log('Logged in');process.exit()} if(a[0]!=='exec')process.exit(1);
let t='';process.stdin.on('data',d=>t+=d).on('end',async()=>{
 const task=t.split('# Your task').pop();
 while(!fs.existsSync('go'))await new Promise(r=>setTimeout(r,60));
 if(/BOOM/.test(task)){out({type:'turn.failed',error:{message:'boom'}});process.exit(1)}
 out({type:'thread.started',thread_id:'t'.repeat(12)});out({type:'item.completed',item:{id:'m',type:'agent_message',text:'Done'}});out({type:'turn.completed',usage:{}});
});
`;
let server;
const call = async (p, body, method) => {
  const res = await fetch(`${server.url}/api${p}`, { method: method || (body ? 'POST' : 'GET'), headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  return { status: res.status, ...(await res.json()) };
};
const office = async () => {
  const folder = fs.mkdtempSync(path.join(dir, 'office-'));
  const { project } = await call('/projects', { name: 'Office', description: 'x', folder });
  await call(`/projects/${project.id}`, { cli: 'codex' }, 'PATCH');
  const at = `/projects/${project.id}`;
  return {
    at,
    go: () => fs.writeFileSync(path.join(folder, 'go'), ''),
    wait: () => fs.renameSync(path.join(folder, 'go'), path.join(folder, 'gone')),
    say: (message, agent = 'backend') => call(`${at}/agents/${agent}/run`, { message }),
    until: async (ok) => {
      const end = Date.now() + 20000;
      let s;
      while (Date.now() < end) {
        const r = await call(at);
        const mine = (r.chats.backend || []).filter((m) => m.role === 'user').map((m) => m.content);
        s = { ...r.project.agents.backend, running: r.activeRuns.map((x) => x.agentId), asked: mine };
        if (ok(s)) return s;
        await new Promise((x) => setTimeout(x, 80));
      }
      throw new Error(`timed out: ${JSON.stringify(s)}`);
    },
  };
};

before(async () => {
  fs.mkdirSync(path.join(dir, 'bin'));
  fs.writeFileSync(path.join(dir, 'bin', 'codex'), STUB, { mode: 0o755 });
  process.env.PATH = `${path.join(dir, 'bin')}${path.delimiter}${process.env.PATH}`;
  process.env.NEXUS_MAX_CONCURRENCY = '2';
  const { startNexusServer } = await import('../server/app.mjs');
  server = await startNexusServer({ storageDir: path.join(dir, 'store'), port: 0 });
});
after(() => server?.close());

test('tasks for a busy agent wait in line and run in order; one can be removed', async () => {
  const o = await office();
  assert.ok((await o.say('one')).run);
  assert.ok((await o.say('two')).queued);
  const three = await o.say('three');
  await o.say('four');
  assert.equal((await call(`${o.at}/agents/backend/queue/${three.queued.id}`, null, 'DELETE')).status, 200);
  assert.equal((await call(`${o.at}/agents/backend/queue/${three.queued.id}`, null, 'DELETE')).status, 404);
  o.go();
  const s = await o.until((x) => x.asked.length === 3 && !x.running.length);
  assert.deepEqual(s.asked, ['one', 'two', 'four']);
  assert.deepEqual(s.queue, []);
});

test('a full office queues too, and a lane freed in another project is used', async () => {
  const [a, b] = [await office(), await office()];
  await a.say('x', 'qa');
  await a.say('y', 'frontend');
  assert.ok((await b.say('later')).queued);
  b.go();
  a.go();
  await b.until((x) => x.asked.length === 1 && !x.running.length);
});

test('a failed task holds the queue until the founder continues', async () => {
  const o = await office();
  await o.say('BOOM');
  await o.say('next');
  o.go();
  const held = await o.until((x) => x.queueHeld);
  assert.equal(held.queue.length, 1);
  assert.deepEqual(held.running, []);
  await call(`${o.at}/agents/backend/queue/resume`, {});
  const s = await o.until((x) => x.asked.length === 2 && !x.running.length);
  assert.equal(s.queueHeld, null);
});

test('stop holds the queue; sending something new carries on', async () => {
  const o = await office();
  await o.say('one');
  await o.say('two');
  await call(`${o.at}/agents/backend/stop`, {});
  await o.until((x) => /stopped/.test(x.queueHeld || ''));
  assert.ok((await o.say('instead')).run);
  o.go();
  const s = await o.until((x) => x.asked.length === 3 && !x.running.length);
  assert.deepEqual(s.asked, ['one', 'instead', 'two']);
});

test('a correction goes first in the queue, and removing it gives the report back', async () => {
  const o = await office();
  o.go();
  await o.say('one');
  await o.until((x) => x.lastRunStatus === 'done');
  o.wait();
  await o.say('two');
  await o.say('three');
  const review = (await call(`${o.at}/performance`)).performance.waiting[0].id;
  const no = { checks: { asked: false, correct: true, complete: true }, comment: 'use blue' };
  assert.equal((await call(`${o.at}/reviews/${review}`, no)).status, 200);
  let s = await o.until((x) => x.queue.length === 2);
  assert.equal(s.queue[0].params.kind, 'rework');
  await call(`${o.at}/agents/backend/queue/${s.queue[0].id}`, null, 'DELETE');
  assert.equal((await call(`${o.at}/reviews/${review}`, no)).status, 200, 'the report is open again');
  fs.writeFileSync(path.join((await call(o.at)).project.folder, 'go'), '');
  s = await o.until((x) => x.asked.length === 4 && !x.running.length);
  assert.match(s.asked[2], /use blue/);
  const { performance } = await call(`${o.at}/performance`);
  assert.equal(performance.waiting.find((r) => r.id === review).rounds.length, 2);
});

test('every hiring template is complete and builds a real employee', () => {
  assert.equal(new Set(JD_TEMPLATES.map((t) => t.id)).size, JD_TEMPLATES.length);
  assert.equal(new Set(JD_TEMPLATES.map((t) => t.role)).size, JD_TEMPLATES.length);
  for (const t of JD_TEMPLATES) {
    assert.ok(JD_CATEGORIES.includes(t.category), t.id);
    assert.ok(AVATAR_PRESETS.some((p) => p.id === t.suggestedAvatar), t.id);
    const hired = buildCustomAgent({ name: 'Test Person', role: t.role, summary: t.summary, tasks: t.responsibilities.join('\n'), skills: t.skills.join('\n'), githubText: t.github.map((g) => `${g.repo} — ${g.why}`).join('\n') });
    assert.equal(hired.github.filter((g) => g.repo).length, t.github.length, t.id);
    assert.equal(hired.role, t.role);
  }
  for (const role of ['Engineering Manager', 'Software Architect', 'Music Composer', 'Video Editor']) assert.ok(JD_TEMPLATES.some((t) => t.role === role));
});
