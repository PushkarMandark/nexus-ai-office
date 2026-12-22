/** The quality gate: measured faults go back, a colleague looks, the report waits, and it always ends. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after, before } from 'node:test';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-quality-'));
// The maker writes an effect whose own report lists a fault. plan.json says what each next result and verdict is.
const STUB = `#!/usr/bin/env node
const fs=require('fs');const a=process.argv.slice(2);const out=o=>console.log(JSON.stringify(o));
if(a[0]==='--version'){console.log('codex 0');process.exit()} if(a[0]==='login'){console.log('Logged in');process.exit()} if(a[0]!=='exec')process.exit(1);
let t='';process.stdin.on('data',d=>t+=d).on('end',()=>{
 fs.appendFileSync('asked.log',JSON.stringify(t)+'\\n');
 const plan=JSON.parse(fs.readFileSync('plan.json','utf8'));let say='Done, see fire.json';
 const review=t.includes('# Quality check');const next=(review?plan.verdicts:plan.results).shift();fs.writeFileSync('plan.json',JSON.stringify(plan));
 if(review) say='I looked.\\n[[nexus-check]]\\n'+JSON.stringify(next)+'\\n[[/nexus-check]]'; else if(next) fs.writeFileSync('fire.json',JSON.stringify({nexus:'vfx',problems:next},null,1));
 out({type:'thread.started',thread_id:'t'.repeat(12)});out({type:'item.completed',item:{id:'m',type:'agent_message',text:say}});out({type:'turn.completed',usage:{}});});
`;
let server;
const call = async (p, body, method) => {
  const res = await fetch(`${server.url}/api${p}`, { method: method || (body ? 'POST' : 'GET'), headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  return { status: res.status, ...(await res.json()) };
};
let n = 0;
async function office(plan, quality) {
  const folder = path.join(dir, `p${++n}`);
  fs.mkdirSync(folder);
  fs.writeFileSync(path.join(folder, 'plan.json'), JSON.stringify({ results: [], verdicts: [], ...plan }));
  const { project } = await call('/projects', { name: `P${n}x`, description: 'x', folder });
  const at = `/projects/${project.id}`;
  await call(at, { cli: 'codex' }, 'PATCH');
  if (quality) assert.equal((await call(at, { quality }, 'PATCH')).status, 200);
  const waiting = async () => (await call(`${at}/performance`)).performance.waiting;
  return {
    at,
    folder,
    waiting,
    asked: () => fs.readFileSync(path.join(folder, 'asked.log'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)),
    gate: async (id = 'game-designer') => (await call(at)).project.agents[id].gate,
    until: async (ok) => {
      const end = Date.now() + 25000;
      for (;;) {
        const v = await ok();
        if (v) return v;
        if (Date.now() > end) throw new Error('timed out');
        await new Promise((r) => setTimeout(r, 60));
      }
    },
  };
}
const over = (o) => async () => {
  const g = await o.gate();
  return g && g.status !== 'active' && g;
};
const pass = { verdict: 'pass', score: 9, looked_at: ['fire.json'], issues: [] };
const fix = { verdict: 'fix', score: 4, looked_at: ['fire.json'], issues: [{ what: 'Too dark at night', where: 'fire.json', fix: 'Raise the brightness' }] };

before(async () => {
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'codex'), STUB, { mode: 0o755 });
  process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;
  const { startNexusServer } = await import('../server/app.mjs');
  server = await startNexusServer({ storageDir: path.join(dir, 'storage'), port: 0 });
});
after(async () => {
  await server?.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a measured fault goes back, then a colleague asks for more, then it passes; only then comes the report', async () => {
  const o = await office({ results: [['The loop jumps.'], [], []], verdicts: [fix, pass] });
  await call(`${o.at}/agents/game-designer/run`, { message: 'Make a campfire' });
  await o.until(() => o.gate());
  assert.equal((await o.waiting()).length, 0, 'the founder is not asked before the check is over');
  assert.ok((await call(`${o.at}/agents/game-designer/run`, { message: 'Another one' })).queued, 'new work waits for the check');
  const gate = await o.until(over(o));
  assert.deepEqual([gate.status, gate.round, gate.scores], ['passed', 2, [4, 9]]);
  const asked = o.asked().slice(0, 5);
  assert.match(asked[1], /not accepted yet[\s\S]*The loop jumps\.[\s\S]*Make a campfire/);
  assert.match(asked[2], /# Quality check[\s\S]*fire\.json: no faults measured/);
  assert.match(asked[3], /Too dark at night[\s\S]*Raise the brightness/);
  assert.match(asked[4], /# Quality check[\s\S]*Asked for in the last round/);
  const [report] = await o.waiting();
  assert.equal(report.task, 'Make a campfire');
  assert.match(report.report, /passed after 2 corrections[\s\S]*4\/10 → 9\/10/);
  const chats = (await call(o.at)).chats;
  assert.ok(!JSON.stringify(chats).includes('[[nexus-check]]'), 'the verdict block is for Nexus');
  assert.notEqual(gate.reviewer.id, 'game-designer');
  await o.until(() => o.asked().some((t) => t.includes('Another one')));
});

test('it ends: a contested fault goes to the colleague, and corrections are limited', async () => {
  const contested = await office({ results: [['No UV map.'], ['No UV map.']], verdicts: [pass] });
  await call(`${contested.at}/agents/game-designer/run`, { message: 'x' });
  const a = await contested.until(over(contested));
  assert.deepEqual([a.status, a.round], ['passed', 1]);
  assert.match(contested.asked()[2], /fire\.json: No UV map\./);

  const never = await office({ results: [[], [], [], []], verdicts: [fix, fix, fix, fix] });
  await call(`${never.at}/agents/game-designer/run`, { message: 'x' });
  const b = await never.until(over(never));
  assert.deepEqual([b.status, b.round, b.scores.length], ['open', 3, 4]);
  assert.match((await never.waiting())[0].report, /with open points[\s\S]*Too dark at night/);
});

test('an unreadable verdict is not a pass, measuring alone needs no colleague, off means off', async () => {
  const odd = await office({ results: [[]], verdicts: [{ verdict: 'great' }] });
  await call(`${odd.at}/agents/game-designer/run`, { message: 'x' });
  assert.equal((await odd.until(over(odd))).status, 'open');

  const only = await office({ results: [['Bad.'], []] }, 'measure');
  await call(`${only.at}/agents/game-designer/run`, { message: 'x' });
  assert.deepEqual([(await only.until(over(only))).status, only.asked().length], ['passed', 2]);

  const off = await office({ results: [['Bad.']] }, 'off');
  await call(`${off.at}/agents/game-designer/run`, { message: 'x' });
  await off.until(async () => (await off.waiting()).length);
  assert.equal(await off.gate(), undefined);
  assert.equal((await call(off.at, { quality: 'maybe' }, 'PATCH')).status, 400);
});

test('work without files to look at is reported at once, and the founder can accept early', async () => {
  const plain = await office({});
  await call(`${plain.at}/agents/backend/run`, { message: 'What is REST?' });
  await plain.until(async () => (await plain.waiting()).length);
  assert.equal(await plain.gate('backend'), undefined);

  const o = await office({ results: Array(4).fill([]), verdicts: Array(4).fill(fix) });
  await call(`${o.at}/agents/game-designer/run`, { message: 'x' });
  await o.until(async () => (await o.gate())?.status === 'active');
  assert.equal((await call(`${o.at}/agents/game-designer/accept`, {})).status, 200);
  assert.match((await o.gate()).note, /You accepted/);
  assert.equal((await call(`${o.at}/agents/game-designer/accept`, {})).status, 409);
  assert.equal((await o.waiting()).length, 1);

  const gone = await office({ results: Array(4).fill([]), verdicts: Array(4).fill(fix) });
  await call(`${gone.at}/agents/game-designer/run`, { message: 'x' });
  await gone.until(async () => (await gone.gate())?.phase === 'reviewing');
  assert.equal((await call(`${gone.at}/employees/game-designer`, null, 'DELETE')).status, 200);
  assert.equal((await gone.waiting()).length, 1, 'a report is not lost when its maker leaves');
});
