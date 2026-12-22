/**
 * Goal mode against a real Nexus server with a stand-in Codex CLI, so no tokens are used.
 * The stand-in plays lead, workers and checker from the prompt it gets; see PLAYS below.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after, before } from 'node:test';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-goal-'));
const STUB = `#!/usr/bin/env node
const fs=require('fs'),path=require('path');const a=process.argv.slice(2);const out=o=>console.log(JSON.stringify(o));
if(a[0]==='--version'){console.log('codex 0');process.exit()} if(a[0]==='login'){console.log('Logged in');process.exit()} if(a[0]!=='exec')process.exit(1);
let t='';process.stdin.on('data',d=>t+=d).on('end',async()=>{
 const count=n=>{const f=path.join(process.cwd(),'.count-'+n);const v=+(fs.existsSync(f)?fs.readFileSync(f,'utf8'):0)+1;fs.writeFileSync(f,String(v));return v};
 const block=o=>'[[nexus-goal]]\\n'+JSON.stringify(o)+'\\n[[/nexus-goal]]';
 const c=(...m)=>['builds','tests'].map((x,i)=>({text:x,met:!!m[i]}));
 const plan=(o)=>'Plan. '+block({status:'continue',summary:'next',...o});
 const play=(/PLAY-([A-Z]+)/.exec(t)||[])[1];
 let text='ok';
 if(/independent check|Independent check/.test(t)&&/You did not lead/.test(t)){const n=count('verify');text='Checked. '+block(play==='REJECT'&&n===1?{status:'continue',summary:'tests missing',criteria:c(1,0)}:{status:'reached',summary:'all good',criteria:c(1,1)});}
 else if(/Your part of the team goal/.test(t)){fs.appendFileSync('.work',process.env.NEXUS_AGENT_ID+' '+Date.now()+'\\n');if(play==='FAULT')fs.writeFileSync('fire.json',JSON.stringify({nexus:'vfx',problems:/REPAIR/.test(t)?[]:['The loop jumps 3 times.']},null,1));await new Promise(r=>setTimeout(r,400));if(/FAILTASK/.test(t)){out({type:'turn.failed',error:{message:'boom'}});process.exit(1)}text='Work done';}
 else {const n=count('lead');
  if(play==='BLOCK'&&n===1)text=block({status:'blocked',summary:'x',question:'Which colour?',criteria:c()});
  else if(play==='GARBLED'&&n===1)text='No block at all';
  else if(play==='STALL')text=plan({criteria:c(1,0),tasks:[{to:'qa',task:'again'}]});
  else if(n===1||(play==='BLOCK'&&n===2)||(play==='GARBLED'&&n===2))text=plan({criteria:c(),tasks:[{to:'backend',task:'api'},{to:'frontend',task:'ui'},{to:'designer',task:'FAILTASK'},{to:'ghost',task:'x'}]});
  else if(play==='REJECT'&&/independent check says/.test(t))text=plan({criteria:c(1,0),tasks:[{to:'qa',task:'write tests'}]});
  else if(play==='FAULT'&&/fire.json: The loop jumps/.test(t))text=plan({criteria:c(1,0),tasks:[{to:'qa',task:'REPAIR'}]});
  else if(/founder really wants blue/.test(t))text=block({status:'reached',summary:'now blue',criteria:c(1,1)});
  else {fs.writeFileSync('.review',t);text=block({status:'reached',summary:'done',criteria:c(1,1)});}
 }
 out({type:'thread.started',thread_id:'t'.repeat(12)});out({type:'item.completed',item:{id:'m',type:'agent_message',text}});out({type:'turn.completed',usage:{}});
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
  return { at: `/projects/${project.id}`, folder };
};
const until = async (at, ok, ms = 25000) => {
  const end = Date.now() + ms;
  let goal;
  while (Date.now() < end) {
    ({ goal } = await call(`${at}/goal`));
    if (ok(goal)) return goal;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`timed out: ${JSON.stringify({ ...goal, tasks: undefined })}`);
};

before(async () => {
  fs.mkdirSync(path.join(dir, 'bin'));
  fs.writeFileSync(path.join(dir, 'bin', 'codex'), STUB, { mode: 0o755 });
  process.env.PATH = `${path.join(dir, 'bin')}${path.delimiter}${process.env.PATH}`;
  process.env.NEXUS_GOAL_RETRY_MS = '50,50';
  process.env.NEXUS_MAX_CONCURRENCY = '12';
  const { startNexusServer } = await import('../server/app.mjs');
  server = await startNexusServer({ storageDir: path.join(dir, 'store'), port: 0 });
});
after(() => server?.close());

test('the team works in parallel, the lead reviews, a teammate verifies, one report for all', async () => {
  const { at, folder } = await office();
  assert.equal((await call(`${at}/goal`, { text: 'x' })).status, 400);
  await call(`${at}/goal`, { text: 'PLAY-NORMAL build it', leadAgentId: 'pm' });
  assert.equal((await call(`${at}/goal`, { text: 'another goal please' })).status, 409);
  const goal = await until(at, (g) => g.status === 'reached');
  assert.equal(goal.checkerId, 'qa');
  assert.deepEqual(goal.tasks.map((t) => [t.to, t.status]), [['backend', 'done'], ['frontend', 'done'], ['designer', 'failed'], ['ghost', 'failed']]);
  const starts = fs.readFileSync(path.join(folder, '.work'), 'utf8').trim().split('\n').map((l) => Number(l.split(' ')[1]));
  assert.equal(starts.length, 3);
  assert.match(fs.readFileSync(path.join(folder, '.review'), 'utf8'), /FAILED/, 'the lead hears about failures');
  const { performance } = await call(`${at}/performance`);
  assert.equal(performance.waiting.length, 1);
  assert.deepEqual([...performance.waiting[0].team].sort(), ['backend', 'designer', 'frontend', 'pm']);
  const { chats } = await call(at);
  assert.ok(!JSON.stringify(chats).includes('nexus-goal'), 'instructions and JSON stay out of the chat');

  // "Not correct" reopens the same goal; accepting it rates everybody.
  const review = performance.waiting[0].id;
  const yes = { asked: true, correct: true, complete: true };
  await call(`${at}/reviews/${review}`, { checks: { ...yes, asked: false }, comment: 'the founder really wants blue' });
  await until(at, (g) => g.status === 'reached' && g.summary === 'now blue');
  const rated = await call(`${at}/reviews/${review}`, { checks: yes, quality: 'outstanding' });
  assert.deepEqual(rated.performance.current.map((r) => r.score), [4.25, 4.25, 4.25, 4.25]);
});

test('a rejected check sends the team back to work', async () => {
  const { at } = await office();
  await call(`${at}/goal`, { text: 'PLAY-REJECT build it' });
  const goal = await until(at, (g) => g.status === 'reached');
  assert.equal(goal.round, 2);
  assert.ok(goal.log.some((l) => /not reached yet/.test(l.text)));
});

test('a goal that everybody calls reached is still measured, and faults go back to the lead', async () => {
  const { at } = await office();
  await call(`${at}/goal`, { text: 'PLAY-FAULT build it' });
  const goal = await until(at, (g) => g.status === 'reached');
  assert.equal(goal.round, 2);
  assert.ok(goal.log.some((l) => /Nexus measured the files: 1 fault to correct first/.test(l.text)));
});

test('a question pauses the goal and the answer continues it', async () => {
  const { at } = await office();
  await call(`${at}/goal`, { text: 'PLAY-BLOCK build it' });
  const paused = await until(at, (g) => g.status === 'paused');
  assert.equal(paused.pausedReason, 'Which colour?');
  await call(`${at}/goal`, { action: 'resume', note: 'Green' });
  const goal = await until(at, (g) => g.status === 'reached');
  assert.deepEqual(goal.guidance, ['Green']);
});

test('an unreadable reply is asked for again', async () => {
  const { at } = await office();
  await call(`${at}/goal`, { text: 'PLAY-GARBLED build it' });
  await until(at, (g) => g.status === 'reached');
});

test('no progress pauses instead of burning tokens for ever; stop ends it', async () => {
  const { at } = await office();
  await call(`${at}/goal`, { text: 'PLAY-STALL build it' });
  const goal = await until(at, (g) => g.status === 'paused');
  assert.match(goal.pausedReason, /No further criterion/);
  assert.equal((await call(`${at}/goal`, { action: 'stop' })).goal.status, 'stopped');
  assert.equal((await call(`${at}/goal`, { action: 'resume' })).status, 409);
});

test('pause and stop take effect while people are working', async () => {
  const { at } = await office();
  await call(`${at}/goal`, { text: 'PLAY-NORMAL build it' });
  await until(at, (g) => g.tasks.some((t) => t.status === 'running'));
  await call(`${at}/goal`, { action: 'pause' });
  await until(at, (g) => g.tasks.every((t) => t.status !== 'running'));
  assert.equal((await call(`${at}/goal`)).goal.round, 1);
  await call(`${at}/goal`, { action: 'resume' });
  await until(at, (g) => g.status === 'reached');
});
